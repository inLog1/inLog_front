import { describe, expect, it } from 'vitest'
import { loginWithPassword } from '../auth/flow'
import { createSeed } from '../db/seed'
import { PUBLIC_FIXTURE_PASSWORD } from '../db/constants'
import { migrateMockDocument } from '../db/migrate'
import { MOCK_SCHEMA_VERSION } from '../db/constants'
import { createDirectoryRecord, archiveDirectoryRecord, deleteDirectoryRecord } from '../personnel/directories'
import { sampleTypeClassificationFieldId, sampleTypeDirectoryId, sampleTypeRecordId, sampleTypeTitleFieldId } from '../../../entities/sample/model/catalog'
import { readRegistryConfig, registryConfig, saveRegistryConfig } from './registry-settings'
import { deleteSampleRecord, registerSample, readSample, updateSampleSchema } from './service'
import { ensureSampleTypeDirectories } from './sample-type-directory'
import type { Sample } from '../../../entities/sample/model/types'

function fixture(email = 'owner@example.test') {
  const login = loginWithPassword(createSeed(), email, PUBLIC_FIXTURE_PASSWORD)
  return { state: login.state, token: (login.body as { access_token: string }).access_token }
}

describe('organization sample type directory', () => {
  it('seeds one samples directory per organization and binds the system field', () => {
    const { state, token } = fixture()
    const directoryId = sampleTypeDirectoryId(101)
    expect(state.directoryDefinitions.filter(item => item.id === directoryId)).toHaveLength(1)
    expect(state.directoryEntries.filter(item => item.directoryId === directoryId)).toHaveLength(6)
    const config = registryConfig(state, 101)
    expect(config.fields.find(field => field.id === 'sampleType')).toMatchObject({ type: 'select', directoryId, source: 'directory' })
    expect(readRegistryConfig(state, token, 101).status).toBe(200)
    expect(ensureSampleTypeDirectories(state)).toBe(state)
  })

  it('registers a new type by stable id and keeps existing samples readable', () => {
    const { state, token } = fixture()
    const created = createDirectoryRecord(state, token, sampleTypeDirectoryId(101), {
      organizationId: 101,
      values: {
        [sampleTypeTitleFieldId(101)]: 'Сланец',
        [sampleTypeClassificationFieldId(101)]: 'Флюид',
      },
    })
    expect(created.status).toBe(201)
    const recordId = (created.body as { id: string }).id
    const registered = registerSample(created.state, token, {
      organizationId: 101,
      sampleType: `@directory:${recordId}`,
      field: 'Цех',
      well: 'Труба',
      location: 'Склад',
      receivedAt: '2026-12-18',
    })
    expect(registered.status).toBe(201)
    const sample = (registered.body as { sample: Sample }).sample
    expect(sample.sampleType).toBe(`@directory:${recordId}`)
    expect(sample.kind).toBe('Флюид')
    const again = ensureSampleTypeDirectories(registered.state)
    expect(again.directoryEntries.filter(item => item.directoryId === sampleTypeDirectoryId(101))).toHaveLength(7)
  })

  it('rejects archived, foreign and unclassified types on new registration', () => {
    const { state, token } = fixture('owner@example.test')
    const missingClass = createDirectoryRecord(state, token, sampleTypeDirectoryId(101), {
      organizationId: 101,
      values: { [sampleTypeTitleFieldId(101)]: 'Без класса', [sampleTypeClassificationFieldId(101)]: 'Другое' },
    })
    expect(missingClass.status).toBe(400)
    const created = createDirectoryRecord(state, token, sampleTypeDirectoryId(101), {
      organizationId: 101,
      values: { [sampleTypeTitleFieldId(101)]: 'Рапа', [sampleTypeClassificationFieldId(101)]: 'Флюид' },
    })
    const record = created.body as { id: string; revision: number }
    const archived = archiveDirectoryRecord(created.state, token, sampleTypeDirectoryId(101), record.id, {
      organizationId: 101,
      expectedRevision: record.revision,
      archived: true,
    })
    expect(archived.status).toBe(200)
    expect(registerSample(archived.state, token, {
      organizationId: 101,
      sampleType: `@directory:${record.id}`,
      field: 'Цех',
      well: 'Труба',
      location: 'Склад',
      receivedAt: '2026-12-18',
    }).status).toBe(400)
    expect(registerSample(state, token, {
      organizationId: 101,
      sampleType: `@directory:${sampleTypeRecordId(102, 'sample-type-core')}`,
      field: 'Цех',
      well: 'Труба',
      location: 'Склад',
      receivedAt: '2026-12-18',
    }).status).toBe(400)
  })

  it('migrates stored labels to record ids without duplicating the directory', () => {
    const seed = createSeed()
    const legacy = {
      ...seed,
      schemaVersion: 27,
      samples: [{
        id: 'legacy-1',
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
        events: [],
      }],
      directoryDefinitions: seed.directoryDefinitions.filter(item => item.key !== 'sample-types'),
      directoryEntries: seed.directoryEntries.filter(item => !item.directoryId.includes('sample-types')),
    }
    const migrated = migrateMockDocument(legacy)
    expect(migrated).not.toBeNull()
    expect(migrated?.changed).toBe(true)
    expect(migrated?.state.schemaVersion).toBe(MOCK_SCHEMA_VERSION)
    expect(migrated?.state.samples?.[0].sampleType).toBe(`@directory:${sampleTypeRecordId(101, 'sample-type-core')}`)
    const again = migrateMockDocument(migrated!.state)
    expect(again).not.toBeNull()
    expect(again?.state.directoryDefinitions.filter(item => item.key === 'sample-types' && item.organizationId === 101)).toHaveLength(1)
    expect(again?.state.directoryEntries.filter(item => item.id === sampleTypeRecordId(101, 'sample-type-core'))).toHaveLength(1)
  })

  it('changes a compatible user field type and refuses incompatible stored values', () => {
    const { state, token } = fixture()
    const current = registryConfig(state, 101)
    const field = { id: 'custom-batch', label: 'Партия', type: 'text' as const, section: 'origin', source: 'card' as const, visible: true, filterable: true, sortable: true }
    const saved = saveRegistryConfig(state, token, 101, { ...current, fields: [...current.fields, field] })
    expect(saved.status).toBe(200)
    const registered = registerSample(saved.state, token, {
      organizationId: 101,
      sampleType: 'Керн',
      field: 'Цех',
      well: 'Труба',
      location: 'Склад',
      receivedAt: '2026-12-18',
      customValues: { 'custom-batch': '12' },
    })
    expect(registered.status).toBe(201)
    const numbered = saveRegistryConfig(registered.state, token, 101, {
      ...registryConfig(registered.state, 101),
      fields: registryConfig(registered.state, 101).fields.map(item => item.id === 'custom-batch' ? { ...item, type: 'number' as const } : item),
    })
    expect(numbered.status).toBe(200)
    const broken = saveRegistryConfig(numbered.state, token, 101, {
      ...registryConfig(numbered.state, 101),
      fields: registryConfig(numbered.state, 101).fields.map(item => item.id === 'custom-batch' ? { ...item, type: 'date' as const } : item),
    })
    expect(broken.status).toBe(409)
    const sample = (readSample(numbered.state, token, 101, (registered.body as { sample: Sample }).sample.id).body as { sample: Sample }).sample
    expect(sample.customValues?.['custom-batch']).toBe('12')
  })

  it('does not delete a sample type that is already used', () => {
    const { state, token } = fixture('owner@example.test')
    const registered = registerSample(state, token, {
      organizationId: 101,
      sampleType: 'Керн',
      field: 'Цех',
      well: 'Труба',
      location: 'Склад',
      receivedAt: '2026-12-18',
    })
    expect(registered.status).toBe(201)
    const recordId = sampleTypeRecordId(101, 'sample-type-core')
    const entry = registered.state.directoryEntries.find(item => item.id === recordId)!
    expect(deleteDirectoryRecord(registered.state, token, 101, sampleTypeDirectoryId(101), recordId, entry.revision).status).toBe(409)
    const updated = updateSampleSchema(registered.state, token, {
      organizationId: 101,
      sampleId: (registered.body as { sample: Sample }).sample.id,
      values: { location: 'Склад 2' },
      requiredFields: [],
    })
    expect(updated.status).toBe(200)
  })

  it('deletes an unused sample type and does not restore a removed starter value', () => {
    const { state, token } = fixture('owner@example.test')
    const recordId = sampleTypeRecordId(101, 'sample-type-gas')
    const entry = state.directoryEntries.find(item => item.id === recordId)!
    const deleted = deleteDirectoryRecord(state, token, 101, sampleTypeDirectoryId(101), recordId, entry.revision)
    expect(deleted.status).toBe(200)
    expect(deleted.state.directoryEntries.some(item => item.id === recordId)).toBe(false)
    const again = ensureSampleTypeDirectories(deleted.state)
    expect(again.directoryEntries.some(item => item.id === recordId)).toBe(false)
    const registered = registerSample(again, token, {
      organizationId: 101,
      sampleType: 'Керн',
      field: 'Цех',
      well: 'Труба',
      location: 'Склад',
      receivedAt: '2026-12-18',
    })
    expect(registered.status).toBe(201)
    expect(registered.state.directoryEntries.some(item => item.id === recordId)).toBe(false)
    expect(registerSample(registered.state, token, {
      organizationId: 101,
      sampleType: 'Газ',
      field: 'Цех',
      well: 'Труба',
      location: 'Склад',
      receivedAt: '2026-12-18',
    }).status).toBe(400)
  })

  it('lets a sample type be deleted after the last live sample that used it is removed', () => {
    const { state, token } = fixture('owner@example.test')
    const registered = registerSample(state, token, {
      organizationId: 101,
      sampleType: 'Керн',
      field: 'Цех',
      well: 'Труба',
      location: 'Склад',
      receivedAt: '2026-12-18',
    })
    expect(registered.status).toBe(201)
    const sampleId = (registered.body as { sample: Sample }).sample.id
    const recordId = sampleTypeRecordId(101, 'sample-type-core')
    const entry = registered.state.directoryEntries.find(item => item.id === recordId)!
    expect(deleteDirectoryRecord(registered.state, token, 101, sampleTypeDirectoryId(101), recordId, entry.revision).status).toBe(409)
    const removed = deleteSampleRecord(registered.state, token, 101, sampleId)
    expect(removed.status).toBe(200)
    const current = removed.state.directoryEntries.find(item => item.id === recordId)!
    const deleted = deleteDirectoryRecord(removed.state, token, 101, sampleTypeDirectoryId(101), recordId, current.revision)
    expect(deleted.status).toBe(200)
    expect(deleted.state.directoryEntries.some(item => item.id === recordId)).toBe(false)
    expect(deleted.state.samples?.find(item => item.id === sampleId)?.deletedAt).toBeTruthy()
  })
})
