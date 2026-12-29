import type { CatalogAttributeType } from '../../personnel/model/types'
import type { SampleRegistryFieldType } from './registry-config'

export function sampleFieldType(type: CatalogAttributeType): SampleRegistryFieldType {
  if (type === 'file' || type === 'photo') return 'document'
  if (type === 'textarea') return 'text'
  return type
}

export const SAMPLE_DIRECTORY_LOADING = 'Загрузка…'
export const SAMPLE_DIRECTORY_MISSING = 'Значение удалено или недоступно'
export const SAMPLE_DIRECTORY_UNAVAILABLE = 'Справочник недоступен'

type SampleDirectoryStatus = 'loading' | 'ready' | 'error'

type SampleDirectoryCacheEntry = {
  organizationId: number | null
  sessionKey: string
  status: SampleDirectoryStatus
  labels: Record<string, string>
  roles: Record<string, string>
}

const cache = new Map<string, SampleDirectoryCacheEntry>()
let activeSessionKey = ''
let activeOrganizationId: number | null = null
let cacheEpoch = 0

function organizationFromDirectoryId(directoryId: string): number | null {
  const match = /^dir:(\d+):/.exec(directoryId)
  return match ? Number(match[1]) : null
}

function scopedEntry(directoryId: string): SampleDirectoryCacheEntry | undefined {
  const entry = cache.get(directoryId)
  if (!entry) return undefined
  if (activeSessionKey && entry.sessionKey && entry.sessionKey !== activeSessionKey) return undefined
  if (activeOrganizationId != null && entry.organizationId != null && entry.organizationId !== activeOrganizationId) return undefined
  return entry
}

function writeAllowed(directoryId: string, organizationId?: number | null): boolean {
  if (!activeSessionKey && activeOrganizationId == null) return true
  const directoryOrg = organizationId ?? organizationFromDirectoryId(directoryId)
  if (activeOrganizationId != null && directoryOrg != null && directoryOrg !== activeOrganizationId) return false
  return true
}

export function sampleDirectoryCacheEpoch(): number {
  return cacheEpoch
}

export function bindSampleDirectoryCache(organizationId: number, sessionKey: string): boolean {
  const sessionChanged = Boolean(activeSessionKey) && activeSessionKey !== sessionKey
  if (sessionChanged) {
    cache.clear()
    cacheEpoch += 1
  }
  activeSessionKey = sessionKey
  activeOrganizationId = organizationId
  return sessionChanged
}

export function resetSampleDirectoryCache(): void {
  cache.clear()
  activeSessionKey = ''
  activeOrganizationId = null
  cacheEpoch += 1
}

export function sampleDirectoryWriteCurrent(organizationId: number, sessionKey: string, epoch: number): boolean {
  return epoch === cacheEpoch && sessionKey === activeSessionKey && organizationId === activeOrganizationId
}

export function markSampleDirectoryLoading(directoryId: string, organizationId: number): boolean {
  if (!writeAllowed(directoryId, organizationId)) return false
  const existing = cache.get(directoryId)
  if (existing?.status === 'ready' && existing.sessionKey === activeSessionKey) return false
  cache.set(directoryId, {
    organizationId,
    sessionKey: activeSessionKey,
    status: 'loading',
    labels: existing?.sessionKey === activeSessionKey ? existing.labels : {},
    roles: existing?.sessionKey === activeSessionKey ? existing.roles : {},
  })
  return existing?.status !== 'loading'
}

export function setSampleDirectoryLabels(directoryId: string, values: Record<string, string>) {
  if (!writeAllowed(directoryId)) return false
  const existing = cache.get(directoryId)
  if (existing?.status === 'ready' && JSON.stringify(existing.labels) === JSON.stringify(values)) return false
  cache.set(directoryId, {
    organizationId: existing?.organizationId ?? organizationFromDirectoryId(directoryId) ?? activeOrganizationId,
    sessionKey: existing?.sessionKey || activeSessionKey,
    status: 'ready',
    labels: values,
    roles: existing?.roles ?? {},
  })
  return true
}

export function setSampleDirectoryRoles(directoryId: string, values: Record<string, string>) {
  if (!writeAllowed(directoryId)) return false
  const existing = cache.get(directoryId)
  if (existing && JSON.stringify(existing.roles) === JSON.stringify(values)) return false
  cache.set(directoryId, {
    organizationId: existing?.organizationId ?? organizationFromDirectoryId(directoryId) ?? activeOrganizationId,
    sessionKey: existing?.sessionKey || activeSessionKey,
    status: existing?.status ?? 'loading',
    labels: existing?.labels ?? {},
    roles: values,
  })
  return true
}

export function markSampleDirectoryUnavailable(directoryId: string, organizationId: number, keepReady = false): boolean {
  if (!writeAllowed(directoryId, organizationId)) return false
  const existing = cache.get(directoryId)
  if (keepReady && existing?.status === 'ready' && existing.sessionKey === activeSessionKey) return false
  if (existing?.status === 'error' && existing.sessionKey === activeSessionKey) return false
  cache.set(directoryId, {
    organizationId,
    sessionKey: activeSessionKey,
    status: 'error',
    labels: keepReady && existing?.sessionKey === activeSessionKey ? existing.labels : {},
    roles: keepReady && existing?.sessionKey === activeSessionKey ? existing.roles : {},
  })
  return true
}

export function sampleDirectoryRecordLabels(
  records: Array<{ id: string; label: string; archived?: boolean }>,
  directoryArchived = false,
): Record<string, string> {
  return Object.fromEntries(records.map((row) => [row.id, `${row.label}${row.archived || directoryArchived ? ' (архив)' : ''}`]))
}

export function displaySampleDirectoryValue(directoryId: string | undefined, raw: string): string {
  if (!directoryId || !raw.startsWith('@directory:')) return raw
  const entry = scopedEntry(directoryId)
  if (!entry || entry.status === 'loading') return SAMPLE_DIRECTORY_LOADING
  const label = entry.labels[raw.slice('@directory:'.length)]
  if (label) return label
  if (entry.status === 'error') return SAMPLE_DIRECTORY_UNAVAILABLE
  return SAMPLE_DIRECTORY_MISSING
}

export function sampleDirectoryRole(directoryId: string | undefined, raw: string): string | undefined {
  if (!raw) return undefined
  if (!raw.startsWith('@directory:')) return raw
  if (!directoryId) return undefined
  return scopedEntry(directoryId)?.roles[raw.slice('@directory:'.length)]
}

export function cachedSampleDirectoryRole(raw?: string): string | undefined {
  if (!raw?.startsWith('@directory:')) return undefined
  const recordId = raw.slice('@directory:'.length)
  for (const [directoryId, entry] of cache) {
    if (!scopedEntry(directoryId)) continue
    if (entry.roles[recordId]) return entry.roles[recordId]
  }
  return undefined
}

export function displaySampleTypeValue(directoryId: string | undefined, raw: string): string {
  return displaySampleDirectoryValue(directoryId, raw)
}
