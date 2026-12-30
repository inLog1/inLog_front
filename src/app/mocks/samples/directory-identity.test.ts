import { describe, expect, it } from 'vitest'
import { loginWithPassword } from '../auth/flow'
import { createSeed } from '../db/seed'
import { PUBLIC_FIXTURE_PASSWORD } from '../db/constants'
import { createDirectoryRecord, updateDirectoryRecord } from '../personnel/directories'
import {
  directoryRecordRef,
  sampleInspectionDirectoryId,
  sampleInspectionRoleFieldId,
  sampleInspectionTitleFieldId,
  sampleStageDirectoryId,
  sampleStageRoleFieldId,
  sampleStageTitleFieldId,
} from '../../../entities/sample/model/catalog'
import { canonicalDirectoryFacet } from '../../../pages/app/samples/model/registry-view'
import { filterSamples } from '../../../entities/sample/model/filters'
import { ALL_SAMPLE_INSPECTIONS, ALL_SAMPLE_STAGES, ALL_SAMPLE_TYPES } from '../../../entities/sample/model/filters'
import { initialSchemaValues, schemaSystemValues } from '../../../entities/sample/model/sample-schema'
import { registryConfig } from './registry-settings'
import { listSamples, readSample, registerSample, updateSampleSchema } from './service'
import type { Sample } from '../../../entities/sample/model/types'

function fixture(email = 'owner@example.test') {
  const login = loginWithPassword(createSeed(), email, PUBLIC_FIXTURE_PASSWORD)
  return { state: login.state, token: (login.body as { access_token: string }).access_token }
}

function addStage(state: ReturnType<typeof createSeed>, token: string, title: string, role: string) {
  const created = createDirectoryRecord(state, token, sampleStageDirectoryId(101), {
    organizationId: 101,
    values: {
      [sampleStageTitleFieldId(101)]: title,
      [sampleStageRoleFieldId(101)]: role,
    },
  })
  expect(created.status).toBe(201)
  return { state: created.state, id: (created.body as { id: string }).id, revision: (created.body as { revision: number }).revision }
}

function addInspection(state: ReturnType<typeof createSeed>, token: string, title: string, role: string) {
  const created = createDirectoryRecord(state, token, sampleInspectionDirectoryId(101), {
    organizationId: 101,
    values: {
      [sampleInspectionTitleFieldId(101)]: title,
      [sampleInspectionRoleFieldId(101)]: role,
    },
  })
  expect(created.status).toBe(201)
  return { state: created.state, id: (created.body as { id: string }).id, revision: (created.body as { revision: number }).revision }
}

function registerWith(state: ReturnType<typeof createSeed>, token: string, extra: Record<string, string>) {
  const registered = registerSample(state, token, {
    organizationId: 101,
    sampleType: 'Керн',
    field: 'Цех',
    well: extra.well ?? 'Труба',
    location: extra.location ?? 'Склад',
    receivedAt: '2026-12-18',
    stage: extra.stage,
    inspection: extra.inspection,
  })
  expect(registered.status).toBe(201)
  return { state: registered.state, sample: (registered.body as { sample: Sample }).sample }
}

