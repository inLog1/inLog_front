import type { CatalogAttributeType } from '../../personnel/model/types'
import type { SampleRegistryFieldType } from './registry-config'

export function sampleFieldType(type: CatalogAttributeType): SampleRegistryFieldType {
  if (type === 'file' || type === 'photo') return 'document'
  if (type === 'textarea') return 'text'
  return type
}

const labels = new Map<string, Record<string, string>>()
const roles = new Map<string, Record<string, string>>()
export function setSampleDirectoryLabels(directoryId: string, values: Record<string, string>) {
  if (JSON.stringify(labels.get(directoryId)) === JSON.stringify(values)) return false
  labels.set(directoryId, values)
  return true
}
export function setSampleDirectoryRoles(directoryId: string, values: Record<string, string>) {
  if (JSON.stringify(roles.get(directoryId)) === JSON.stringify(values)) return false
  roles.set(directoryId, values)
  return true
}
export function displaySampleDirectoryValue(directoryId: string | undefined, raw: string): string {
  if (!directoryId || !raw.startsWith('@directory:')) return raw
  return labels.get(directoryId)?.[raw.slice('@directory:'.length)] ?? (labels.has(directoryId) ? 'Значение удалено или недоступно' : 'Загрузка…')
}
export function sampleDirectoryRole(directoryId: string | undefined, raw: string): string | undefined {
  if (!raw) return undefined
  if (!raw.startsWith('@directory:')) return raw
  if (!directoryId) return undefined
  return roles.get(directoryId)?.[raw.slice('@directory:'.length)]
}
export function cachedSampleDirectoryRole(raw?: string): string | undefined {
  if (!raw?.startsWith('@directory:')) return undefined
  const recordId = raw.slice('@directory:'.length)
  for (const map of roles.values()) {
    if (map[recordId]) return map[recordId]
  }
  return undefined
}

export function displaySampleTypeValue(directoryId: string | undefined, raw: string): string {
  return displaySampleDirectoryValue(directoryId, raw)
}
