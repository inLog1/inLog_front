import { afterEach, describe, expect, it, vi } from 'vitest'
import { makeSample } from '../../../../entities/sample/model/fixture'
import { defaultSampleRegistryConfig, type SampleRegistryField } from './registry-config'
import { fieldFilterActive, matchesRegistryFieldFilter, registryFilterKind } from './registry-field-filters'
import { constructorFilterBinding } from './constructor-filter-fields'
import { resetSampleDirectoryCache, setSampleDirectoryLabels } from './catalog-fields'

const fields = defaultSampleRegistryConfig().fields
const field = (id: string) => fields.find(field => field.id === id)!
const custom: SampleRegistryField = { ...field('code'), id: 'custom-number', system: false }
afterEach(() => {
  vi.unstubAllGlobals()
  resetSampleDirectoryCache()
})

describe('typed registry filters', () => {
  it('filters system numeric ID by inclusive, open and zero ranges', () => {
    const sample = makeSample({ code: 'PRB-2026-000012' })
    expect(matchesRegistryFieldFilter(sample, field('code'), { from: '12', to: '12' })).toBe(true)
    expect(matchesRegistryFieldFilter(sample, field('code'), { from: '13', to: '' })).toBe(false)
    expect(matchesRegistryFieldFilter(sample, field('code'), { from: '0', to: '' })).toBe(true)
    expect(matchesRegistryFieldFilter(sample, field('code'), { from: '', to: '11' })).toBe(false)
  })

  it('filters dates inclusively and excludes missing dates', () => {
    const sample = makeSample({ receivedAt: '2026-12-10' })
    expect(matchesRegistryFieldFilter(sample, field('receivedAt'), { from: '2026-12-10', to: '2026-12-10' })).toBe(true)
    expect(matchesRegistryFieldFilter(sample, field('receivedAt'), { from: '', to: '2026-12-09' })).toBe(false)
    expect(matchesRegistryFieldFilter(makeSample({ receivedAt: '' }), field('receivedAt'), { from: '2026-01-01', to: '' })).toBe(false)
  })

  it('filters custom decimals and missing values without treating blanks as zero', () => {
    expect(matchesRegistryFieldFilter(makeSample({customValues: {'custom-number':'0,25'}}), custom, { from: '0.2', to: '0.3' })).toBe(true)
    vi.stubGlobal('localStorage', { getItem: () => '{}' })
    expect(matchesRegistryFieldFilter(makeSample(), custom, { from: '0', to: '1' })).toBe(false)
    expect(matchesRegistryFieldFilter(makeSample(), custom, { selected: '__empty__' })).toBe(true)
  })

  it('matches directory identities after renaming and keeps old text filters working', () => {
    const directoryField = { ...custom, type: 'select' as const, directoryId: 'test-dir' }
    const sample = makeSample({customValues: {'custom-number':'@directory:entry-1'}})
    setSampleDirectoryLabels('test-dir', { 'entry-1': 'Новое название' })
    expect(matchesRegistryFieldFilter(sample, directoryField, { selected: '@directory:entry-1' })).toBe(true)
    expect(matchesRegistryFieldFilter(sample, directoryField, { selected: '@directory:entry-2' })).toBe(false)
    expect(matchesRegistryFieldFilter(sample, directoryField, 'новое')).toBe(true)
  })

  it('supports text in system fields and inactive empty filters', () => {
    expect(matchesRegistryFieldFilter(makeSample({ supplier: 'Цех №4' }), field('supplier'), 'ЦЕХ')).toBe(true)
    expect(matchesRegistryFieldFilter(makeSample({ supplier: 'Цех №4' }), field('supplier'), 'Цех №5')).toBe(false)
    expect(fieldFilterActive({ from: '', to: '' })).toBe(false)
    expect(fieldFilterActive({ selected: '' })).toBe(false)
    expect(fieldFilterActive({ from: '0', to: '' })).toBe(true)
  })

  it('uses source metadata for constructor dates, numbers, relations and directories', () => {
    const source = { id: 10, group: 1, name_en: 'test', name_ru: 'Тест', structure_element: 0, type: 'decimal' as const }
    expect(registryFilterKind({ ...custom, type: 'constructor', ...constructorFilterBinding(source) })).toBe('number')
    expect(constructorFilterBinding({ ...source, type: 'date' }).filterType).toBe('date')
    expect(constructorFilterBinding({ ...source, relation_target_id: 2 }).filterType).toBe('select')
    expect(constructorFilterBinding({ ...source, directory_id: 'steel' }).filterDirectoryId).toBe('steel')
    expect(matchesRegistryFieldFilter(makeSample({customValues: {'custom-number':'Первичная','constructor-value-10':'@directory:first'}}), { ...custom, constructorFieldId: 10, ...constructorFilterBinding({ ...source, directory_id: 'steel' }) }, { selected: '@directory:first' })).toBe(true)
  })
})
