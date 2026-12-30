import { afterEach, describe, expect, it } from 'vitest'
import type { DirectoryDefinition } from '../../../../entities/personnel/model/types'
import { defaultSampleRegistryConfig, type SampleRegistryField } from './registry-config'
import { sampleCatalogLabel, synchronizeSampleCatalog } from './catalog-sync'
import { displaySampleDirectoryValue, resetSampleDirectoryCache, setSampleDirectoryLabels } from './catalog-fields'

const field: SampleRegistryField = { id: 'custom-existing', label: 'Номер плавки', source: 'attribute', type: 'text', section: 'origin', attributeId: 'attribute-1', attributeDirectoryId: 'directory-1', sourceLabel: 'Реестр проб → Номер плавки', visible: false, filterable: true, sortable: false }
function directory(): DirectoryDefinition {
  return { id: 'directory-1', organizationId: 102, key: 'samples', title: 'Реестр проб', description: '', revision: 2, archived: false, source: { type: 'manual' }, sections: ['samples'], fields: [{ id: 'attribute-1', key: 'custom', label: 'Номер партии', type: 'number', required: true, archived: false, constraints: { min: 1, max: 500 } }] }
}
const config = () => ({ ...defaultSampleRegistryConfig(), fields: [field] })
afterEach(() => resetSampleDirectoryCache())

describe('live sample catalog bindings', () => {
  it('updates legacy bindings without setup and preserves column configuration and identity', () => {
    const updated = synchronizeSampleCatalog(config(), [directory()]).fields[0]
    expect(updated).toMatchObject({ id: field.id, label: 'Номер партии', type: 'number', required: true, constraints: { min: 1, max: 500 }, visible: false, filterable: true, sortable: false, sourceState: 'active' })
  })
  it('keeps custom labels through multiple attribute renames', () => {
    const input = { ...config(), fields: [{ ...field, label: 'Код заказа' }] }
    const first = synchronizeSampleCatalog(input, [directory()])
    const source = directory(); source.fields[0].label = 'Следующее название'
    expect(synchronizeSampleCatalog(first, [source]).fields[0]).toMatchObject({ label: 'Код заказа', customLabel: true, sourceLabel: 'Реестр проб → Следующее название' })
  })
  it('marks archived and missing attributes and restores the binding by stable id', () => {
    const source = directory(); source.fields[0].archived = true
    const archived = synchronizeSampleCatalog(config(), [source])
    expect(sampleCatalogLabel(archived.fields[0])).toContain('архив')
    const missing = synchronizeSampleCatalog(archived, [])
    expect(missing.fields[0]).toMatchObject({ id: field.id, attributeId: 'attribute-1', sourceState: 'missing' })
    expect(synchronizeSampleCatalog(missing, [directory()]).fields[0].sourceState).toBe('active')
  })
  it('does not attach a same-named replacement when the original attribute was deleted', () => {
    const source = directory(); source.fields[0].id = 'replacement'
    expect(synchronizeSampleCatalog(config(), [source]).fields[0].sourceState).toBe('missing')
  })
  it('updates directory titles while preserving field aliases', () => {
    const source = directory(); source.title = 'Новые виды проб'
    const input = { ...config(), fields: [{ ...field, attributeId: undefined, attributeDirectoryId: undefined, directoryId: source.id, source: 'directory' as const, label: 'Категория пробы', sourceLabel: 'Справочник: Вид пробы' }] }
    expect(synchronizeSampleCatalog(input, [source]).fields[0]).toMatchObject({ label: 'Категория пробы', sourceLabel: 'Справочник: Новые виды проб' })
  })
  it('reflects renamed and deleted directory values without changing the stored reference', () => {
    const raw = '@directory:entry-1'
    setSampleDirectoryLabels('values-test', { 'entry-1': 'Первичная' })
    expect(displaySampleDirectoryValue('values-test', raw)).toBe('Первичная')
    setSampleDirectoryLabels('values-test', { 'entry-1': 'Первичная обновлённая' })
    expect(displaySampleDirectoryValue('values-test', raw)).toBe('Первичная обновлённая')
    setSampleDirectoryLabels('values-test', {})
    expect(displaySampleDirectoryValue('values-test', raw)).toContain('недоступно')
    expect(raw).toBe('@directory:entry-1')
  })
})
