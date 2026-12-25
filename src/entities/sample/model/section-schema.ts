import type { CatalogAttributeType, DirectoryAttributeConstraints } from '../../personnel/model/types'
import {
  DEFAULT_REGISTRATION_STEPS,
  registrationSteps,
  type SampleRegistryConfig,
  type SampleRegistryField,
  type SampleRegistryFieldType,
} from './registry-config'

/** Catalog id for the sample registry inside Directories → Attributes. */
export const SAMPLE_ATTRIBUTE_CATALOG_ID = '__samples__'

export const DEFAULT_SAMPLE_GROUP_IDS = ['origin', 'receipt', 'documents'] as const

export function sampleAttributeSourceGroups(config: SampleRegistryConfig) {
  return registrationSteps(config).map((step) => ({
    id: `samples:${step.id}`, label: step.label, sections: step.catalogSections ?? ['samples' as const],
    attributes: config.fields.filter((field) => field.section === sampleGroupId(step.id) && !field.archived && field.type !== 'select' && field.type !== 'constructor').map((field) => ({
      id: field.id, sourceId: field.attributeId ?? `sample-attribute:${field.id}`, label: field.label,
      type: (field.type === 'document' ? 'file' : field.type) as CatalogAttributeType,
      required: field.requiredOverride ?? Boolean(field.required), constraints: field.constraints,
    })),
  }))
}

export type SectionSchemaOrigin = 'system' | 'user' | 'external'

export type SectionSchemaGroup = {
  id: string
  stepId: `sample-${string}`
  label: string
  system: boolean
}

export type SectionSchemaAttribute = {
  id: string
  label: string
  type: SampleRegistryFieldType
  groupId: string
  required: boolean
  archived: boolean
  origin: SectionSchemaOrigin
  source: SampleRegistryField['source']
  sourceLabel?: string
  constraints?: DirectoryAttributeConstraints
  visible: boolean
}

export type SectionSchema = {
  sectionId: 'samples'
  revision: number
  groups: SectionSchemaGroup[]
  attributes: SectionSchemaAttribute[]
}

export type SampleStructureOperation =
  | { type: 'add-field'; field: SampleRegistryField }
  | { type: 'update-field'; fieldId: string; patch: Partial<Pick<SampleRegistryField, 'type' | 'label' | 'section' | 'required' | 'requiredOverride' | 'constraints' | 'visible' | 'customLabel' | 'source' | 'attributeId' | 'attributeDirectoryId' | 'directoryId' | 'sourceLabel' | 'sourceName' | 'sourceState'>> }
  | { type: 'move-field'; fieldId: string; section: string }
  | { type: 'archive-field'; fieldId: string }
  | { type: 'restore-field'; fieldId: string }
  | { type: 'delete-field'; fieldId: string }
  | { type: 'add-group'; label: string; id?: `sample-${string}` }
  | { type: 'rename-group'; groupId: string; label: string }
  | { type: 'group-sections'; groupId: string; sections: import('../../personnel/model/types').DirectoryCatalogSection[] }
  | { type: 'reorder-groups'; groupIds: string[] }
  | { type: 'delete-group'; groupId: string; transferTo?: string }

export function sampleGroupId(stepId: string): string {
  return stepId.startsWith('sample-') ? stepId.slice('sample-'.length) : stepId
}

export function sampleStepId(groupId: string): `sample-${string}` {
  return (groupId.startsWith('sample-') ? groupId : `sample-${groupId}`) as `sample-${string}`
}

export function isDefaultSampleGroup(groupId: string): boolean {
  return (DEFAULT_SAMPLE_GROUP_IDS as readonly string[]).includes(sampleGroupId(groupId))
}

export function sampleFieldOrigin(field: SampleRegistryField): SectionSchemaOrigin {
  if (field.system) return 'system'
  if (field.constructorFieldId != null || field.attributeId || field.directoryId || field.source === 'constructor' || field.source === 'attribute' || field.source === 'directory') {
    return 'external'
  }
  return 'user'
}

export function isSampleFieldArchived(field: SampleRegistryField): boolean {
  return field.archived === true
}

export function isActiveSampleField(field: SampleRegistryField): boolean {
  return !isSampleFieldArchived(field)
}

export function sampleSchemaGroupsFromConfig(config: SampleRegistryConfig): SectionSchemaGroup[] {
  return registrationSteps(config).map((step) => ({
    id: sampleGroupId(step.id),
    stepId: step.id,
    label: step.label,
    system: isDefaultSampleGroup(step.id),
  }))
}

export function projectSampleRegistrySchema(config: SampleRegistryConfig): SectionSchema {
  const groups = sampleSchemaGroupsFromConfig(config)
  return {
    sectionId: 'samples',
    revision: config.revision ?? 0,
    groups,
    attributes: config.fields.map((field) => ({
      id: field.id,
      label: field.label,
      type: field.type,
      groupId: field.section,
      required: field.requiredOverride ?? Boolean(field.required),
      archived: isSampleFieldArchived(field),
      origin: sampleFieldOrigin(field),
      source: field.source,
      sourceLabel: field.sourceLabel,
      constraints: field.constraints,
      visible: field.visible,
    })),
  }
}

export function defaultSampleGroupLabel(groupId: string): string {
  return DEFAULT_REGISTRATION_STEPS.find((step) => sampleGroupId(step.id) === sampleGroupId(groupId))?.label ?? 'Новая группа'
}
