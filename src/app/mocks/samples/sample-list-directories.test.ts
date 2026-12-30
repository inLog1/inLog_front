import { describe, expect, it } from 'vitest'
import { loginWithPassword } from '../auth/flow'
import { createSeed } from '../db/seed'
import { MOCK_SCHEMA_VERSION, PUBLIC_FIXTURE_PASSWORD } from '../db/constants'
import { migrateMockDocument } from '../db/migrate'
import { createDirectoryRecord, deleteDirectoryRecord } from '../personnel/directories'
import {
  sampleInspectionDirectoryId,
  sampleInspectionRecordId,
  sampleStageDirectoryId,
  sampleStageRecordId,
  sampleStageRoleFieldId,
  sampleStageTitleFieldId,
} from '../../../entities/sample/model/catalog'
import { registryConfig } from './registry-settings'
import { deleteSampleRecord, readSample, registerSample } from './service'
import { ensureSampleListDirectories } from './sample-list-directories'
import { NTC_TMK_ORGANIZATION_ID } from '../db/ntc-tmk-seed'
import type { Sample } from '../../../entities/sample/model/types'
import type { SampleRegistryConfig } from '../../../entities/sample/model/registry-config'

function fixture(email = 'owner@example.test') {
  const login = loginWithPassword(createSeed(), email, PUBLIC_FIXTURE_PASSWORD)
  return { state: login.state, token: (login.body as { access_token: string }).access_token }
}