describe('sample directory identity in mock DTO', () => {
  it('AC-01 AC-02: same titles keep distinct ids and filters count only matching samples', () => {
    const { state, token } = fixture()
    const firstStage = addStage(state, token, 'Карантин', 'На хранении')
    const secondStage = addStage(firstStage.state, token, 'Карантин', 'На хранении')
    const firstInspection = addInspection(secondStage.state, token, 'Проверено', 'Соответствует')
    const secondInspection = addInspection(firstInspection.state, token, 'Проверено', 'Соответствует')
    const left = registerWith(secondInspection.state, token, {
      well: 'Труба-1',
      stage: directoryRecordRef(firstStage.id),
      inspection: directoryRecordRef(firstInspection.id),
    })
    const right = registerWith(left.state, token, {
      well: 'Труба-2',
      stage: directoryRecordRef(secondStage.id),
      inspection: directoryRecordRef(secondInspection.id),
    })

    expect(left.sample.stage).toBe('Карантин')
    expect(right.sample.stage).toBe('Карантин')
    expect(left.sample.stageId).toBe(directoryRecordRef(firstStage.id))
    expect(right.sample.stageId).toBe(directoryRecordRef(secondStage.id))
    expect(left.sample.inspection).toBe('Проверено')
    expect(right.sample.inspection).toBe('Проверено')
    expect(left.sample.inspectionId).toBe(directoryRecordRef(firstInspection.id))
    expect(right.sample.inspectionId).toBe(directoryRecordRef(secondInspection.id))
    expect(left.sample.stageId).not.toBe(right.sample.stageId)

    const listed = listSamples(right.state, token, 101)
    expect(listed.status).toBe(200)
    const samples = (listed.body as { samples: Sample[] }).samples.filter((item) => item.id === left.sample.id || item.id === right.sample.id)
    const records = [
      { id: firstStage.id, label: 'Карантин' },
      { id: secondStage.id, label: 'Карантин' },
    ]
    const inspectionRecords = [
      { id: firstInspection.id, label: 'Проверено' },
      { id: secondInspection.id, label: 'Проверено' },
    ]
    const byFirstStage = filterSamples(
      samples,
      { search: '', sampleType: ALL_SAMPLE_TYPES, stage: directoryRecordRef(firstStage.id), inspection: ALL_SAMPLE_INSPECTIONS },
      undefined,
      (sample) => canonicalDirectoryFacet(sample.stageId || sample.stage || '', records),
      (sample) => canonicalDirectoryFacet(sample.inspectionId || sample.inspection, inspectionRecords),
    )
    expect(byFirstStage.filtered.map((item) => item.id)).toEqual([left.sample.id])
    expect(byFirstStage.counts.stage.get(directoryRecordRef(firstStage.id))).toBe(1)
    expect(byFirstStage.counts.stage.get(directoryRecordRef(secondStage.id))).toBe(1)

    const bySecondInspection = filterSamples(
      samples,
      { search: '', sampleType: ALL_SAMPLE_TYPES, stage: ALL_SAMPLE_STAGES, inspection: directoryRecordRef(secondInspection.id) },
      undefined,
      (sample) => canonicalDirectoryFacet(sample.stageId || sample.stage || '', records),
      (sample) => canonicalDirectoryFacet(sample.inspectionId || sample.inspection, inspectionRecords),
    )
    expect(bySecondInspection.filtered.map((item) => item.id)).toEqual([right.sample.id])
    expect(bySecondInspection.counts.inspection.get(directoryRecordRef(firstInspection.id))).toBe(1)
    expect(bySecondInspection.counts.inspection.get(directoryRecordRef(secondInspection.id))).toBe(1)
  })

  it('AC-03 AC-04: rename keeps identity and editing location does not replace stored ids', () => {
    const { state, token } = fixture()
    const firstStage = addStage(state, token, 'Карантин', 'На хранении')
    const secondStage = addStage(firstStage.state, token, 'Карантин', 'На хранении')
    const firstInspection = addInspection(secondStage.state, token, 'Проверено', 'Соответствует')
    const secondInspection = addInspection(firstInspection.state, token, 'Проверено', 'Соответствует')
    const registered = registerWith(secondInspection.state, token, {
      stage: directoryRecordRef(secondStage.id),
      inspection: directoryRecordRef(secondInspection.id),
    })
    const opened = readSample(registered.state, token, 101, registered.sample.id)
    expect(opened.status).toBe(200)
    const card = (opened.body as { sample: Sample }).sample
    expect(card.stage).toBe('Карантин')
    expect(card.stageId).toBe(directoryRecordRef(secondStage.id))
    expect(card.inspectionId).toBe(directoryRecordRef(secondInspection.id))

    const values = initialSchemaValues(card)
    expect(values.stage).toBe(directoryRecordRef(secondStage.id))
    expect(values.inspection).toBe(directoryRecordRef(secondInspection.id))
    const patch = schemaSystemValues(registryConfig(registered.state, 101), { ...values, location: 'Стеллаж Б' })
    const updated = updateSampleSchema(registered.state, token, {
      organizationId: 101,
      sampleId: registered.sample.id,
      values: { ...patch, location: 'Стеллаж Б' },
      requiredFields: [],
    })
    expect(updated.status).toBe(200)
    const stored = updated.state.samples?.find((item) => item.id === registered.sample.id)
    expect(stored?.location).toBe('Стеллаж Б')
    expect(stored?.stage).toBe(directoryRecordRef(secondStage.id))
    expect(stored?.inspection).toBe(directoryRecordRef(secondInspection.id))
    const saved = (updated.body as { sample: Sample }).sample
    expect(saved.stageId).toBe(directoryRecordRef(secondStage.id))
    expect(saved.inspectionId).toBe(directoryRecordRef(secondInspection.id))
    expect(saved.stage).toBe('Карантин')

    const current = updated.state.directoryEntries.find((item) => item.id === secondStage.id)!
    const renamed = updateDirectoryRecord(updated.state, token, sampleStageDirectoryId(101), secondStage.id, {
      organizationId: 101,
      expectedRevision: current.revision,
      values: {
        [sampleStageTitleFieldId(101)]: 'Карантин склада',
        [sampleStageRoleFieldId(101)]: 'На хранении',
      },
    })
    expect(renamed.status).toBe(200)
    const afterRename = (readSample(renamed.state, token, 101, registered.sample.id).body as { sample: Sample }).sample
    expect(afterRename.stageId).toBe(directoryRecordRef(secondStage.id))
    expect(afterRename.stage).toBe('Карантин склада')
    expect(renamed.state.samples?.find((item) => item.id === registered.sample.id)?.stage).toBe(directoryRecordRef(secondStage.id))
    expect(firstStage.id).not.toBe(secondStage.id)
    expect(firstInspection.id).not.toBe(secondInspection.id)
  })

  it('does not assign the first matching record when an old label is ambiguous', () => {
    const { state, token } = fixture()
    const firstStage = addStage(state, token, 'Карантин', 'На хранении')
    const secondStage = addStage(firstStage.state, token, 'Карантин', 'На хранении')
    const registered = registerWith(secondStage.state, token, { stage: directoryRecordRef(secondStage.id) })
    const ambiguous = updateSampleSchema(registered.state, token, {
      organizationId: 101,
      sampleId: registered.sample.id,
      values: { stage: 'Карантин', location: 'Склад' },
      requiredFields: [],
    })
    expect(ambiguous.status).toBe(400)
    expect(registered.state.samples?.find((item) => item.id === registered.sample.id)?.stage).toBe(directoryRecordRef(secondStage.id))
    expect(firstStage.id).not.toBe(secondStage.id)
  })
})
