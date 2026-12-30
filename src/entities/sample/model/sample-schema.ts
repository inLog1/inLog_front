import { sampleInspectionStoredValue, sampleStageStoredValue } from './catalog'
import { INHERITED_SAMPLE_FIELDS, sampleStageBusinessValue, sampleTypeOf } from './origin'
import { cachedSampleDirectoryRole } from './catalog-fields'
import { starterSampleInspectionRole } from './catalog'
import type { Sample } from './types'
import { customSampleSections, registrationSteps, sampleNumericId, type SampleRegistryConfig, type SampleRegistryField } from './registry-config'
import { isActiveSampleField } from './section-schema'

export type SampleSchemaValues = Record<string, string>
export const AUTO_FIELDS = ['code', 'photo']
export const ORIGIN_FIELDS = ['sampleType', 'field', 'well', 'formation', 'interval', 'collectedAt', 'material']

export function sampleSchemaGroups(config: SampleRegistryConfig, includeArchived = false) {
  return registrationSteps(config).map(step => ({ id: step.id.slice('sample-'.length), stepId: step.id, label: step.label, fields: config.fields.filter(field => (includeArchived || isActiveSampleField(field)) && field.section === step.id.slice('sample-'.length)) }))
}

export function sampleCustomSchemaSections(config: SampleRegistryConfig, includeArchived = false) {
  return customSampleSections(config).map(section => ({
    id: section.id,
    label: section.label,
    subsections: section.subsections.map(subsection => ({
      id: subsection.id,
      label: subsection.label,
      fields: config.fields.filter(field => (includeArchived || isActiveSampleField(field)) && field.section === subsection.id),
    })),
  }))
}

export function sampleSchemaCardTabs(config: SampleRegistryConfig) {
  return [
    ...sampleSchemaGroups(config).map(group => ({ id: group.stepId, label: group.label })),
    ...sampleCustomSchemaSections(config).map(section => ({ id: section.id, label: section.label })),
  ]
}

export function sampleSchemaTabForField(config: SampleRegistryConfig, fieldId: string) {
  const tabs = sampleSchemaCardTabs(config)
  const originTab = sampleSchemaGroups(config).find(group => group.id === 'origin')?.stepId ?? tabs[0]?.id ?? ''
  const field = config.fields.find(item => item.id === fieldId)
  if (!field) return originTab
  const group = sampleSchemaGroups(config).find(item => item.fields.some(entry => entry.id === field.id) || item.id === field.section)
  if (group) return group.stepId
  const section = sampleCustomSchemaSections(config).find(item => item.subsections.some(subsection => subsection.id === field.section || subsection.fields.some(entry => entry.id === field.id)))
  return section?.id ?? originTab
}

export function schemaFieldRequired(field: SampleRegistryField, values: SampleSchemaValues): boolean {
  if (field.constructorRead || !isActiveSampleField(field) || AUTO_FIELDS.includes(field.id) || field.sourceState === 'archived' || field.sourceState === 'missing') return false
  const inspectionRole = cachedSampleDirectoryRole(values.inspection) ?? (values.inspection ? starterSampleInspectionRole(values.inspection) : undefined) ?? values.inspection
  const stageRole = cachedSampleDirectoryRole(values.stage) ?? sampleStageBusinessValue(values.stage) ?? values.stage
  if (field.id === 'inspectionNote' && ['С ограничениями', 'Не соответствует'].includes(inspectionRole)) return true
  if (stageRole === 'Запланирован отбор' && ['receivedAt', 'location'].includes(field.id)) return false
  return field.requiredOverride ?? Boolean(field.required)
}

export function schemaFieldReadonly(field: SampleRegistryField, values: SampleSchemaValues, inherited = false): boolean {
  if (field.id === 'code' || field.constructorFieldId || field.constructorRead) return true
  if (values['constructor-root-node'] && ORIGIN_FIELDS.includes(field.id)) return true
  return inherited && (INHERITED_SAMPLE_FIELDS as readonly string[]).includes(field.id)
}

export function initialSchemaValues(sample?: Sample, custom: SampleSchemaValues = {}): SampleSchemaValues {
  if (!sample) return { stage: 'Поступила', inspection: 'Не проведён', ...custom }
  return { ...Object.fromEntries(Object.entries(sample).filter((entry): entry is [string, string] => typeof entry[1] === 'string')), sampleType: sampleTypeOf(sample) === 'Не указан' ? '' : sampleTypeOf(sample), code: sampleNumericId(sample) || sample.code, stage: sampleStageStoredValue(sample) || 'Поступила', inspection: sampleInspectionStoredValue(sample) || 'Не проведён', ...custom, ...sample.documentFieldValues }
}

export function validateSampleSchema(config: SampleRegistryConfig, values: SampleSchemaValues): Record<string, string> {
  const errors: Record<string, string> = {}
  for (const field of config.fields) {
    if (field.constructorRead || !isActiveSampleField(field) || field.sourceState === 'archived' || field.sourceState === 'missing' || AUTO_FIELDS.includes(field.id)) continue
    const value = (values[field.id] ?? '').trim()
    if (schemaFieldRequired(field, values) && !value) { errors[field.id] = `Заполните поле «${field.label}»`; continue }
    if (!value || field.constructorFieldId) continue
    if (field.type === 'number') {
      const numeric = Number(value)
      if (!Number.isFinite(numeric)) errors[field.id] = 'Введите число'
      else if (field.constraints?.integer && !Number.isInteger(numeric)) errors[field.id] = 'Введите целое число'
      else if (field.constraints?.min != null && numeric < field.constraints.min) errors[field.id] = `Минимум: ${field.constraints.min}`
      else if (field.constraints?.max != null && numeric > field.constraints.max) errors[field.id] = `Максимум: ${field.constraints.max}`
    }
    if (field.type === 'date') {
      const timestamp = Date.parse(`${value}T00:00:00Z`)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value) errors[field.id] = 'Укажите корректную дату'
      else if (field.constraints?.minDate && value < field.constraints.minDate) errors[field.id] = `Не раньше ${field.constraints.minDate}`
      else if (field.constraints?.maxDate && value > field.constraints.maxDate) errors[field.id] = `Не позже ${field.constraints.maxDate}`
    }
    if (field.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) errors[field.id] = 'Укажите корректную почту'
    if (field.constraints?.maxLength && value.length > field.constraints.maxLength) errors[field.id] = `Не более ${field.constraints.maxLength} символов`
  }
  return errors
}

export function schemaRequiredSystemFields(config: SampleRegistryConfig, values: SampleSchemaValues): string[] {
  return config.fields.filter(field => field.system && field.type !== 'document' && schemaFieldRequired(field, values)).map(field => field.id)
}

export function schemaCustomValues(config: SampleRegistryConfig, values: SampleSchemaValues): SampleSchemaValues {
  const ids = new Set(config.fields.filter(field => !field.system && !field.constructorRead && isActiveSampleField(field)).map(field => field.id))
  return Object.fromEntries(Object.entries(values).filter(([key]) => ids.has(key) || key.startsWith('constructor-')))
}

export function schemaSystemValues(config: SampleRegistryConfig, values: SampleSchemaValues, inherited = false): SampleSchemaValues {
  return Object.fromEntries(config.fields.filter(field => field.system && field.type !== 'document' && !AUTO_FIELDS.includes(field.id) && !schemaFieldReadonly(field, values, inherited)).map(field => [field.id, values[field.id] ?? '']))
}
