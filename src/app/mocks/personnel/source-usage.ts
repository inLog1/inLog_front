import type { DirectoryDefinition } from '../../../entities/personnel/model/types'
import type { MockState } from '../db/types'

/** References include hidden and archived fields because their configuration may be restored. */
export function sourceHasKnownReferences(state: MockState, definition: DirectoryDefinition, attributeId?: string): boolean {
  const organizationId = definition.organizationId
  const attributeIds = new Set(attributeId ? [attributeId] : definition.fields.map((field) => field.id))
  const personnel = (state.personnelConfigs ?? []).filter((config) => config.organizationId === organizationId)
  if (personnel.some((config) => config.fields.some((field) => {
    if (!attributeId && field.directoryKey === definition.key) return true
    return (field.origin?.type === 'attribute' || field.origin?.type === 'attribute-copy') && attributeIds.has(field.origin.attributeId)
  }))) return true

  const registry = state.sampleRegistrySettings?.[organizationId]
  if (registry?.fields.some((field) => {
    if (attributeId) return field.attributeId === attributeId && (!(field.attributeDirectoryId ?? field.directoryId) || (field.attributeDirectoryId ?? field.directoryId) === definition.id)
    return field.attributeDirectoryId === definition.id || field.directoryId === definition.id || field.filterDirectoryId === definition.id
  })) return true

  return !attributeId && (state.constructorFields ?? []).some((field) => field.organizationId === organizationId && field.directoryId === definition.id)
}
