import { describe, expect, it } from 'vitest'
import { loginWithPassword } from '../auth/flow'
import { createSeed } from '../db/seed'
import { PUBLIC_FIXTURE_PASSWORD } from '../db/constants'
import { createDirectoryDefinition, createDirectoryRecord, listDirectories, readDirectory, updateDirectoryDefinition, updateDirectoryRecord } from '../personnel/directories'
import { applyRegistryStructure, readRegistryConfig, registryConfig, saveRegistryConfig } from './registry-settings'
import { registerSample, readSample } from './service'
import { allCatalogRows, filterAllCatalogRows } from '../../../features/reference/model/attribute-catalog'
import { projectSampleRegistrySchema } from '../../../entities/sample/model/section-schema'
import type { SampleRegistryField, SampleRegistryConfig } from '../../../entities/sample/model/registry-config'
import type { DirectoryDefinition } from '../../../entities/personnel/model/types'
import type { DirectoryDetailResponse, DirectoryListResponse, DirectoryRecord } from '../../../entities/personnel/model/personnelApi'
import type { Sample } from '../../../entities/sample/model/types'

const baseField = { section: 'receipt', visible: true, filterable: true, sortable: true }
function fixture() {
  const login = loginWithPassword(createSeed(), 'owner@example.test', PUBLIC_FIXTURE_PASSWORD)
  const token = (login.body as { access_token: string }).access_token
  return { state: login.state, token }
}
const writes = (definition: DirectoryDefinition) => definition.fields.map(({ id, label, required, archived, type, constraints, bundleId }) => ({ id, label, required, archived, type, ...(constraints ? { constraints } : {}), ...(bundleId ? { bundleId } : {}) }))
const body = (definition: DirectoryDefinition, title = definition.title) => ({ organizationId: 101, expectedRevision: definition.revision, title, description: definition.description, archived: definition.archived, fields: writes(definition) })

