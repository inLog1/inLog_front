import { projectSampleRegistrySchema } from '../../../../entities/sample/model/section-schema'
import type { SampleRegistryConfig, SampleRegistryField } from '../model/registry-config'

/** The attribute catalog and sample card are the same schema, not two sets of fields. */
export function existingSampleFieldGroups(config: SampleRegistryConfig, forTable: boolean) {
  const schema = projectSampleRegistrySchema(config)
  return schema.groups.map(group => {
    const fields = schema.attributes.filter(field => field.groupId === group.id && !field.archived)
      .map(field => ({ id: field.id, label: field.label, available: forTable && !field.visible }))
    return { id: group.id, label: group.label, fields }
  })
}

/** Restore the existing column, preserving its ID, group, settings and stored values. */
export function addOrShowRegistryColumn(config: SampleRegistryConfig, field: SampleRegistryField): SampleRegistryConfig {
  if (config.fields.some(item => item.id === field.id)) {
    return { ...config, fields: config.fields.map(item => item.id === field.id && !item.archived ? { ...item, visible: true } : item) }
  }
  return {
    ...config,
    fields: [...config.fields, field],
    columnOrder: [...(config.columnOrder ?? config.fields.map(item => item.id)), field.id],
  }
}

/** An optional local display label never renames the underlying directory or attribute. */
export function directoryFieldDisplayName(sourceName: string, override?: string) {
  const label = (override ?? sourceName).trim()
  return { label, customLabel: label !== sourceName }
}