describe('organization sample status and inspection directories', () => {
  it('seeds samples directories and binds the system fields', () => {
    const { state } = fixture()
    expect(state.directoryDefinitions.filter(item => item.id === sampleStageDirectoryId(101))).toHaveLength(1)
    expect(state.directoryDefinitions.find(item => item.id === sampleStageDirectoryId(101))?.sections).toEqual(['samples'])
    expect(state.directoryEntries.filter(item => item.directoryId === sampleStageDirectoryId(101))).toHaveLength(5)
    expect(state.directoryDefinitions.filter(item => item.id === sampleInspectionDirectoryId(101))).toHaveLength(1)
    expect(state.directoryEntries.filter(item => item.directoryId === sampleInspectionDirectoryId(101))).toHaveLength(4)
    const config = registryConfig(state, 101)
    expect(config.fields.find(field => field.id === 'stage')).toMatchObject({ type: 'select', directoryId: sampleStageDirectoryId(101), source: 'directory' })
    expect(config.fields.find(field => field.id === 'inspection')).toMatchObject({ type: 'select', directoryId: sampleInspectionDirectoryId(101), source: 'directory' })
    expect(ensureSampleListDirectories(state)).toBe(state)
  })

  it('registers by label, stores record refs and returns readable labels', () => {
    const { state, token } = fixture()
    const registered = registerSample(state, token, {
      organizationId: 101,
      sampleType: 'Керн',
      field: 'Цех',
      well: 'Труба',
      location: 'Склад',
      receivedAt: '2026-12-18',
      stage: 'Поступила',
      inspection: 'Не проведён',
    })
    expect(registered.status).toBe(201)
    const sample = (registered.body as { sample: Sample }).sample
    expect(sample.stage).toBe('Поступила')
    expect(sample.inspection).toBe('Не проведён')
    expect(sample.stageId).toBe(`@directory:${sampleStageRecordId(101, 'sample-stage-received')}`)
    expect(sample.inspectionId).toBe(`@directory:${sampleInspectionRecordId(101, 'sample-inspection-pending')}`)
    const stored = registered.state.samples?.find(item => item.id === sample.id)
    expect(stored?.stage).toBe(`@directory:${sampleStageRecordId(101, 'sample-stage-received')}`)
    expect(stored?.inspection).toBe(`@directory:${sampleInspectionRecordId(101, 'sample-inspection-pending')}`)
  })

  it('accepts a new status with a known role and rejects a missing role', () => {
    const { state, token } = fixture()
    const missingRole = createDirectoryRecord(state, token, sampleStageDirectoryId(101), {
      organizationId: 101,
      values: {
        [sampleStageTitleFieldId(101)]: 'Карантин',
        [sampleStageRoleFieldId(101)]: 'Другое',
      },
    })
    expect(missingRole.status).toBe(400)
    const created = createDirectoryRecord(state, token, sampleStageDirectoryId(101), {
      organizationId: 101,
      values: {
        [sampleStageTitleFieldId(101)]: 'Карантин',
        [sampleStageRoleFieldId(101)]: 'На хранении',
      },
    })
    expect(created.status).toBe(201)
    const recordId = (created.body as { id: string }).id
    const registered = registerSample(created.state, token, {
      organizationId: 101,
      sampleType: 'Керн',
      field: 'Цех',
      well: 'Труба',
      location: 'Склад',
      receivedAt: '2026-12-18',
      stage: `@directory:${recordId}`,
    })
    expect(registered.status).toBe(201)
    expect((registered.body as { sample: Sample }).sample.stage).toBe('Карантин')
    expect(registered.state.samples?.find(item => item.id === (registered.body as { sample: Sample }).sample.id)?.stage).toBe(`@directory:${recordId}`)
  })

  it('migrates stored labels to record ids without duplicating the directories', () => {
    const seed = createSeed()
    const legacy = {
      ...seed,
      schemaVersion: 28,
      samples: [{
        id: 'legacy-stage-1',
        organizationId: 101,
        code: '1',
        kind: 'Керн' as const,
        material: '',
        sampleType: 'Керн',
        field: 'Цех',
        well: 'Труба',
        formation: '',
        interval: '',
        collectedAt: '',
        receivedAt: '2026-12-18',
        container: '',
        quantity: '',
        supplier: '',
        document: '',
        conditions: '',
        location: 'Склад',
        inspection: 'Не проведён' as const,
        inspectionNote: '',
        stage: 'Поступила' as const,
        events: [],
      }],
      directoryDefinitions: seed.directoryDefinitions.filter(item => item.key !== 'sample-stages' && item.key !== 'sample-inspections'),
      directoryEntries: seed.directoryEntries.filter(item => !item.directoryId.includes('sample-stages') && !item.directoryId.includes('sample-inspections')),
    }
    const migrated = migrateMockDocument(legacy)
    expect(migrated).not.toBeNull()
    expect(migrated?.changed).toBe(true)
    expect(migrated?.state.schemaVersion).toBe(MOCK_SCHEMA_VERSION)
    expect(migrated?.state.samples?.[0].stage).toBe(`@directory:${sampleStageRecordId(101, 'sample-stage-received')}`)
    expect(migrated?.state.samples?.[0].inspection).toBe(`@directory:${sampleInspectionRecordId(101, 'sample-inspection-pending')}`)
    const again = migrateMockDocument(migrated!.state)
    expect(again).not.toBeNull()
    expect(again?.state.directoryDefinitions.filter(item => item.key === 'sample-stages' && item.organizationId === 101)).toHaveLength(1)
    expect(again?.state.directoryEntries.filter(item => item.id === sampleStageRecordId(101, 'sample-stage-received'))).toHaveLength(1)
  })

  it('does not delete a used status and does not restore a removed unused starter value', () => {
    const { state, token } = fixture()
    const registered = registerSample(state, token, {
      organizationId: 101,
      sampleType: 'Керн',
      field: 'Цех',
      well: 'Труба',
      location: 'Склад',
      receivedAt: '2026-12-18',
    })
    expect(registered.status).toBe(201)
    const usedId = sampleStageRecordId(101, 'sample-stage-received')
    const used = registered.state.directoryEntries.find(item => item.id === usedId)!
    expect(deleteDirectoryRecord(registered.state, token, 101, sampleStageDirectoryId(101), usedId, used.revision).status).toBe(409)
    const unusedId = sampleStageRecordId(101, 'sample-stage-study')
    const unused = registered.state.directoryEntries.find(item => item.id === unusedId)!
    const deleted = deleteDirectoryRecord(registered.state, token, 101, sampleStageDirectoryId(101), unusedId, unused.revision)
    expect(deleted.status).toBe(200)
    expect(ensureSampleListDirectories(deleted.state).directoryEntries.some(item => item.id === unusedId)).toBe(false)
    const sampleId = (registered.body as { sample: Sample }).sample.id
    const opened = readSample(deleted.state, token, 101, sampleId)
    expect((opened.body as { sample: Sample }).sample.stage).toBe('Поступила')
    const removed = deleteSampleRecord(deleted.state, token, 101, sampleId)
    expect(removed.status).toBe(200)
    const current = removed.state.directoryEntries.find(item => item.id === usedId)!
    expect(deleteDirectoryRecord(removed.state, token, 101, sampleStageDirectoryId(101), usedId, current.revision).status).toBe(200)
  })

  it('shows a registry constructor list in the samples catalog', () => {
    const { state } = fixture()
    const melt = state.constructorFields.find(field => field.organizationId === NTC_TMK_ORGANIZATION_ID && field.nameRu === 'Предприятие плавки')
    expect(melt?.directoryId).toBeTruthy()
    const directory = state.directoryDefinitions.find(item => item.id === melt?.directoryId)
    expect(directory?.title).toBe('Предприятие плавки')
    const current = registryConfig(state, NTC_TMK_ORGANIZATION_ID)
    const sampleNode = state.constructorNodes.find(node => node.organizationId === NTC_TMK_ORGANIZATION_ID && node.templateKey === 'steel-node-7')
    expect(sampleNode).toBeTruthy()
    const next: SampleRegistryConfig = {
      ...current,
      fields: [...current.fields, {
        id: 'custom-melt-plant',
        label: 'Предприятие плавки',
        type: 'select',
        source: 'constructor',
        section: 'receipt',
        visible: true,
        filterable: true,
        sortable: true,
        constructorRead: { rootNodeId: sampleNode!.id, steps: [], fieldId: melt!.id },
        constructorFill: true,
      }],
    }
    const stored = {
      ...state,
      sampleRegistrySettings: { ...state.sampleRegistrySettings, [NTC_TMK_ORGANIZATION_ID]: next },
      directoryDefinitions: state.directoryDefinitions.map(item => item.id === directory!.id ? { ...item, sections: ['constructor' as const] } : item),
    }
    const ensured = ensureSampleListDirectories(stored)
    expect(ensured.directoryDefinitions.find(item => item.id === directory!.id)?.sections).toEqual(expect.arrayContaining(['constructor', 'samples']))
  })
})
