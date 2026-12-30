import { describe, expect, it } from 'vitest'
import type { Sample } from '../../../entities/sample'
import type { SampleRegistryField } from '../../../entities/sample/model/registry-config'
import { buildConstructorFillOrigin, constructorFillDraftIds, constructorFillSlots, emptyConstructorFillState } from '../../../entities/sample/model/constructor-fill'
import { loginWithPassword } from '../auth/flow'
import { PUBLIC_FIXTURE_PASSWORD } from '../db/constants'
import { createSeed } from '../db/seed'
import type { MockState } from '../db/types'
import { STEEL_PIPE_TEMPLATE_ID } from '../../../entities/admin/model/constructor-steel-template'
import { directoryRef } from '../../../entities/admin/model/constructor-refs'
import { createField, createNode, createRecord, listFields, listNodes } from '../constructor/service'
import { applyConstructorTemplate } from '../constructor/templates'
import { combinedConstructorData } from '../reports/service'
import { registryConfig, saveRegistryConfig } from './registry-settings'
import { listSamples, readSample, registerSample, registerSubsample, updateSampleSchema } from './service'

function login(email = 'owner@example.test', state: MockState = createSeed()) {
  const result = loginWithPassword(state, email, PUBLIC_FIXTURE_PASSWORD)
  return { state: result.state, token: (result.body as { access_token: string }).access_token }
}

function schemaOf(state: MockState, token: string, organizationId: number) {
  return { nodes: listNodes(state, token, organizationId).body as never, fields: listFields(state, token, organizationId, {}).body as never }
}