describe('shared directory sources in registry settings', () => {
  it('shows saved shared fields in the aggregate and group catalogs, then reflects writes in either direction', () => {
    const { state, token } = fixture()
    const current = registryConfig(state, 101)
    const field: SampleRegistryField = { ...baseField, id: 'custom-catalog-sync', label: 'Проверка двусторонней связи', source: 'card', type: 'text', visible: false }
    const saved = saveRegistryConfig(state, token, 101, { ...current, fields: [...current.fields, field] })
    expect(saved.status).toBe(200)

    // The same two endpoints used by the actual aggregate catalog.
    const catalog = (next: typeof state) => {
      const read = readRegistryConfig(next, token, 101)
      const list = listDirectories(next, token, 101)
      expect(read.status).toBe(200)
      expect(list.status).toBe(200)
      return allCatalogRows((list.body as DirectoryListResponse).directories, read.body as SampleRegistryConfig, 'Реестр проб')
    }
    const rows = catalog(saved.state)
    expect(rows.filter(row => row.kind === 'sample' && row.attribute.id === field.id)).toHaveLength(1)
    expect(filterAllCatalogRows(rows, field.label)).toEqual([expect.objectContaining({
      kind: 'sample', attribute: expect.objectContaining({ id: field.id, label: field.label, groupId: 'receipt', visible: false }),
      sectionLabel: 'Реестр проб',
    })])
    expect(filterAllCatalogRows(rows, 'Реестр проб').some(row => row.kind === 'sample' && row.attribute.id === field.id)).toBe(true)
    expect(rows.some(row => row.kind === 'directory')).toBe(true)

    const fromCatalog = { ...baseField, id: 'custom-catalog-reverse', label: 'Добавлено из каталога', source: 'card', type: 'text' } as const
    const added = applyRegistryStructure(saved.state, token, 101, {
      expectedRevision: registryConfig(saved.state, 101).revision,
      operation: { type: 'add-field', field: fromCatalog },
    })
    expect(added.status).toBe(200)
    const registry = readRegistryConfig(added.state, token, 101).body as SampleRegistryConfig
    expect(registry.fields.find(item => item.id === fromCatalog.id)).toMatchObject({ label: fromCatalog.label, section: 'receipt' })
    const renamed = saveRegistryConfig(added.state, token, 101, { ...registry, fields: registry.fields.map(item => item.id === fromCatalog.id ? { ...item, label: 'Изменено в реестре' } : item) })
    expect(renamed.status).toBe(200)
    expect(filterAllCatalogRows(catalog(renamed.state), 'Изменено в реестре')).toEqual([expect.objectContaining({
      kind: 'sample', attribute: expect.objectContaining({ id: fromCatalog.id }),
    })])
    expect(renamed.state.directoryDefinitions).toBe(state.directoryDefinitions)
    expect(registryConfig(renamed.state, 102).fields.some(item => item.id === field.id || item.id === fromCatalog.id)).toBe(false)
  })

  it('creates a registry attribute in the same catalog and reads catalog edits back by the same ID', () => {
    const { state, token } = fixture()
    const config = registryConfig(state, 101)
    const field: SampleRegistryField = { ...baseField, id: 'custom-shared-attribute', label: 'Новый атрибут', source: 'card', type: 'text' }
    const saved = saveRegistryConfig(state, token, 101, { ...config, fields: [...config.fields, field] })
    expect(saved.status).toBe(200)
    const schema = projectSampleRegistrySchema(registryConfig(saved.state, 101))
    expect(schema.attributes.filter(item => item.id === field.id)).toHaveLength(1)
    expect(schema.attributes.find(item => item.id === field.id)).toMatchObject({ groupId: 'receipt', label: 'Новый атрибут' })
    const edited = applyRegistryStructure(saved.state, token, 101, { expectedRevision: schema.revision, operation: { type: 'update-field', fieldId: field.id, patch: { label: 'Переименованный атрибут' } } })
    expect(edited.status).toBe(200)
    expect(registryConfig(edited.state, 101).fields.find(item => item.id === field.id)?.label).toBe('Переименованный атрибут')
    expect(edited.state.directoryDefinitions).toBe(state.directoryDefinitions)
  })

  it('shares new directory attributes and values, while distinct registry fields keep their own names and IDs', () => {
    const { state, token } = fixture()
    const created = createDirectoryDefinition(state, token, { organizationId: 101, title: 'Упаковка', sections: ['samples'] })
    expect(created.status).toBe(201)
    const definition = created.body as DirectoryDefinition
    const bundleId = 'ab-11111111-1111-4111-8111-111111111111'
    const added = updateDirectoryDefinition(created.state, token, definition.id, {
      ...body(definition),
      fields: [...writes(definition), { id: 'new:packing', label: 'Материал', type: 'text', required: false, archived: false, bundleId }],
    })
    expect(added.status).toBe(200)
    const updated = added.body as DirectoryDefinition
    const attribute = updated.fields.find(field => field.bundleId === bundleId)!
    expect(attribute.id.startsWith('df-')).toBe(true)
    const listed = listDirectories(added.state, token, 101)
    expect(listed.status).toBe(200)
    const rows = allCatalogRows((listed.body as DirectoryListResponse).directories, registryConfig(added.state, 101), 'Реестр проб')
    expect(filterAllCatalogRows(rows, attribute.label)).toContainEqual(expect.objectContaining({
      kind: 'directory', directoryId: definition.id, field: expect.objectContaining({ id: attribute.id, label: attribute.label }),
    }))
    const a = createDirectoryRecord(added.state, token, definition.id, { organizationId: 101, values: { [definition.fields[0].id]: 'Пакет', [attribute.id]: 'Пластик' } })
    expect(a.status).toBe(201)
    const b = createDirectoryRecord(a.state, token, definition.id, { organizationId: 101, values: { [definition.fields[0].id]: 'Коробка' } })
    expect(b.status).toBe(201)
    const records = (readDirectory(b.state, token, 101, definition.id).body as DirectoryDetailResponse).records
    expect(records.map(row => row.id)).toEqual(expect.arrayContaining([(a.body as DirectoryRecord).id, (b.body as DirectoryRecord).id]))
    expect(registryConfig(b.state, 101).revision).toBe(registryConfig(state, 101).revision)
    const config = registryConfig(b.state, 101)
    const first: SampleRegistryField = { ...baseField, id: 'custom-primary-packing', source: 'directory', directoryId: definition.id, type: 'select', label: 'Первичная упаковка', sourceName: definition.title, customLabel: true }
    const second: SampleRegistryField = { ...first, id: 'custom-secondary-packing', label: 'Вторичная упаковка' }
    const inherited: SampleRegistryField = { ...baseField, id: 'custom-material', source: 'attribute', type: 'text', label: attribute.label, attributeDirectoryId: definition.id, attributeId: attribute.id, sourceName: attribute.label, customLabel: false }
    const saved = saveRegistryConfig(b.state, token, 101, { ...config, fields: [...config.fields, first, second, inherited] })
    expect(saved.status).toBe(200)
    expect(saved.state.directoryEntries).toBe(b.state.directoryEntries)
    expect(saved.state.directoryDefinitions).toBe(b.state.directoryDefinitions)
    const registered = registerSample(saved.state, token, { organizationId: 101, sampleType: 'Керн', field: 'Цех', well: 'Труба', location: 'Склад', receivedAt: '2026-12-18', customValues: { [first.id]: '@directory:' + (a.body as DirectoryRecord).id, [second.id]: '@directory:' + (b.body as DirectoryRecord).id } })
    expect(registered.status).toBe(201)
    const sample = (registered.body as { sample: Sample }).sample
    const renamed = updateDirectoryDefinition(registered.state, token, definition.id, { ...body(updated, 'Тара'), fields: writes(updated).map(field => field.id === attribute.id ? { ...field, label: 'Материал тары' } : field) })
    expect(renamed.status).toBe(200)
    const reopened = readRegistryConfig(renamed.state, token, 101).body as SampleRegistryConfig
    expect(reopened.fields.find(field => field.id === first.id)).toMatchObject({ label: first.label, directoryId: definition.id, sourceName: 'Тара' })
    expect(reopened.fields.find(field => field.id === second.id)).toMatchObject({ label: second.label, directoryId: definition.id })
    expect(reopened.fields.find(field => field.id === inherited.id)).toMatchObject({ label: 'Материал тары', attributeId: attribute.id })
    const changedRecord = updateDirectoryRecord(renamed.state, token, definition.id, (a.body as DirectoryRecord).id, { organizationId: 101, expectedRevision: (a.body as DirectoryRecord).revision, values: { [definition.fields[0].id]: 'Новый пакет', [attribute.id]: 'Пластик' } })
    expect(changedRecord.status).toBe(200)
    const reread = (readSample(changedRecord.state, token, 101, sample.id).body as { sample: Sample }).sample
    expect(reread.customValues).toMatchObject({ [first.id]: '@directory:' + (a.body as DirectoryRecord).id, [second.id]: '@directory:' + (b.body as DirectoryRecord).id })
    expect((readDirectory(changedRecord.state, token, 101, definition.id).body as DirectoryDetailResponse).records.find(row => row.id === (a.body as DirectoryRecord).id)?.label).toContain('Новый пакет')
    expect(readDirectory(changedRecord.state, token, 102, definition.id).status).not.toBe(200)
  })

  it('changes a user field between text and select without losing compatible stored values', () => {
    const { state, token } = fixture()
    const created = createDirectoryDefinition(state, token, { organizationId: 101, title: 'Маркировка', sections: ['samples'] })
    expect(created.status).toBe(201)
    const definition = created.body as DirectoryDefinition
    const record = createDirectoryRecord(created.state, token, definition.id, { organizationId: 101, values: { [definition.fields[0].id]: 'Партия-1' } })
    expect(record.status).toBe(201)
    const field: SampleRegistryField = { ...baseField, id: 'custom-mark', label: 'Маркировка', source: 'card', type: 'text' }
    const saved = saveRegistryConfig(record.state, token, 101, { ...registryConfig(record.state, 101), fields: [...registryConfig(record.state, 101).fields, field] })
    expect(saved.status).toBe(200)
    const registered = registerSample(saved.state, token, { organizationId: 101, sampleType: 'Керн', field: 'Цех', well: 'Труба', location: 'Склад', receivedAt: '2026-12-18', customValues: { 'custom-mark': 'Партия-1' } })
    expect(registered.status).toBe(201)
    const asSelect = saveRegistryConfig(registered.state, token, 101, {
      ...registryConfig(registered.state, 101),
      fields: registryConfig(registered.state, 101).fields.map(item => item.id === 'custom-mark' ? { ...item, type: 'select' as const, source: 'directory' as const, directoryId: definition.id, sourceName: definition.title, sourceLabel: definition.title } : item),
    })
    expect(asSelect.status).toBe(200)
    const selected = (readSample(asSelect.state, token, 101, (registered.body as { sample: Sample }).sample.id).body as { sample: Sample }).sample
    expect(selected.customValues?.['custom-mark']).toBe('@directory:' + (record.body as DirectoryRecord).id)
    const asText = saveRegistryConfig(asSelect.state, token, 101, {
      ...registryConfig(asSelect.state, 101),
      fields: registryConfig(asSelect.state, 101).fields.map(item => item.id === 'custom-mark' ? { ...item, type: 'text' as const, source: 'card' as const, directoryId: undefined } : item),
    })
    expect(asText.status).toBe(200)
    expect(registryConfig(asText.state, 101).fields.find(item => item.id === 'custom-mark')).toMatchObject({ type: 'text', source: 'card' })
    const restored = (readSample(asText.state, token, 101, selected.id).body as { sample: Sample }).sample
    expect(restored.customValues?.['custom-mark']).toBe('Партия-1')
    const broken = saveRegistryConfig(asText.state, token, 101, {
      ...registryConfig(asText.state, 101),
      fields: registryConfig(asText.state, 101).fields.map(item => item.id === 'custom-mark' ? { ...item, type: 'select' as const, source: 'directory' as const, directoryId: definition.id } : item),
    })
    expect(broken.status).toBe(200)
    const unmatched = registerSample(broken.state, token, { organizationId: 101, sampleType: 'Керн', field: 'Цех', well: 'Труба-2', location: 'Склад', receivedAt: '2026-12-18', customValues: { 'custom-mark': '@directory:' + (record.body as DirectoryRecord).id } })
    expect(unmatched.status).toBe(201)
    const incompatible = saveRegistryConfig(unmatched.state, token, 101, {
      ...registryConfig(unmatched.state, 101),
      fields: registryConfig(unmatched.state, 101).fields.map(item => item.id === 'custom-mark' ? { ...item, type: 'number' as const, source: 'card' as const, directoryId: undefined } : item),
    })
    expect(incompatible.status).toBe(409)
  })

  it('changes a starter card field type and rewrites compatible stored column values', () => {
    const { state, token } = fixture()
    const created = createDirectoryDefinition(state, token, { organizationId: 101, title: 'Поставщики', sections: ['samples'] })
    expect(created.status).toBe(201)
    const definition = created.body as DirectoryDefinition
    const record = createDirectoryRecord(created.state, token, definition.id, { organizationId: 101, values: { [definition.fields[0].id]: 'Цех №4' } })
    expect(record.status).toBe(201)
    const registered = registerSample(record.state, token, { organizationId: 101, sampleType: 'Керн', field: 'Цех', well: 'Труба', location: 'Склад', receivedAt: '2026-12-18', supplier: 'Цех №4' })
    expect(registered.status).toBe(201)
    const asSelect = saveRegistryConfig(registered.state, token, 101, {
      ...registryConfig(registered.state, 101),
      fields: registryConfig(registered.state, 101).fields.map(item => item.id === 'supplier' ? { ...item, type: 'select' as const, source: 'directory' as const, directoryId: definition.id, sourceName: definition.title, sourceLabel: definition.title } : item),
    })
    expect(asSelect.status).toBe(200)
    const selected = (readSample(asSelect.state, token, 101, (registered.body as { sample: Sample }).sample.id).body as { sample: Sample }).sample
    expect(selected.supplier).toBe('@directory:' + (record.body as DirectoryRecord).id)
    const asText = saveRegistryConfig(asSelect.state, token, 101, {
      ...registryConfig(asSelect.state, 101),
      fields: registryConfig(asSelect.state, 101).fields.map(item => item.id === 'supplier' ? { ...item, type: 'text' as const, source: 'card' as const, directoryId: undefined } : item),
    })
    expect(asText.status).toBe(200)
    expect((readSample(asText.state, token, 101, selected.id).body as { sample: Sample }).sample.supplier).toBe('Цех №4')
    const locked = saveRegistryConfig(asText.state, token, 101, {
      ...registryConfig(asText.state, 101),
      fields: registryConfig(asText.state, 101).fields.map(item => item.id === 'code' ? { ...item, type: 'text' as const } : item),
    })
    expect(locked.status).toBe(409)
  })
})
