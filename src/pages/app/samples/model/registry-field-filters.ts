import { sampleInspectionStoredValue, sampleStageStoredValue, type Sample } from '../../../../entities/sample'
import { type SampleRegistryField } from './registry-config'
import { registryCellValue } from './registry-export'

export type RegistryFieldFilter = string | { from: string; to: string } | { selected: string }
export type RegistryFieldFilters = Record<string, RegistryFieldFilter>

export function isRegistryFieldFilter(value: unknown): value is RegistryFieldFilter {
  if (typeof value === 'string') return true
  if (!value || typeof value !== 'object') return false
  return ('from' in value && 'to' in value && typeof value.from === 'string' && typeof value.to === 'string')
    || ('selected' in value && typeof value.selected === 'string')
}

export function fieldFilterActive(value: RegistryFieldFilter | undefined): boolean {
  if (!value) return false
  if (typeof value === 'string') return Boolean(value.trim())
  return 'selected' in value ? value.selected !== '' : Boolean(value.from || value.to)
}

export function registryFilterKind(field: SampleRegistryField): 'date' | 'number' | 'choice' | 'text' {
  const type = field.filterType ?? field.type
  if (field.directoryId || field.filterDirectoryId || type === 'select' || type === 'checkbox' || field.id === 'photo') return 'choice'
  if (type === 'date' || type === 'number') return type
  return 'text'
}

export function registryFilterValue(sample: Sample, field: SampleRegistryField): string {
  if (field.id === 'photo') return registryCellValue(sample, field) ? 'true' : 'false'
  if (field.constructorFieldId && field.filterDirectoryId) return (sample.customValues ?? {})[`constructor-value-${field.constructorFieldId}`] ?? ''
  if (field.directoryId) {
    if (field.id.startsWith('custom-')) return (sample.customValues ?? {})[field.id] ?? ''
    if (field.id === 'stage') return sampleStageStoredValue(sample) ?? ''
    if (field.id === 'inspection') return sampleInspectionStoredValue(sample)
    return String(sample[field.id as keyof Sample] ?? '')
  }
  return registryCellValue(sample, field)
}

export function matchesRegistryFieldFilter(sample: Sample, field: SampleRegistryField, filter: RegistryFieldFilter | undefined): boolean {
  if (!fieldFilterActive(filter)) return true
  if (typeof filter === 'string') return registryCellValue(sample, field).toLocaleLowerCase('ru').includes(filter.trim().toLocaleLowerCase('ru'))
  if (!filter) return true
  const raw = registryFilterValue(sample, field).trim()
  if ('selected' in filter) return filter.selected === '__empty__' ? raw === '' : raw === filter.selected
  if (!raw) return false
  if (registryFilterKind(field) === 'number') {
    const value = Number(raw.replace(',', '.'))
    if (!Number.isFinite(value)) return false
    return (!filter.from || value >= Number(filter.from.replace(',', '.'))) && (!filter.to || value <= Number(filter.to.replace(',', '.')))
  }
  const day = raw.slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && (!filter.from || day >= filter.from) && (!filter.to || day <= filter.to)
}
