import { describe, expect, it } from 'vitest'
import {
  SAMPLE_BATCH_COLUMNS,
  sampleBatchTemplateCsv,
  type Sample,
} from '../../../entities/sample'
import { loginWithPassword } from '../auth/flow'
import { PUBLIC_FIXTURE_PASSWORD } from '../db/constants'
import { createSeed } from '../db/seed'
import type { MockState } from '../db/types'
import { createField, createNode, createRecord, listFields, listNodes } from '../constructor/service'
import { registryConfig, saveRegistryConfig } from './registry-settings'
import { changeSampleStatus, registerSample, registerSampleBatch, registerSubsample } from './service'
import { buildBatchConstructorFillOrigin, constructorFillSlots, emptyConstructorFillState } from '../../../entities/sample/model/constructor-fill'
import type { SampleRegistryField } from '../../../entities/sample/model/registry-config'

function session(email: string, state: MockState = createSeed()) {
  const login = loginWithPassword(state, email, PUBLIC_FIXTURE_PASSWORD)
  return { state: login.state, token: (login.body as { access_token?: string }).access_token ?? '' }
}

function line(overrides: Record<string, string> = {}) {
  const fields: Record<string, string> = {
    kind: 'Вода',
    material: 'Пластовая вода',
    field: 'Северное',
    well: '001',
    receivedAt: '17.11.2026',
    location: 'Склад',
    ...overrides,
  }
  return SAMPLE_BATCH_COLUMNS.map(([key]) => fields[key] ?? '').join(';')
}

function csv(...lines: string[]) {
  return sampleBatchTemplateCsv() + lines.join('\r\n')
}

function samplesOf(result: { body: unknown }) {
  return (result.body as { samples: Sample[] }).samples
}

