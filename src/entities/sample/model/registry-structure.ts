import { registrationSteps, type SampleRegistryConfig, type SampleRegistryField } from './registry-config'
import { DIRECTORY_CATALOG_SECTIONS } from '../../personnel/model/types'
import {
  isDefaultSampleGroup,
  isSampleFieldArchived,
  sampleGroupId,
  type SampleStructureOperation,
} from './section-schema'

export type SampleStructureIssue =
  | 'invalid'
  | 'unknown-field'
  | 'unknown-group'
  | 'system-protected'
  | 'type-locked'
  | 'group-not-empty'
  | 'in-use'
  | 'duplicate'

export type SampleFieldUsage = {
  customValues?: Record<string, string>
  documentFieldValues?: Record<string, string>
}

function groupsOf(config: SampleRegistryConfig) {
  return registrationSteps(config)
}

function hasGroup(config: SampleRegistryConfig, groupId: string): boolean {
  const id = sampleGroupId(groupId)
  return groupsOf(config).some((step) => sampleGroupId(step.id) === id)
}

function fieldById(config: SampleRegistryConfig, fieldId: string): SampleRegistryField | undefined {
  return config.fields.find((field) => field.id === fieldId)
}

export function sampleFieldHasStoredData(
  fieldId: string,
  samples: SampleFieldUsage[],
  attachments: { fieldId?: string; sampleIds?: string[] }[] = [],
): boolean {
  if (samples.some((sample) => (sample.customValues?.[fieldId] ?? '').trim() !== '' || (sample.documentFieldValues?.[fieldId] ?? '').trim() !== '')) {
    return true
  }
  return attachments.some((file) => file.fieldId === fieldId)
}

export function applySampleStructureOperation(
  config: SampleRegistryConfig,
  operation: SampleStructureOperation,
): { config: SampleRegistryConfig } | { error: SampleStructureIssue } {
  const steps = groupsOf(config)
  if (operation.type === 'group-sections') {
    const groupId = sampleGroupId(operation.groupId)
    if (!hasGroup(config, groupId) || !Array.isArray(operation.sections) || !operation.sections.length || operation.sections.some((section) => !(DIRECTORY_CATALOG_SECTIONS as readonly string[]).includes(section)) || new Set(operation.sections).size !== operation.sections.length) return { error: 'invalid' }
    if (isDefaultSampleGroup(groupId) && !operation.sections.includes('samples')) return { error: 'system-protected' }
    return { config: { ...config, registrationSteps: steps.map((step) => sampleGroupId(step.id) === groupId ? { ...step, catalogSections: operation.sections } : step) } }
  }
  if (operation.type === 'add-group') {
    const label = operation.label.trim()
    if (!label) return { error: 'invalid' }
    const stepId = operation.id && /^sample-[a-z0-9_-]+$/.test(operation.id) ? operation.id : `sample-group-${crypto.randomUUID()}` as `sample-${string}`
    if (steps.some((step) => step.id === stepId)) return { error: 'duplicate' }
    return { config: { ...config, registrationSteps: [...steps, { id: stepId, label }] } }
  }
  if (operation.type === 'rename-group') {
    const label = operation.label.trim()
    const groupId = sampleGroupId(operation.groupId)
    if (!label || !hasGroup(config, groupId)) return { error: label ? 'unknown-group' : 'invalid' }
    return {
      config: {
        ...config,
        registrationSteps: steps.map((step) => sampleGroupId(step.id) === groupId ? { ...step, label } : step),
      },
    }
  }
  if (operation.type === 'reorder-groups') {
    const ids = operation.groupIds.map(sampleGroupId)
    if (ids.length !== steps.length || new Set(ids).size !== ids.length || ids.some((id) => !hasGroup(config, id))) return { error: 'invalid' }
    return {
      config: {
        ...config,
        registrationSteps: ids.map((id) => steps.find((step) => sampleGroupId(step.id) === id)!),
      },
    }
  }
  if (operation.type === 'delete-group') {
    const groupId = sampleGroupId(operation.groupId)
    if (!hasGroup(config, groupId)) return { error: 'unknown-group' }
    if (isDefaultSampleGroup(groupId)) return { error: 'system-protected' }
    const occupants = config.fields.filter((field) => field.section === groupId)
    if (occupants.length > 0) {
      const transferTo = operation.transferTo ? sampleGroupId(operation.transferTo) : ''
      if (!transferTo || transferTo === groupId || !hasGroup(config, transferTo)) return { error: 'group-not-empty' }
      return {
        config: {
          ...config,
          fields: config.fields.map((field) => field.section === groupId ? { ...field, section: transferTo } : field),
          registrationSteps: steps.filter((step) => sampleGroupId(step.id) !== groupId),
        },
      }
    }
    return { config: { ...config, registrationSteps: steps.filter((step) => sampleGroupId(step.id) !== groupId) } }
  }
  if (operation.type === 'add-field') {
    const field = operation.field
    if (!field?.id || !field.label.trim() || !hasGroup(config, field.section)) return { error: 'invalid' }
    if (config.fields.some((item) => item.id === field.id)) return { error: 'duplicate' }
    if (field.attributeId && config.fields.some((item) => item.attributeId === field.attributeId)) return { error: 'duplicate' }
    return { config: { ...config, fields: [...config.fields, { ...field, label: field.label.trim(), archived: false }] } }
  }
  const current = 'fieldId' in operation ? fieldById(config, operation.fieldId) : undefined
  if (!current) return { error: 'unknown-field' }
  if (operation.type === 'move-field') {
    if (!hasGroup(config, operation.section)) return { error: 'unknown-group' }
    return { config: { ...config, fields: config.fields.map((field) => field.id === current.id ? { ...field, section: sampleGroupId(operation.section) } : field) } }
  }
  if (operation.type === 'archive-field') {
    if (current.system) return { error: 'system-protected' }
    return { config: { ...config, fields: config.fields.map((field) => field.id === current.id ? { ...field, archived: true, visible: false } : field) } }
  }
  if (operation.type === 'restore-field') {
    if (current.system) return { error: 'system-protected' }
    return { config: { ...config, fields: config.fields.map((field) => field.id === current.id ? { ...field, archived: false } : field) } }
  }
  if (operation.type === 'delete-field') {
    if (current.system) return { error: 'system-protected' }
    return {
      config: {
        ...config,
        fields: config.fields.filter((field) => field.id !== current.id),
        columnOrder: config.columnOrder?.filter((id) => id !== current.id),
      },
    }
  }
  if (operation.type === 'update-field') {
    const patch = operation.patch
    if (patch.section && !hasGroup(config, patch.section)) return { error: 'unknown-group' }
    if (current.system && (patch.source || patch.attributeId || patch.directoryId || patch.attributeDirectoryId)) return { error: 'system-protected' }
    const next: SampleRegistryField = {
      ...current,
      ...patch,
      id: current.id,
      type: patch.type ?? current.type,
      system: current.system,
      archived: current.archived,
      label: patch.label != null ? patch.label.trim() || current.label : current.label,
      section: patch.section ? sampleGroupId(patch.section) : current.section,
    }
    return { config: { ...config, fields: config.fields.map((field) => field.id === current.id ? next : field) } }
  }
  return { error: 'invalid' }
}

