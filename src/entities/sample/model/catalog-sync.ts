import type { DirectoryDefinition } from '../../personnel/model/types'
import type { SampleRegistryConfig, SampleRegistryField } from './registry-config'
import { sampleFieldType } from './catalog-fields'

export function sampleCatalogLabel(field: SampleRegistryField): string {
  return `${field.label}${field.sourceState === 'archived' ? ' (архив)' : field.sourceState === 'missing' ? ' (источник недоступен)' : ''}`
}

/** Resolve by stable identities; values and column settings are never rewritten here. */
export function synchronizeSampleCatalog(config: SampleRegistryConfig, directories: DirectoryDefinition[]): SampleRegistryConfig {
  return { ...config, fields: config.fields.map(field => {
    const ownerId = field.attributeId ? field.attributeDirectoryId : field.directoryId
    if (!ownerId || field.system || field.constructorFieldId) return field
    const directory = directories.find(item => item.id === ownerId)
    const attribute = field.attributeId ? directory?.fields.find(item => item.id === field.attributeId) : undefined
    if (!directory || (field.attributeId && !attribute)) return { ...field, sourceState: 'missing' as const }
    const sourceName = attribute?.label ?? directory.title
    const oldName = field.sourceName ?? (field.attributeId ? field.sourceLabel?.split('→').at(-1)?.trim() : field.sourceLabel?.replace(/^Справочник:\s*/, ''))
    const customLabel = field.customLabel ?? Boolean(oldName && field.label !== oldName)
    return {
      ...field,
      label: customLabel ? field.label : sourceName,
      customLabel,
      sourceName,
      sourceState: directory.archived || attribute?.archived ? 'archived' as const : 'active' as const,
      sourceLabel: attribute ? `${directory.title} → ${attribute.label}` : `Справочник: ${directory.title}`,
      ...(attribute ? { type: sampleFieldType(attribute.type), required: attribute.required, constraints: attribute.constraints } : {}),
    }
  }) }
}