describe('sample batch registration', () => {
  it('registers unique standalone samples and keeps storage unchanged when the last row fails', () => {
    const admin = session('admin.a@example.test')
    const before = admin.state.samples
    const counters = admin.state.sampleCodeCounters
    const failed = registerSampleBatch(admin.state, admin.token, {
      organizationId: 101,
      csv: csv(line({ code: 'OK-1', well: '101' }), line({ code: 'BAD-2', receivedAt: '31.02.2026' })),
    })
    expect(failed.status).toBe(400)
    expect(failed.state.samples).toEqual(before)
    expect(failed.state.sampleCodeCounters).toEqual(counters)
    const saved = registerSampleBatch(admin.state, admin.token, {
      organizationId: 101,
      csv: csv(line({ code: 'OK-1', well: '101' }), line({ code: 'OK-2', well: '102' })),
    })
    expect(saved.status).toBe(201)
    const created = samplesOf(saved)
    expect(created).toHaveLength(2)
    expect(new Set(created.map((item) => item.code)).size).toBe(2)
    expect(created.every((item) => item.sampleType?.startsWith('@directory:'))).toBe(true)
  })

  it('registers subsamples of bound and unbound parents with inherited origin', () => {
    const admin = session('admin.a@example.test')
    const parent = registerSample(admin.state, admin.token, {
      organizationId: 101, sampleType: 'Керн', field: 'Северное', well: '101', receivedAt: '2026-11-17', location: 'Склад',
    })
    expect(parent.status).toBe(201)
    const parentSample = (parent.body as { sample: Sample }).sample
    const child = registerSampleBatch(parent.state, admin.token, {
      organizationId: 101,
      csv: csv(line({ parentCode: parentSample.code, kind: '', field: '', well: '', subsampleInterval: '1-2', location: 'Стол 2' })),
    })
    expect(child.status).toBe(201)
    expect(samplesOf(child)[0]).toMatchObject({ parentId: parentSample.id, field: parentSample.field, well: parentSample.well, subsampleInterval: '1-2' })
    expect(samplesOf(child)[0].code.startsWith(parentSample.code + '-')).toBe(true)
  })

  it('rejects foreign, disposed and unauthorized parents without writing rows', () => {
    const admin = session('admin.a@example.test')
    const owner = session('owner@example.test')
    const parent = registerSample(admin.state, admin.token, {
      organizationId: 101, sampleType: 'Керн', field: 'Северное', well: '101', receivedAt: '2026-11-17', location: 'Склад',
    })
    const parentSample = (parent.body as { sample: Sample }).sample
    const disposed = changeSampleStatus(parent.state, admin.token, { organizationId: 101, sampleId: parentSample.id, stage: 'Утилизирована', location: 'Склад' })
    expect(disposed.status).toBe(200)
    const blocked = registerSampleBatch(disposed.state, admin.token, {
      organizationId: 101,
      csv: csv(line({ parentCode: parentSample.code, kind: '', field: '', well: '' })),
    })
    expect(blocked.status).toBe(400)
    expect(blocked.state.samples).toEqual(disposed.state.samples)
    const foreign = registerSample(owner.state, owner.token, {
      organizationId: 102, sampleType: 'Другое', field: 'Завод', well: 'Изделие', receivedAt: '2026-12-18', location: 'Склад',
    })
    const foreignSample = (foreign.body as { sample: Sample }).sample
    const adminOnForeign = session('admin.a@example.test', foreign.state)
    const crossed = registerSampleBatch(adminOnForeign.state, adminOnForeign.token, {
      organizationId: 101,
      csv: csv(line({ parentCode: foreignSample.code, kind: '', field: '', well: '' })),
    })
    expect(crossed.status).toBe(400)
    const customer = session('customer@example.test', foreign.state)
    const denied = registerSampleBatch(customer.state, customer.token, {
      organizationId: 101,
      csv: csv(line({ code: 'NOPE' })),
    })
    expect(denied.status).toBe(403)
  })

  it('creates separate constructor roots for a shared production chain and rolls back a failed batch', () => {
    const owner = session('owner@example.test')
    const org = 102
    const area = createNode(owner.state, owner.token, org, { name_en: 'Area', name_ru: 'Area', parent: 0 })
    const pad = createNode(area.state, owner.token, org, { name_en: 'Pad', name_ru: 'Pad', parent: 0 })
    const hole = createNode(pad.state, owner.token, org, { name_en: 'Hole', name_ru: 'Hole', parent: 0 })
    const sample = createNode(hole.state, owner.token, org, { name_en: 'Specimen', name_ru: 'Specimen', parent: 0 })
    const areaId = (area.body as { id: number }).id
    const padId = (pad.body as { id: number }).id
    const holeId = (hole.body as { id: number }).id
    const sampleId = (sample.body as { id: number }).id
    let next = sample.state
    const add = (body: Record<string, unknown>) => {
      const created = createField(next, owner.token, org, body)
      expect(created.status, JSON.stringify(created.body)).toBe(201)
      next = created.state
      return (created.body as { id: number }).id
    }
    const areaName = add({ name_en: 'AreaName', name_ru: 'Area name', type: 'string', group: areaId })
    const padName = add({ name_en: 'PadName', name_ru: 'Pad name', type: 'string', group: padId })
    const padArea = add({ name_en: 'PadArea', name_ru: 'Pad area', type: 'integer', group: padId, relation_target_id: areaId })
    const holeName = add({ name_en: 'HoleName', name_ru: 'Hole name', type: 'string', group: holeId })
    const holePad = add({ name_en: 'HolePad', name_ru: 'Hole pad', type: 'integer', group: holeId, relation_target_id: padId })
    const sampleHole = add({ name_en: 'SampleHole', name_ru: 'Sample hole', type: 'integer', group: sampleId, relation_target_id: holeId })
    const field = (id: string, fieldId: number, steps: NonNullable<SampleRegistryField['constructorRead']>['steps']): SampleRegistryField => ({
      id, label: id, type: 'text', source: 'constructor', section: 'origin', visible: true, filterable: true, sortable: true,
      constructorRead: { rootNodeId: sampleId, steps, fieldId }, constructorFill: true,
    })
    const holeStep = { fieldId: sampleHole, targetNodeId: holeId, targetTabId: null }
    const padStep = { fieldId: holePad, targetNodeId: padId, targetTabId: null }
    const areaStep = { fieldId: padArea, targetNodeId: areaId, targetTabId: null }
    const savedConfig = saveRegistryConfig(next, owner.token, org, {
      ...registryConfig(next, org),
      fields: [...registryConfig(next, org).fields, field('custom-area', areaName, [holeStep, padStep, areaStep]), field('custom-pad', padName, [holeStep, padStep]), field('custom-hole', holeName, [holeStep])],
    })
    expect(savedConfig.status).toBe(200)
    const areaRecord = createRecord(savedConfig.state, owner.token, org, { group: areaId, data: { AreaName: { type: 'string', value: 'A' } } })
    const padRecord = createRecord(areaRecord.state, owner.token, org, { group: padId, data: { PadName: { type: 'string', value: 'P' }, PadArea: { type: 'integer', value: `@record:${(areaRecord.body as { id: number }).id}` } } })
    const holeRecord = createRecord(padRecord.state, owner.token, org, { group: holeId, data: { HoleName: { type: 'string', value: 'H' }, HolePad: { type: 'integer', value: `@record:${(padRecord.body as { id: number }).id}` } } })
    const schema = { nodes: listNodes(holeRecord.state, owner.token, org).body as never, fields: listFields(holeRecord.state, owner.token, org, {}).body as never }
    const config = registryConfig(holeRecord.state, org)
    const slots = constructorFillSlots(schema, config)
    const fill = emptyConstructorFillState(slots, { canCreate: false })
    for (const slot of slots) {
      if (slot.nodeId === areaId) fill[slot.key] = { mode: 'existing', recordId: (areaRecord.body as { id: number }).id, values: {} }
      if (slot.nodeId === padId) fill[slot.key] = { mode: 'existing', recordId: (padRecord.body as { id: number }).id, values: {} }
      if (slot.nodeId === holeId) fill[slot.key] = { mode: 'existing', recordId: (holeRecord.body as { id: number }).id, values: {} }
    }
    const origin = buildBatchConstructorFillOrigin(schema, config, fill)
    const missing = registerSampleBatch(holeRecord.state, owner.token, {
      organizationId: org,
      csv: csv(line({ code: 'C-1', kind: 'Другое', field: 'A', well: 'H' })),
    })
    expect(missing.status).toBe(400)
    expect(missing.state.samples).toEqual(holeRecord.state.samples)
    const beforeRecords = holeRecord.state.constructorRecords.length
    const failed = registerSampleBatch(holeRecord.state, owner.token, {
      organizationId: org,
      csv: csv(line({ code: 'C-1', kind: 'Другое', field: 'A', well: 'H' }), line({ code: 'C-2', kind: 'Другое', field: 'A', well: 'H', receivedAt: '31.02.2026' })),
      constructorOrigin: origin,
    })
    expect(failed.status).toBe(400)
    expect(failed.state.samples).toEqual(holeRecord.state.samples)
    expect(failed.state.constructorRecords).toHaveLength(beforeRecords)
    const saved = registerSampleBatch(holeRecord.state, owner.token, {
      organizationId: org,
      csv: csv(line({ code: 'C-1', kind: 'Другое', field: 'A', well: 'H1' }), line({ code: 'C-2', kind: 'Другое', field: 'A', well: 'H2' })),
      constructorOrigin: origin,
    })
    expect(saved.status, JSON.stringify(saved.body)).toBe(201)
    const created = samplesOf(saved)
    expect(created.every((item) => item.constructorBinding?.recordId)).toBe(true)
    expect(new Set(created.map((item) => item.constructorBinding?.recordId)).size).toBe(2)
    expect(saved.state.constructorRecords.filter((record) => record.nodeId === holeId)).toHaveLength(1)
    const child = registerSubsample(saved.state, owner.token, {
      organizationId: org, parentId: created[0].id, receivedAt: '2026-12-18', location: 'Lab-2',
    })
    expect(child.status).toBe(201)
    const childSample = (child.body as { sample: Sample }).sample
    expect(childSample.constructorBinding?.recordId).not.toBe(created[0].constructorBinding?.recordId)
    const batchChild = registerSampleBatch(child.state, owner.token, {
      organizationId: org,
      csv: csv(line({ parentCode: created[1].code, kind: '', field: '', well: '', location: 'Lab-3' })),
    })
    expect(batchChild.status, JSON.stringify(batchChild.body)).toBe(201)
    expect(samplesOf(batchChild)[0].constructorBinding?.recordId).not.toBe(created[1].constructorBinding?.recordId)
  })
})
