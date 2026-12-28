import {
  SAMPLE_TYPE_DIRECTORY_KEY,
  SAMPLE_TYPE_OPTIONS,
  directoryRecordRef,
  isSampleTypeClassification,
  parseDirectoryRecordRef,
  sampleTypeClassificationFieldId,
  sampleTypeDirectoryId,
  sampleTypeRecordId,
  sampleTypeTitleFieldId,
  starterSampleTypeClassification,
  type SampleTypeClassification,
} from '../../../entities/sample/model/catalog'
import { kindForSampleType } from '../../../entities/sample/model/origin'
import type { SampleRegistryConfig, SampleRegistryField } from '../../../entities/sample/model/registry-config'
import type { DirectoryDefinition, DirectoryEntry } from '../../../entities/personnel/model/types'
import type { Sample, SampleKind } from '../../../entities/sample/model/types'
import type { MockState } from '../db/types'

export function sampleTypeDirectoryDefinition(organizationId: number): DirectoryDefinition {
  return {
    id: sampleTypeDirectoryId(organizationId),
    organizationId,
    key: SAMPLE_TYPE_DIRECTORY_KEY,
    title: 'Тип пробы',
    description: 'Типы проб реестра этой организации. Классификация задаёт бизнес-категорию новой записи.',
    revision: 1,
    source: { type: 'manual' },
    sections: ['samples'],
    archived: false,
    fields: [
      { id: sampleTypeTitleFieldId(organizationId), key: 'title', label: 'Название', type: 'text', required: true, archived: false },
      { id: sampleTypeClassificationFieldId(organizationId), key: 'custom', label: 'Классификация', type: 'text', required: true, archived: false },
    ],
  }
}

function starterEntries(organizationId: number): DirectoryEntry[] {
  const titleId = sampleTypeTitleFieldId(organizationId)
  const classificationId = sampleTypeClassificationFieldId(organizationId)
  return SAMPLE_TYPE_OPTIONS.map((option) => ({
    id: sampleTypeRecordId(organizationId, option.id),
    organizationId,
    directoryId: sampleTypeDirectoryId(organizationId),
    values: { [titleId]: option.label, [classificationId]: option.classification },
    revision: 1,
    archived: false,
    semanticKey: option.label.toLocaleLowerCase('ru'),
  }))
}

export function bindSampleTypeField(field: SampleRegistryField, organizationId: number): SampleRegistryField {
  if (field.id !== 'sampleType') return field
  const directoryId = sampleTypeDirectoryId(organizationId)
  return {
    ...field,
    type: 'select',
    source: 'directory',
    directoryId,
    sourceName: 'Тип пробы',
    sourceLabel: 'Справочник: Тип пробы',
    sourceState: 'active',
    filterDirectoryId: directoryId,
  }
}

export function bindSampleTypeConfig(config: SampleRegistryConfig, organizationId: number): SampleRegistryConfig {
  return { ...config, fields: config.fields.map((field) => bindSampleTypeField(field, organizationId)) }
}

function titleOf(entry: DirectoryEntry, organizationId: number): string {
  return entry.values[sampleTypeTitleFieldId(organizationId)] ?? Object.values(entry.values)[0] ?? ''
}

function classificationOf(entry: DirectoryEntry, organizationId: number): SampleTypeClassification | undefined {
  const value = entry.values[sampleTypeClassificationFieldId(organizationId)] ?? ''
  return isSampleTypeClassification(value) ? value : undefined
}

export function sampleTypeEntries(state: MockState, organizationId: number): DirectoryEntry[] {
  const directoryId = sampleTypeDirectoryId(organizationId)
  return (state.directoryEntries ?? []).filter((entry) => entry.organizationId === organizationId && entry.directoryId === directoryId)
}

export function findSampleTypeEntry(state: MockState, organizationId: number, raw: string): DirectoryEntry | undefined {
  const value = raw.trim()
  if (!value) return undefined
  const entries = sampleTypeEntries(state, organizationId)
  const recordId = parseDirectoryRecordRef(value)
  if (recordId) return entries.find((entry) => entry.id === recordId)
  const byId = entries.find((entry) => entry.id === value)
  if (byId) return byId
  return entries.find((entry) => titleOf(entry, organizationId).toLocaleLowerCase('ru') === value.toLocaleLowerCase('ru'))
}

export function resolveSampleTypeWrite(
  state: MockState,
  organizationId: number,
  raw: string,
  previous?: string,
): { value: string; kind: SampleKind; label: string } | { error: 'invalid_type' } {
  const entry = findSampleTypeEntry(state, organizationId, raw)
  if (!entry) return { error: 'invalid_type' }
  const previousId = previous ? parseDirectoryRecordRef(previous) ?? findSampleTypeEntry(state, organizationId, previous)?.id : undefined
  if (entry.archived && entry.id !== previousId) return { error: 'invalid_type' }
  const classification = classificationOf(entry, organizationId)
  if (!classification) return { error: 'invalid_type' }
  return {
    value: directoryRecordRef(entry.id),
    kind: kindForSampleType(titleOf(entry, organizationId), classification),
    label: titleOf(entry, organizationId),
  }
}

