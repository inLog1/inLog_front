import type { CatalogAttributeType } from '../../personnel/model/types'
import type { SampleRegistryFieldType } from './registry-config'

export function sampleFieldType(type: CatalogAttributeType): SampleRegistryFieldType {
  if (type === 'file' || type === 'photo') return 'document'
  if (type === 'textarea') return 'text'
  return type
}

const labels = new Map<string, Record<string, string>>()
export function setSampleDirectoryLabels(directoryId: string, values: Record<string, string>) {
  if (JSON.stringify(labels.get(directoryId)) === JSON.stringify(values)) return false
  labels.set(directoryId, values)
  return true
}
export function displaySampleDirectoryValue(directoryId: string | undefined, raw: string): string {
  if (!directoryId || !raw.startsWith('@directory:')) return raw
  return labels.get(directoryId)?.[raw.slice('@directory:'.length)] ?? (labels.has(directoryId) ? 'Значение удалено или недоступно' : 'Загрузка…')
}
