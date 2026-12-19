import { SAMPLE_ROOT_PAGE_SIZES, type SampleRootPageSize } from '../../../../entities/sample'
import { emptyRegistryFilters, isSampleRootPageSize, type RegistryFilters } from './registry-view'
import type { RegistrySort } from './registry-export'
import { isRegistryFieldFilter, type RegistryFieldFilters } from './registry-field-filters'

export type RegistryPreferences = {
  filters: RegistryFilters
  customFilters: RegistryFieldFilters
  sort: RegistrySort | null
  page: number
  pageSize: SampleRootPageSize
}

const keyFor = (organizationId: number, userId: number) => `inlog:sample-registry-preferences:v2:${userId}:${organizationId}`
const defaults = (): RegistryPreferences => ({ filters: emptyRegistryFilters(), customFilters: {}, sort: null, page: 1, pageSize: SAMPLE_ROOT_PAGE_SIZES[0] })
const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value)

export function readRegistryPreferences(organizationId: number, userId = 0): RegistryPreferences {
  const result = defaults()
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(keyFor(organizationId, userId)) ?? 'null')
    if (!isRecord(saved)) return result
    if (typeof saved.page === 'number' && Number.isSafeInteger(saved.page) && saved.page >= 1) result.page = saved.page
    if (typeof saved.pageSize === 'number' && isSampleRootPageSize(saved.pageSize)) result.pageSize = saved.pageSize
    if (isRecord(saved.filters)) {
      for (const key of Object.keys(result.filters) as (keyof RegistryFilters)[]) {
        const value = saved.filters[key]
        if (typeof value === 'string' && (key === 'search' || value.length > 0)) result.filters[key] = value
      }
    }
    if (isRecord(saved.customFilters)) {
      result.customFilters = Object.fromEntries(Object.entries(saved.customFilters).filter((entry): entry is [string, RegistryFieldFilters[string]] => isRegistryFieldFilter(entry[1])))
    }
    if (isRecord(saved.sort) && typeof saved.sort.fieldId === 'string' && saved.sort.fieldId && (saved.sort.direction === 'asc' || saved.sort.direction === 'desc')) {
      result.sort = { fieldId: saved.sort.fieldId, direction: saved.sort.direction }
    }
  } catch {
    // The registry must still work when saved preferences or browser storage are unavailable.
  }
  return result
}

export function writeRegistryPreferences(organizationId: number, preferences: RegistryPreferences, userId = 0): void {
  try {
    localStorage.setItem(keyFor(organizationId, userId), JSON.stringify(preferences))
  } catch {
    // Storage restrictions must not interrupt filtering or navigation.
  }
}