export function sampleTypeLabelOf(state: MockState, organizationId: number, stored?: string): string {
  if (!stored) return ''
  const entry = findSampleTypeEntry(state, organizationId, stored)
  return entry ? titleOf(entry, organizationId) : stored
}

function migrateSampleType(state: MockState, sample: Sample): Sample {
  if (!sample.sampleType) return sample
  const resolved = resolveSampleTypeWrite(state, sample.organizationId, sample.sampleType, sample.sampleType)
  if ('error' in resolved) {
    const starter = starterSampleTypeClassification(sample.sampleType)
    if (!starter) return sample
    const option = SAMPLE_TYPE_OPTIONS.find((item) => item.label === sample.sampleType)
    if (!option) return sample
    const recordId = sampleTypeRecordId(sample.organizationId, option.id)
    if (!sampleTypeEntries(state, sample.organizationId).some((entry) => entry.id === recordId)) return sample
    return { ...sample, sampleType: directoryRecordRef(recordId), kind: starter }
  }
  if (sample.sampleType === resolved.value && sample.kind === resolved.kind) return sample
  return { ...sample, sampleType: resolved.value, kind: resolved.kind }
}

/** Create the organization sample-type directory once and rewrite stored labels to record IDs. */
export function ensureSampleTypeDirectories(state: MockState): MockState {
  let directoryDefinitions = [...(state.directoryDefinitions ?? [])]
  let directoryEntries = [...(state.directoryEntries ?? [])]
  let sampleRegistrySettings = { ...(state.sampleRegistrySettings ?? {}) }
  let samples = [...(state.samples ?? [])]
  let changed = false

  for (const organization of state.organizations) {
    const organizationId = organization.id
    const directoryId = sampleTypeDirectoryId(organizationId)
    if (!directoryDefinitions.some((item) => item.id === directoryId)) {
      directoryDefinitions = [...directoryDefinitions, sampleTypeDirectoryDefinition(organizationId)]
      for (const entry of starterEntries(organizationId)) {
        if (!directoryEntries.some((item) => item.id === entry.id)) directoryEntries = [...directoryEntries, entry]
      }
      changed = true
    } else {
      directoryDefinitions = directoryDefinitions.map((item) => {
        if (item.id !== directoryId) return item
        const classificationId = sampleTypeClassificationFieldId(organizationId)
        if (item.fields.some((field) => field.id === classificationId) && item.sections?.includes('samples')) return item
        changed = true
        return {
          ...item,
          sections: item.sections?.includes('samples') ? item.sections : [...(item.sections ?? []), 'samples'],
          fields: item.fields.some((field) => field.id === classificationId)
            ? item.fields
            : [...item.fields, { id: classificationId, key: 'custom', label: 'Классификация', type: 'text', required: true, archived: false }],
        }
      })
    }
    const stored = sampleRegistrySettings[organizationId]
    if (stored) {
      const next = bindSampleTypeConfig(stored, organizationId)
      if (JSON.stringify(stored.fields.find((field) => field.id === 'sampleType')) !== JSON.stringify(next.fields.find((field) => field.id === 'sampleType'))) {
        sampleRegistrySettings = { ...sampleRegistrySettings, [organizationId]: next }
        changed = true
      }
    }
  }

  const nextState = { ...state, directoryDefinitions, directoryEntries, sampleRegistrySettings, samples }
  samples = samples.map((sample) => {
    const migrated = migrateSampleType(nextState, sample)
    if (migrated !== sample) changed = true
    return migrated
  })
  return changed ? { ...nextState, samples } : state
}

export function sampleTypeRecordUsed(state: MockState, organizationId: number, recordId: string): boolean {
  const ref = directoryRecordRef(recordId)
  const entry = sampleTypeEntries(state, organizationId).find((item) => item.id === recordId)
  const title = entry ? titleOf(entry, organizationId) : ''
  return (state.samples ?? []).some((sample) => sample.organizationId === organizationId && !sample.deletedAt && (
    sample.sampleType === ref
    || sample.sampleType === recordId
    || (title !== '' && sample.sampleType === title)
    || Object.values(sample.customValues ?? {}).some((value) => value === ref || value === recordId)
    || [sample.supplier, sample.container, sample.quantity, sample.externalCode, sample.inspectionNote, sample.conditions, sample.document, sample.material].some((value) => value === ref || value === recordId)
  ))
}