export function validateSampleRegistryWrite(
  current: SampleRegistryConfig,
  next: SampleRegistryConfig,
  usage: { samples: SampleFieldUsage[]; attachments?: { fieldId?: string }[] },
): SampleStructureIssue | null {
  const currentSteps = groupsOf(current)
  const nextSteps = groupsOf(next)
  for (const step of nextSteps) {
    if (step.catalogSections !== undefined && (!Array.isArray(step.catalogSections) || !step.catalogSections.length || step.catalogSections.some((section) => !(DIRECTORY_CATALOG_SECTIONS as readonly string[]).includes(section)) || new Set(step.catalogSections).size !== step.catalogSections.length)) return 'invalid'
    if (isDefaultSampleGroup(step.id) && step.catalogSections && !step.catalogSections.includes('samples')) return 'system-protected'
  }
  const nextGroupIds = new Set(nextSteps.map((step) => sampleGroupId(step.id)))
  for (const step of currentSteps) {
    const groupId = sampleGroupId(step.id)
    if (nextGroupIds.has(groupId)) continue
    if (isDefaultSampleGroup(groupId)) return 'system-protected'
    if (next.fields.some((field) => field.section === groupId) || current.fields.some((field) => field.section === groupId && next.fields.some((item) => item.id === field.id))) {
      return 'group-not-empty'
    }
  }
  const restoredGroups = new Set(groupsOf(next).map((step) => sampleGroupId(step.id)))
  if (next.fields.some((field) => !restoredGroups.has(field.section))) return 'unknown-group'

  const currentById = new Map(current.fields.map((field) => [field.id, field]))
  const nextById = new Map(next.fields.map((field) => [field.id, field]))
  for (const field of current.fields) {
    const updated = nextById.get(field.id)
    if (!updated) {
      if (field.system) return 'system-protected'
      if (sampleFieldHasStoredData(field.id, usage.samples, usage.attachments)) return 'in-use'
      continue
    }
    if (updated.type !== field.type && (field.system || field.source === 'constructor' || field.source === 'directory' || field.source === 'attribute' || sampleFieldHasStoredData(field.id, usage.samples, usage.attachments))) return 'type-locked'
    if (field.system && updated.archived) return 'system-protected'
    if (field.system && !updated.system) return 'system-protected'
  }
  for (const field of next.fields) {
    const previous = currentById.get(field.id)
    if (!previous && field.system) return 'invalid'
    if (field.archived && field.system) return 'system-protected'
  }
  return null
}

export function activeSampleFields(fields: SampleRegistryField[]): SampleRegistryField[] {
  return fields.filter((field) => !isSampleFieldArchived(field))
}