function setupChain() {
  const { state, token } = login()
  const org = 102
  const area = createNode(state, token, org, { name_en: 'Area', name_ru: 'Area', parent: 0 })
  const pad = createNode(area.state, token, org, { name_en: 'Pad', name_ru: 'Pad', parent: 0 })
  const hole = createNode(pad.state, token, org, { name_en: 'Hole', name_ru: 'Hole', parent: 0 })
  const sample = createNode(hole.state, token, org, { name_en: 'Specimen', name_ru: 'Specimen', parent: 0 })
  const areaId = (area.body as { id: number }).id
  const padId = (pad.body as { id: number }).id
  const holeId = (hole.body as { id: number }).id
  const sampleId = (sample.body as { id: number }).id
  let next = sample.state
  const add = (body: Record<string, unknown>) => {
    const created = createField(next, token, org, body)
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
  const field = (id: string, fieldId: number, steps: SampleRegistryField['constructorRead'] extends { steps: infer S } | undefined ? S : never): SampleRegistryField => ({
    id, label: id, type: 'text', source: 'constructor', section: 'origin', visible: true, filterable: true, sortable: true,
    constructorRead: { rootNodeId: sampleId, steps, fieldId }, constructorFill: true,
  })
  const holeStep = { fieldId: sampleHole, targetNodeId: holeId, targetTabId: null }
  const padStep = { fieldId: holePad, targetNodeId: padId, targetTabId: null }
  const areaStep = { fieldId: padArea, targetNodeId: areaId, targetTabId: null }
  const bindings = [
    field('custom-area', areaName, [holeStep, padStep, areaStep]),
    field('custom-pad', padName, [holeStep, padStep]),
    field('custom-hole', holeName, [holeStep]),
  ]
  return { state: next, token, org, areaId, padId, holeId, sampleId, areaName, padName, holeName, padArea, holePad, sampleHole, bindings }
}

function saveFill(setup: ReturnType<typeof setupChain>) {
  const saved = saveRegistryConfig(setup.state, setup.token, setup.org, { ...registryConfig(setup.state, setup.org), fields: [...registryConfig(setup.state, setup.org).fields, ...setup.bindings] })
  expect(saved.status, JSON.stringify(saved.body)).toBe(200)
  return saved
}

function fillOrigin(setup: ReturnType<typeof setupChain>, state: MockState, choices: Record<number, { mode: 'existing' | 'create'; recordId?: number; values?: Record<string, string> }>) {
  const schema = schemaOf(state, setup.token, setup.org)
  const config = registryConfig(state, setup.org)
  const slots = constructorFillSlots(schema, config)
  const next = emptyConstructorFillState(slots)
  const drafts = constructorFillDraftIds(slots)
  for (const slot of slots) {
    const choice = choices[slot.nodeId]
    if (!choice) continue
    next[slot.key] = { mode: choice.mode, recordId: choice.mode === 'create' ? (choice.recordId ?? drafts[slot.key]) : choice.recordId, values: choice.values ?? {} }
  }
  return buildConstructorFillOrigin(schema, config, next)
}

const sampleInput = { organizationId: 102, sampleType: 'Другое', field: 'A', well: 'H', receivedAt: '2026-12-18', location: 'Lab' }
const childInput = { organizationId: 102, receivedAt: '2026-12-18', location: 'Lab-2', subsampleInterval: '1-2' }

function sampleOf(result: { body: unknown }) {
  return (result.body as { sample: Sample }).sample
}

function linkOf(state: MockState, recordId: number, fieldId: number) {
  return state.constructorRecords.find(row => row.id === recordId)?.values.find(value => value.fieldId === fieldId)?.value
}

function withSampleGrants(state: MockState, grantIds: string[]): MockState {
  const scope = { type: 'organization' as const, organizationId: 102, corporationId: 1 }
  return {
    ...state,
    roles: [...state.roles, { id: 'role-samples-limited', displayName: 'Ограниченный реестр', grantIds, delegationGrantIds: [], ownerScope: scope }],
    assignments: [...state.assignments, { id: 'asg-samples-limited', userId: 4, roleId: 'role-samples-limited', scope }],
  }
}

describe('subsample constructor binding', () => {
  it('AC-01 AC-02: standalone registration reuses existing production records and can create a new chain', () => {
    const setup = setupChain()
    const saved = saveFill(setup)
    const area = createRecord(saved.state, setup.token, setup.org, { group: setup.areaId, data: { AreaName: { type: 'string', value: 'North' } } })
    const pad = createRecord(area.state, setup.token, setup.org, { group: setup.padId, data: { PadName: { type: 'string', value: 'Pad-5' }, PadArea: { type: 'integer', value: '@record:' + (area.body as { id: number }).id } } })
    const hole = createRecord(pad.state, setup.token, setup.org, { group: setup.holeId, data: { HoleName: { type: 'string', value: 'H-1' }, HolePad: { type: 'integer', value: '@record:' + (pad.body as { id: number }).id } } })
    const existing = registerSample(hole.state, setup.token, {
      ...sampleInput,
      constructorOrigin: fillOrigin(setup, hole.state, {
        [setup.areaId]: { mode: 'existing', recordId: (area.body as { id: number }).id },
        [setup.padId]: { mode: 'existing', recordId: (pad.body as { id: number }).id },
        [setup.holeId]: { mode: 'existing', recordId: (hole.body as { id: number }).id },
      }),
    })
    expect(existing.status, JSON.stringify(existing.body)).toBe(201)
    expect(existing.state.constructorRecords.filter(row => row.nodeId === setup.areaId)).toHaveLength(1)
    expect(existing.state.constructorRecords.filter(row => row.nodeId === setup.holeId)).toHaveLength(1)
    const created = registerSample(existing.state, setup.token, {
      ...sampleInput,
      well: 'H-2',
      constructorOrigin: fillOrigin(setup, existing.state, {
        [setup.areaId]: { mode: 'create', values: { [setup.areaName]: 'South' } },
        [setup.padId]: { mode: 'create', values: { [setup.padName]: 'Pad-9' } },
        [setup.holeId]: { mode: 'create', values: { [setup.holeName]: 'H-2' } },
      }),
    })
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    expect(created.state.constructorRecords.filter(row => row.nodeId === setup.areaId)).toHaveLength(2)
    expect(sampleOf(created).constructorBinding?.recordId).not.toBe(sampleOf(existing).constructorBinding?.recordId)
  })

  it('AC-03 AC-05 AC-06 AC-08: bound parent subsamples get own roots, share production IDs and survive reread', () => {
    const setup = setupChain()
    const saved = saveFill(setup)
    const firstParent = registerSample(saved.state, setup.token, {
      ...sampleInput,
      constructorOrigin: fillOrigin(setup, saved.state, {
        [setup.areaId]: { mode: 'create', values: { [setup.areaName]: 'North' } },
        [setup.padId]: { mode: 'create', values: { [setup.padName]: 'Pad-5' } },
        [setup.holeId]: { mode: 'create', values: { [setup.holeName]: 'H-1' } },
      }),
    })
    expect(firstParent.status, JSON.stringify(firstParent.body)).toBe(201)
    const parentA = sampleOf(firstParent)
    const holeA = firstParent.state.constructorRecords.find(row => row.nodeId === setup.holeId)!
    const areaA = firstParent.state.constructorRecords.find(row => row.nodeId === setup.areaId)!
    const parentRoot = firstParent.state.constructorRecords.find(row => row.id === parentA.constructorBinding?.recordId)!
    const parentSnapshot = JSON.stringify(parentRoot)
    const holeSnapshot = JSON.stringify(holeA)
    const child1 = registerSubsample(firstParent.state, setup.token, { ...childInput, parentId: parentA.id })
    expect(child1.status, JSON.stringify(child1.body)).toBe(201)
    const child2 = registerSubsample(child1.state, setup.token, { ...childInput, parentId: parentA.id, location: 'Lab-3' })
    expect(child2.status, JSON.stringify(child2.body)).toBe(201)
    const first = sampleOf(child1)
    const second = sampleOf(child2)
    expect(first.code.endsWith('-01')).toBe(true)
    expect(second.code.endsWith('-02')).toBe(true)
    expect(first.constructorBinding?.recordId).toBeDefined()
    expect(second.constructorBinding?.recordId).toBeDefined()
    expect(first.constructorBinding?.recordId).not.toBe(parentA.constructorBinding?.recordId)
    expect(second.constructorBinding?.recordId).not.toBe(first.constructorBinding?.recordId)
    expect(first.constructorBinding?.numericId).not.toBe(second.constructorBinding?.numericId)
    expect(linkOf(child2.state, first.constructorBinding!.recordId, setup.sampleHole)).toBe('@record:' + holeA.id)
    expect(linkOf(child2.state, second.constructorBinding!.recordId, setup.sampleHole)).toBe('@record:' + holeA.id)
    expect(child2.state.constructorRecords.filter(row => row.nodeId === setup.holeId)).toHaveLength(1)
    expect(child2.state.constructorRecords.filter(row => row.nodeId === setup.areaId)).toHaveLength(1)
    expect(JSON.stringify(child2.state.constructorRecords.find(row => row.id === parentA.constructorBinding?.recordId))).toBe(parentSnapshot)
    expect(JSON.stringify(child2.state.constructorRecords.find(row => row.id === holeA.id))).toBe(holeSnapshot)
    expect(child2.state.samples?.find(item => item.id === parentA.id)?.constructorBinding).toEqual(parentA.constructorBinding)

    const secondParent = registerSample(child2.state, setup.token, {
      ...sampleInput,
      well: 'H-9',
      constructorOrigin: fillOrigin(setup, child2.state, {
        [setup.areaId]: { mode: 'existing', recordId: areaA.id },
        [setup.padId]: { mode: 'existing', recordId: firstParent.state.constructorRecords.find(row => row.nodeId === setup.padId)!.id },
        [setup.holeId]: { mode: 'create', values: { [setup.holeName]: 'H-9' } },
      }),
    })
    expect(secondParent.status, JSON.stringify(secondParent.body)).toBe(201)
    const parentB = sampleOf(secondParent)
    const otherChild = registerSubsample(secondParent.state, setup.token, { ...childInput, parentId: parentB.id })
    expect(otherChild.status, JSON.stringify(otherChild.body)).toBe(201)
    const rival = sampleOf(otherChild)
    expect(rival.code.endsWith('-01')).toBe(true)
    expect(rival.constructorBinding?.recordId).not.toBe(first.constructorBinding?.recordId)
    expect(rival.constructorBinding?.numericId).not.toBe(first.constructorBinding?.numericId)

    const reread = readSample(otherChild.state, setup.token, setup.org, first.id)
    expect(reread.status).toBe(200)
    const projected = (reread.body as { sample: Sample }).sample
    expect(projected.constructorBinding).toEqual(first.constructorBinding)
    expect(projected.customValues?.['custom-hole']).toBe('H-1')
    expect(projected.parentId).toBe(parentA.id)
    const report = combinedConstructorData(otherChild.state, setup.token, setup.org, [{ group: setup.sampleId, fields: [setup.sampleHole] }])
    expect(report.status).toBe(200)
    const objects = (report.body as Array<{ data: { objects: Array<{ id: number }> } }>)[0].data.objects
    expect(objects.some(row => row.id === first.constructorBinding?.recordId)).toBe(true)
    expect(objects.some(row => row.id === rival.constructorBinding?.recordId)).toBe(true)
  })

  it('AC-04 AC-07: second-level subsample keeps hierarchy, inherited origin snapshot and live constructor fields', () => {
    const setup = setupChain()
    const saved = saveFill(setup)
    const created = registerSample(saved.state, setup.token, {
      ...sampleInput,
      constructorOrigin: fillOrigin(setup, saved.state, {
        [setup.areaId]: { mode: 'create', values: { [setup.areaName]: 'North' } },
        [setup.padId]: { mode: 'create', values: { [setup.padName]: 'Pad-5' } },
        [setup.holeId]: { mode: 'create', values: { [setup.holeName]: 'H-1' } },
      }),
    })
    const parent = sampleOf(created)
    const child = registerSubsample(created.state, setup.token, { ...childInput, parentId: parent.id })
    expect(child.status, JSON.stringify(child.body)).toBe(201)
    const subsample = sampleOf(child)
    const hole = child.state.constructorRecords.find(row => row.nodeId === setup.holeId)!
    const nested = registerSubsample(child.state, setup.token, { ...childInput, parentId: subsample.id, subsampleInterval: '1-1' })
    expect(nested.status, JSON.stringify(nested.body)).toBe(201)
    const grandchild = sampleOf(nested)
    expect(grandchild.parentId).toBe(subsample.id)
    expect(grandchild.code.startsWith(subsample.code + '-')).toBe(true)
    expect(grandchild.constructorBinding?.recordId).not.toBe(subsample.constructorBinding?.recordId)
    expect(linkOf(nested.state, grandchild.constructorBinding!.recordId, setup.sampleHole)).toBe('@record:' + hole.id)
    const storedGrandchild = nested.state.samples?.find(item => item.id === grandchild.id)
    const origin = { field: storedGrandchild?.field, well: storedGrandchild?.well, formation: storedGrandchild?.formation, interval: storedGrandchild?.interval, sampleType: storedGrandchild?.sampleType }
    expect(origin).toMatchObject({ field: 'A', well: 'H' })
    const moved = updateSampleSchema(nested.state, setup.token, {
      organizationId: setup.org,
      sampleId: parent.id,
      values: { location: 'Lab-moved' },
      requiredFields: [],
    })
    expect(moved.status).toBe(200)
    const renamedHole = {
      ...moved.state,
      constructorRecords: moved.state.constructorRecords.map(row => row.id === hole.id ? { ...row, values: row.values.map(value => value.fieldId === setup.holeName ? { ...value, value: 'H-live' } : value) } : row),
    }
    expect(moved.state.samples?.find(item => item.id === grandchild.id)).toMatchObject(origin)
    const live = readSample(renamedHole, setup.token, setup.org, grandchild.id)
    expect((live.body as { sample: Sample }).sample.customValues?.['custom-hole']).toBe('H-live')
    expect(renamedHole.samples?.find(item => item.id === grandchild.id)).toMatchObject(origin)
    const parentUnchanged = moved.state.samples?.find(item => item.id === parent.id)
    expect(parentUnchanged?.field).toBe('A')
    expect(parentUnchanged?.well).toBe('H')
    expect(parentUnchanged?.location).toBe('Lab-moved')
  })

  it('AC-09 AC-10 AC-11: rejects foreign, incompatible and unauthorized writes; unbound parent stays unbound', () => {
    const setup = setupChain()
    const saved = saveFill(setup)
    const created = registerSample(saved.state, setup.token, {
      ...sampleInput,
      constructorOrigin: fillOrigin(setup, saved.state, {
        [setup.areaId]: { mode: 'create', values: { [setup.areaName]: 'North' } },
        [setup.padId]: { mode: 'create', values: { [setup.padName]: 'Pad-5' } },
        [setup.holeId]: { mode: 'create', values: { [setup.holeName]: 'H-1' } },
      }),
    })
    const parent = sampleOf(created)
    const beforeRecords = created.state.constructorRecords.length
    const beforeSamples = created.state.samples?.length
    const limited = login('employee.b@example.test', withSampleGrants(created.state, ['g-samples-read', 'g-samples-create', 'g-constructor-schema-read', 'g-constructor-records-read']))
    const denied = registerSubsample(limited.state, limited.token, { ...childInput, parentId: parent.id })
    expect(denied.status).toBe(403)
    expect(denied.state.samples).toHaveLength(beforeSamples ?? 0)
    expect(denied.state.constructorRecords).toHaveLength(beforeRecords)

    const foreign = login('admin.a@example.test', created.state)
    const otherOrg = registerSubsample(foreign.state, foreign.token, { organizationId: 101, parentId: parent.id, receivedAt: '2026-12-18', location: 'Lab' })
    expect(otherOrg.status).not.toBe(201)
    expect(otherOrg.state.samples).toEqual(created.state.samples)

    const broken = {
      ...created.state,
      constructorRecords: created.state.constructorRecords.filter(row => row.id !== parent.constructorBinding?.recordId),
    }
    const missing = registerSubsample(broken, setup.token, { ...childInput, parentId: parent.id })
    expect(missing.status).toBe(400)
    expect(missing.state).toBe(broken)

    const cancelled = registerSubsample(created.state, setup.token, {
      ...childInput,
      parentId: parent.id,
      documentFields: [{ fieldId: 'sampleDocuments', files: [{ filename: 'bad.exe', mimeType: 'application/x-msdownload', bytes: new Uint8Array([1]) }] }],
    })
    expect(cancelled.status).toBe(400)
    expect(cancelled.state).toBe(created.state)
    expect(cancelled.state.constructorRecords).toHaveLength(beforeRecords)

    const plainParent = registerSample(created.state, setup.token, { organizationId: 101, sampleType: 'Керн', field: 'Северное', well: '101', receivedAt: '2026-12-18', location: 'Склад' })
    expect(plainParent.status, JSON.stringify(plainParent.body)).toBe(201)
    const unbound = registerSubsample(plainParent.state, setup.token, { organizationId: 101, parentId: sampleOf(plainParent).id, receivedAt: '2026-12-18', location: 'Склад 2' })
    expect(unbound.status, JSON.stringify(unbound.body)).toBe(201)
    expect(sampleOf(unbound).constructorBinding).toBeUndefined()
    expect(sampleOf(unbound).parentId).toBe(sampleOf(plainParent).id)
  })

  it('creates a unique steel root for a bound parent without fill fields and keeps the melt record', () => {
    const loginState = login()
    const schema = applyConstructorTemplate(loginState.state, loginState.token, 102, STEEL_PIPE_TEMPLATE_ID)
    const node = (name: string) => schema.state.constructorNodes.find(item => item.organizationId === 102 && item.nameRu === name)!
    const field = (name: string, label: string) => schema.state.constructorFields.find(item => item.nodeId === node(name).id && item.tabId == null && item.nameRu === label)!
    const draft = (id: number, name: string, values: Record<string, string>) => ({ id, nodeId: node(name).id, values: Object.fromEntries(Object.entries(values).map(([key, value]) => [field(name, key).id, value])) })
    const values = Object.fromEntries([['Тип пробы', 'Патрубок'], ['Вид пробы', 'Первичная']].map(([key, label]) => {
      const source = field('Проба', key)
      return [source.id, directoryRef(schema.state.directoryEntries.find(entry => entry.directoryId === source.directoryId && Object.values(entry.values).includes(label))!.id)]
    }))
    const created = registerSample(schema.state, loginState.token, {
      organizationId: 102, sampleType: 'Другое', field: 'Завод', well: 'Изделие', receivedAt: '2026-12-18', location: 'Склад',
      constructorOrigin: {
        nodeId: node('Изделие / заготовка').id, recordId: -5, values, draftRecords: [
          draft(-5, 'Изделие / заготовка', { 'ID завод-заказчик': '@record:-1', 'ID Партия труб': '@record:-4', 'ID плавка': '@record:-2' }),
          draft(-6, 'Заготовки партии', { 'ID партия труб': '@record:-4', 'ID заготовка или слиток': '@record:-3' }),
          draft(-4, 'Партия труб', { Номер: 'Batch' }), draft(-3, 'Заготовка или слиток', { Номер: 'Billet', 'ID Плавка': '@record:-2' }),
          draft(-2, 'Плавка', { Номер: 'Heat' }), draft(-1, 'Завод-заказчик', { Название: 'Plant' }),
        ],
      },
    })
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    const parent = sampleOf(created)
    const melt = created.state.constructorRecords.find(row => row.nodeId === node('Плавка').id)!
    const meltCount = created.state.constructorRecords.filter(row => row.nodeId === node('Плавка').id).length
    const child = registerSubsample(created.state, loginState.token, { organizationId: 102, parentId: parent.id, receivedAt: '2026-12-18', location: 'Склад 2' })
    expect(child.status, JSON.stringify(child.body)).toBe(201)
    const subsample = sampleOf(child)
    expect(subsample.constructorBinding?.recordId).toBeDefined()
    expect(subsample.constructorBinding?.recordId).not.toBe(parent.constructorBinding?.recordId)
    expect(subsample.constructorBinding?.numericId).not.toBe(Number(subsample.code.match(/(\d+)$/)?.[1]))
    expect(child.state.constructorRecords.filter(row => row.nodeId === node('Плавка').id)).toHaveLength(meltCount)
    const childRoot = child.state.constructorRecords.find(row => row.id === subsample.constructorBinding?.recordId)!
    const parentRoot = child.state.constructorRecords.find(row => row.id === parent.constructorBinding?.recordId)!
    const meltLink = parentRoot.values.find(value => value.value === '@record:' + melt.id || created.state.constructorRecords.some(record => record.id === Number(String(value.value).replace('@record:', '')) && record.nodeId === node('Изделие / заготовка').id))
    expect(childRoot.values.some(value => parentRoot.values.some(parentValue => parentValue.fieldId === value.fieldId && parentValue.value === value.value && String(value.value).startsWith('@record:')))).toBe(true)
    expect(meltLink).toBeDefined()
    const rivalParent = registerSample(child.state, loginState.token, {
      organizationId: 102, sampleType: 'Другое', field: 'Завод', well: 'Изделие-2', receivedAt: '2026-12-18', location: 'Склад',
      constructorOrigin: { nodeId: created.state.constructorRecords.find(row => row.nodeId === node('Изделие / заготовка').id)!.nodeId, recordId: created.state.constructorRecords.find(row => row.nodeId === node('Изделие / заготовка').id)!.id, values },
    })
    expect(rivalParent.status, JSON.stringify(rivalParent.body)).toBe(201)
    const rivalChild = registerSubsample(rivalParent.state, loginState.token, { organizationId: 102, parentId: sampleOf(rivalParent).id, receivedAt: '2026-12-18', location: 'Склад 3' })
    expect(rivalChild.status, JSON.stringify(rivalChild.body)).toBe(201)
    expect(sampleOf(rivalChild).code.endsWith('-01')).toBe(true)
    expect(sampleOf(child).code.endsWith('-01')).toBe(true)
    expect(sampleOf(rivalChild).constructorBinding?.numericId).not.toBe(sampleOf(child).constructorBinding?.numericId)
    const projected = readSample(created.state, loginState.token, 102, parent.id)
    expect(projected.status).toBe(200)
    const live = (projected.body as { sample: Sample }).sample
    const stored = created.state.samples?.find(item => item.id === parent.id)
    expect(stored).toBeDefined()
    if (stored && (live.field !== stored.field || live.well !== stored.well)) {
      const mismatched = registerSubsample(created.state, loginState.token, {
        organizationId: 102, parentId: parent.id, receivedAt: '2026-12-18', location: 'Склад 4',
        field: live.field, well: live.well,
      })
      expect(mismatched.status).toBe(400)
      expect((mismatched.body as { code: string }).code).toBe('inherited_mismatch')
      expect(mismatched.state.samples).toEqual(created.state.samples)
    }
    expect(child.state.samples?.find(item => item.id === subsample.id)?.field).toBe(stored?.field)
    expect(child.state.samples?.find(item => item.id === subsample.id)?.well).toBe(stored?.well)
  })
})

function withIdentifier(setup: ReturnType<typeof setupChain>) {
  const created = createField(setup.state, setup.token, setup.org, { name_en: 'Identifier', name_ru: 'Identifier', type: 'integer', group: setup.sampleId })
  expect(created.status, JSON.stringify(created.body)).toBe(201)
  return { ...setup, state: created.state, identifierId: (created.body as { id: number }).id }
}

function registerBoundParent(setup: ReturnType<typeof setupChain>, state: MockState, holeName: string) {
  const created = registerSample(state, setup.token, {
    ...sampleInput,
    well: holeName,
    constructorOrigin: fillOrigin(setup, state, {
      [setup.areaId]: { mode: 'create', values: { [setup.areaName]: 'North-' + holeName } },
      [setup.padId]: { mode: 'create', values: { [setup.padName]: 'Pad-' + holeName } },
      [setup.holeId]: { mode: 'create', values: { [setup.holeName]: holeName } },
    }),
  })
  expect(created.status, JSON.stringify(created.body)).toBe(201)
  return created
}

function registerChildren(state: MockState, token: string, parentId: string, count: number) {
  let next = state
  const children: Sample[] = []
  for (let index = 0; index < count; index++) {
    const created = registerSubsample(next, token, { ...childInput, parentId, location: 'Lab-' + (index + 2) })
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    children.push(sampleOf(created))
    next = created.state
  }
  return { state: next, children }
}

function bindingIds(samples: Sample[]) {
  return samples.map(sample => sample.constructorBinding?.numericId)
}

function expectUniqueNumericIds(samples: Sample[]) {
  const ids = bindingIds(samples)
  expect(ids.every(id => Number.isSafeInteger(id))).toBe(true)
  expect(new Set(ids).size).toBe(ids.length)
}

describe('constructor binding numericId uniqueness', () => {
  it('AC-01 AC-04 AC-07: arbitrary constructor with Identifier keeps unique numericIds for a parent and five subsamples', () => {
    const setup = withIdentifier(setupChain())
    const saved = saveFill(setup)
    const created = registerBoundParent(setup, saved.state, 'H-1')
    const parent = sampleOf(created)
    const registrationNumericId = Number(parent.code.match(/(\d+)$/)?.[1])
    expect(registrationNumericId).toBe(5)
    expect(parent.constructorBinding?.numericId).toBe(parent.constructorBinding?.recordId)
    expect(parent.constructorBinding?.numericId).not.toBe(registrationNumericId)
    const parentRoot = created.state.constructorRecords.find(row => row.id === parent.constructorBinding?.recordId)!
    expect(parentRoot.values.find(value => value.fieldId === setup.identifierId)?.value).toBe('1')
    const parentSnapshot = JSON.stringify(parentRoot)
    const children = registerChildren(created.state, setup.token, parent.id, 5)
    expect(children.children).toHaveLength(5)
    expect(children.children[0].code.endsWith('-01')).toBe(true)
    expect(children.children[4].code.endsWith('-05')).toBe(true)
    expectUniqueNumericIds([parent, ...children.children])
    for (const child of children.children) {
      expect(child.constructorBinding?.recordId).toBeDefined()
      expect(child.constructorBinding?.recordId).not.toBe(parent.constructorBinding?.recordId)
      expect(child.constructorBinding?.numericId).toBe(child.constructorBinding?.recordId)
      expect(child.constructorBinding?.numericId).not.toBe(Number(child.code.match(/(\d+)$/)?.[1]))
      expect(linkOf(children.state, child.constructorBinding!.recordId, setup.sampleHole)).toBe(linkOf(children.state, parent.constructorBinding!.recordId, setup.sampleHole))
    }
    expect(JSON.stringify(children.state.constructorRecords.find(row => row.id === parent.constructorBinding?.recordId))).toBe(parentSnapshot)
    expect(children.state.samples?.find(item => item.id === parent.id)?.constructorBinding).toEqual(parent.constructorBinding)
    const reread = readSample(children.state, setup.token, setup.org, parent.id)
    expect(reread.status).toBe(200)
    expect((reread.body as { sample: Sample }).sample.constructorBinding).toEqual(parent.constructorBinding)
    const report = combinedConstructorData(children.state, setup.token, setup.org, [{ group: setup.sampleId, fields: [setup.sampleHole] }])
    expect(report.status).toBe(200)
    const objects = (report.body as Array<{ data: { objects: Array<{ id: number }> } }>)[0].data.objects
    expect(objects.some(row => row.id === parent.constructorBinding?.recordId)).toBe(true)
    expect(objects.some(row => row.id === children.children[4].constructorBinding?.recordId)).toBe(true)
  })

  it('AC-02 AC-03 AC-04: arbitrary constructor without Identifier keeps unique numericIds across parents and a later standalone sample', () => {
    const setup = setupChain()
    const saved = saveFill(setup)
    const firstParent = registerBoundParent(setup, saved.state, 'H-1')
    const parentA = sampleOf(firstParent)
    const firstChildren = registerChildren(firstParent.state, setup.token, parentA.id, 5)
    const secondParent = registerBoundParent(setup, firstChildren.state, 'H-2')
    const parentB = sampleOf(secondParent)
    const secondChildren = registerChildren(secondParent.state, setup.token, parentB.id, 5)
    const standalone = registerBoundParent(setup, secondChildren.state, 'H-3')
    const parentC = sampleOf(standalone)
    const all = [parentA, ...firstChildren.children, parentB, ...secondChildren.children, parentC]
    expectUniqueNumericIds(all)
    for (const sample of all) {
      expect(sample.constructorBinding?.numericId).toBe(sample.constructorBinding?.recordId)
    }
    expect(firstChildren.children[0].code.endsWith('-01')).toBe(true)
    expect(secondChildren.children[0].code.endsWith('-01')).toBe(true)
    expect(firstChildren.children[0].constructorBinding?.numericId).not.toBe(secondChildren.children[0].constructorBinding?.numericId)
    expect(parentC.constructorBinding?.recordId).not.toBe(parentA.constructorBinding?.recordId)
    expect(linkOf(secondChildren.state, firstChildren.children[0].constructorBinding!.recordId, setup.sampleHole)).toBe(linkOf(firstParent.state, parentA.constructorBinding!.recordId, setup.sampleHole))
    expect(linkOf(secondChildren.state, secondChildren.children[0].constructorBinding!.recordId, setup.sampleHole)).toBe(linkOf(secondParent.state, parentB.constructorBinding!.recordId, setup.sampleHole))
  })

  it('AC-04 AC-05 AC-06: second-level subsamples stay unique with Identifier and keep production links', () => {
    const setup = withIdentifier(setupChain())
    const saved = saveFill(setup)
    const created = registerBoundParent(setup, saved.state, 'H-1')
    const parent = sampleOf(created)
    const hole = created.state.constructorRecords.find(row => row.nodeId === setup.holeId)!
    const child = registerSubsample(created.state, setup.token, { ...childInput, parentId: parent.id })
    expect(child.status, JSON.stringify(child.body)).toBe(201)
    const subsample = sampleOf(child)
    const nested = registerChildren(child.state, setup.token, subsample.id, 5)
    expectUniqueNumericIds([parent, subsample, ...nested.children])
    for (const grandchild of nested.children) {
      expect(grandchild.parentId).toBe(subsample.id)
      expect(grandchild.constructorBinding?.numericId).toBe(grandchild.constructorBinding?.recordId)
      expect(grandchild.constructorBinding?.recordId).not.toBe(subsample.constructorBinding?.recordId)
      expect(linkOf(nested.state, grandchild.constructorBinding!.recordId, setup.sampleHole)).toBe('@record:' + hole.id)
    }
    expect(nested.state.constructorRecords.filter(row => row.nodeId === setup.holeId)).toHaveLength(1)
    const storedParent = nested.state.samples?.find(item => item.id === parent.id)
    expect(storedParent?.constructorBinding).toEqual(parent.constructorBinding)
    const live = readSample(nested.state, setup.token, setup.org, nested.children[0].id)
    expect((live.body as { sample: Sample }).sample.customValues?.['custom-hole']).toBe('H-1')
    expect((live.body as { sample: Sample }).sample.constructorBinding).toEqual(nested.children[0].constructorBinding)
  })

  it('AC-04 AC-05: steel template keeps registration numericId for the parent and unique subsample bindings', () => {
    const loginState = login()
    const schema = applyConstructorTemplate(loginState.state, loginState.token, 102, STEEL_PIPE_TEMPLATE_ID)
    const node = (name: string) => schema.state.constructorNodes.find(item => item.organizationId === 102 && item.nameRu === name)!
    const field = (name: string, label: string) => schema.state.constructorFields.find(item => item.nodeId === node(name).id && item.tabId == null && item.nameRu === label)!
    const draft = (id: number, name: string, values: Record<string, string>) => ({ id, nodeId: node(name).id, values: Object.fromEntries(Object.entries(values).map(([key, value]) => [field(name, key).id, value])) })
    const values = Object.fromEntries([['Тип пробы', 'Патрубок'], ['Вид пробы', 'Первичная']].map(([key, label]) => {
      const source = field('Проба', key)
      return [source.id, directoryRef(schema.state.directoryEntries.find(entry => entry.directoryId === source.directoryId && Object.values(entry.values).includes(label))!.id)]
    }))
    const created = registerSample(schema.state, loginState.token, {
      organizationId: 102, sampleType: 'Другое', field: 'Завод', well: 'Изделие', receivedAt: '2026-12-18', location: 'Склад',
      constructorOrigin: {
        nodeId: node('Изделие / заготовка').id, recordId: -5, values, draftRecords: [
          draft(-5, 'Изделие / заготовка', { 'ID завод-заказчик': '@record:-1', 'ID Партия труб': '@record:-4', 'ID плавка': '@record:-2' }),
          draft(-6, 'Заготовки партии', { 'ID партия труб': '@record:-4', 'ID заготовка или слиток': '@record:-3' }),
          draft(-4, 'Партия труб', { Номер: 'Batch' }), draft(-3, 'Заготовка или слиток', { Номер: 'Billet', 'ID Плавка': '@record:-2' }),
          draft(-2, 'Плавка', { Номер: 'Heat' }), draft(-1, 'Завод-заказчик', { Название: 'Plant' }),
        ],
      },
    })
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    const parent = sampleOf(created)
    const identifier = schema.state.constructorFields.find(item => item.nodeId === node('Проба').id && item.tabId == null && item.nameEn === 'Identifier')!
    const parentRoot = created.state.constructorRecords.find(row => row.id === parent.constructorBinding?.recordId)!
    expect(parent.constructorBinding?.numericId).toBe(Number(parent.code.match(/(\d+)$/)?.[1]))
    expect(parentRoot.values.find(value => value.fieldId === identifier.id)?.value).toBe(String(parent.constructorBinding?.numericId))
    const children = registerChildren(created.state, loginState.token, parent.id, 5)
    expectUniqueNumericIds([parent, ...children.children])
    const nested = registerSubsample(children.state, loginState.token, { organizationId: 102, parentId: children.children[0].id, receivedAt: '2026-12-18', location: 'Склад 3' })
    expect(nested.status, JSON.stringify(nested.body)).toBe(201)
    const grandchild = sampleOf(nested)
    expectUniqueNumericIds([parent, ...children.children, grandchild])
    expect(grandchild.constructorBinding?.recordId).not.toBe(children.children[0].constructorBinding?.recordId)
    expect(nested.state.samples?.find(item => item.id === parent.id)?.constructorBinding).toEqual(parent.constructorBinding)
    const melt = created.state.constructorRecords.find(row => row.nodeId === node('Плавка').id)!
    expect(nested.state.constructorRecords.filter(row => row.nodeId === node('Плавка').id)).toHaveLength(1)
    expect(nested.state.constructorRecords.some(row => row.id === melt.id)).toBe(true)
  })

  it('normalizes arbitrary DTO numericId when old stored bindings coexist with new records', () => {
    const setup = setupChain()
    const saved = saveFill(setup)
    const created = registerBoundParent(setup, saved.state, 'H-1')
    const parent = sampleOf(created)
    const child = registerSubsample(created.state, setup.token, { ...childInput, parentId: parent.id })
    expect(child.status, JSON.stringify(child.body)).toBe(201)
    const subsample = sampleOf(child)
    const parentRecordId = parent.constructorBinding!.recordId
    const childRecordId = subsample.constructorBinding!.recordId
    const storedParentNumericId = childRecordId
    expect(storedParentNumericId).not.toBe(parentRecordId)
    const storedParent = child.state.samples?.find(item => item.id === parent.id)
    const parentHistory = JSON.stringify(storedParent?.events)
    const parentCode = storedParent?.code
    const childCode = child.state.samples?.find(item => item.id === subsample.id)?.code
    const parentRootSnapshot = JSON.stringify(child.state.constructorRecords.find(row => row.id === parentRecordId))
    const childRootSnapshot = JSON.stringify(child.state.constructorRecords.find(row => row.id === childRecordId))
    const holeSnapshot = JSON.stringify(child.state.constructorRecords.find(row => row.nodeId === setup.holeId))
    const legacy = {
      ...child.state,
      samples: child.state.samples?.map(item => item.id === parent.id && item.constructorBinding
        ? { ...item, constructorBinding: { ...item.constructorBinding, numericId: storedParentNumericId } }
        : item),
    }
    expect(legacy.samples?.find(item => item.id === parent.id)?.constructorBinding).toEqual({
      nodeId: parent.constructorBinding!.nodeId,
      recordId: parentRecordId,
      numericId: storedParentNumericId,
    })
    expect(legacy.samples?.find(item => item.id === subsample.id)?.constructorBinding?.numericId).toBe(childRecordId)

    const listed = listSamples(legacy, setup.token, setup.org)
    expect(listed.status).toBe(200)
    const listedSamples = (listed.body as { samples: Sample[] }).samples
    const listedParent = listedSamples.find(item => item.id === parent.id)!
    const listedChild = listedSamples.find(item => item.id === subsample.id)!
    expect(listedParent.constructorBinding?.numericId).toBe(parentRecordId)
    expect(listedChild.constructorBinding?.numericId).toBe(childRecordId)
    expect(listedParent.constructorBinding?.numericId).not.toBe(listedChild.constructorBinding?.numericId)

    const card = readSample(legacy, setup.token, setup.org, parent.id)
    expect(card.status).toBe(200)
    expect((card.body as { sample: Sample }).sample.constructorBinding).toEqual(listedParent.constructorBinding)
    const childCard = readSample(legacy, setup.token, setup.org, subsample.id)
    expect((childCard.body as { sample: Sample }).sample.constructorBinding).toEqual(listedChild.constructorBinding)

    const updated = updateSampleSchema(legacy, setup.token, {
      organizationId: setup.org,
      sampleId: parent.id,
      values: { location: 'Стеллаж 4' },
      requiredFields: [],
    })
    expect(updated.status, JSON.stringify(updated.body)).toBe(200)
    expect(sampleOf(updated).constructorBinding).toEqual(listedParent.constructorBinding)
    expect(updated.state.samples?.find(item => item.id === parent.id)?.constructorBinding?.numericId).toBe(storedParentNumericId)
    expect(updated.state.samples?.find(item => item.id === parent.id)?.constructorBinding?.recordId).toBe(parentRecordId)
    expect(updated.state.samples?.find(item => item.id === parent.id)?.code).toBe(parentCode)
    expect(updated.state.samples?.find(item => item.id === subsample.id)?.code).toBe(childCode)
    expect(JSON.stringify(updated.state.constructorRecords.find(row => row.id === parentRecordId))).toBe(parentRootSnapshot)
    expect(JSON.stringify(updated.state.constructorRecords.find(row => row.id === childRecordId))).toBe(childRootSnapshot)
    expect(JSON.stringify(updated.state.constructorRecords.find(row => row.nodeId === setup.holeId))).toBe(holeSnapshot)
    expect(JSON.stringify(legacy.samples?.find(item => item.id === parent.id)?.events)).toBe(parentHistory)

    const limited = login('employee.b@example.test', withSampleGrants(legacy, ['g-samples-read']))
    const early = listSamples(limited.state, limited.token, setup.org)
    expect(early.status).toBe(200)
    const earlyParent = (early.body as { samples: Sample[] }).samples.find(item => item.id === parent.id)!
    const earlyChild = (early.body as { samples: Sample[] }).samples.find(item => item.id === subsample.id)!
    expect(earlyParent.constructorBinding?.numericId).toBe(parentRecordId)
    expect(earlyChild.constructorBinding?.numericId).toBe(childRecordId)
    const earlyCard = readSample(limited.state, limited.token, setup.org, parent.id)
    expect(earlyCard.status).toBe(200)
    expect((earlyCard.body as { sample: Sample }).sample.constructorBinding?.numericId).toBe(parentRecordId)
    expect(limited.state.samples?.find(item => item.id === parent.id)?.constructorBinding?.numericId).toBe(storedParentNumericId)
  })
})
