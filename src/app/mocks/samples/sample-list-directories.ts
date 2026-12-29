import {
  SAMPLE_INSPECTION_DIRECTORY_KEY,
  SAMPLE_INSPECTION_OPTIONS,
  SAMPLE_STAGE_DIRECTORY_KEY,
  SAMPLE_STAGE_OPTIONS,
  directoryRecordRef,
  isSampleInspectionRole,
  isSampleStageRole,
  parseDirectoryRecordRef,
  sampleInspectionDirectoryId,
  sampleInspectionRecordId,
  sampleInspectionRoleFieldId,
  sampleInspectionTitleFieldId,
  sampleStageDirectoryId,
  sampleStageRecordId,
  sampleStageRoleFieldId,
  sampleStageTitleFieldId,
  type SampleInspectionRole,
  type SampleStageRole,
} from '../../../entities/sample/model/catalog'
import type { SampleRegistryConfig, SampleRegistryField } from '../../../entities/sample/model/registry-config'
import type { DirectoryDefinition, DirectoryEntry } from '../../../entities/personnel/model/types'
import type { Sample } from '../../../entities/sample/model/types'
import type { MockState } from '../db/types'

type ListKind = 'stage' | 'inspection'

const LIST = {
  stage: {
    key: SAMPLE_STAGE_DIRECTORY_KEY,
    title: 'Статус пробы',
    description: 'Статусы проб реестра этой организации. Роль задаёт бизнес-состояние новой записи.',
    fieldId: 'stage',
    options: SAMPLE_STAGE_OPTIONS,
    directoryId: sampleStageDirectoryId,
    titleFieldId: sampleStageTitleFieldId,
    roleFieldId: sampleStageRoleFieldId,
    recordId: sampleStageRecordId,
    isRole: isSampleStageRole,
  },
  inspection: {
    key: SAMPLE_INSPECTION_DIRECTORY_KEY,
    title: 'Входной контроль',
    description: 'Заключения входного контроля реестра этой организации. Роль задаёт бизнес-результат новой записи.',
    fieldId: 'inspection',
    options: SAMPLE_INSPECTION_OPTIONS,
    directoryId: sampleInspectionDirectoryId,
    titleFieldId: sampleInspectionTitleFieldId,
    roleFieldId: sampleInspectionRoleFieldId,
    recordId: sampleInspectionRecordId,
    isRole: isSampleInspectionRole,
  },
} as const

function definitionOf(kind: ListKind, organizationId: number): DirectoryDefinition {
  const spec = LIST[kind]
  return {
    id: spec.directoryId(organizationId),
    organizationId,
    key: spec.key,
    title: spec.title,
    description: spec.description,
    revision: 1,
    source: { type: 'manual' },
    sections: ['samples'],
    archived: false,
    fields: [
      { id: spec.titleFieldId(organizationId), key: 'title', label: 'Название', type: 'text', required: true, archived: false },
      { id: spec.roleFieldId(organizationId), key: 'custom', label: 'Роль', type: 'text', required: true, archived: false },
    ],
  }
}

function starterEntries(kind: ListKind, organizationId: number): DirectoryEntry[] {
  const spec = LIST[kind]
  const titleId = spec.titleFieldId(organizationId)
  const roleId = spec.roleFieldId(organizationId)
  return spec.options.map((option) => ({
    id: spec.recordId(organizationId, option.id),
    organizationId,
    directoryId: spec.directoryId(organizationId),
    values: { [titleId]: option.label, [roleId]: option.role },
    revision: 1,
    archived: false,
    semanticKey: option.label.toLocaleLowerCase('ru'),
  }))
}

function bindField(kind: ListKind, field: SampleRegistryField, organizationId: number): SampleRegistryField {
  const spec = LIST[kind]
  if (field.id !== spec.fieldId) return field
  const directoryId = spec.directoryId(organizationId)
  return {
    ...field,
    type: 'select',
    source: 'directory',
    directoryId,
    sourceName: spec.title,
    sourceLabel: `Справочник: ${spec.title}`,
    sourceState: 'active',
    filterDirectoryId: directoryId,
  }
}

export function bindSampleListConfig(config: SampleRegistryConfig, organizationId: number): SampleRegistryConfig {
  return {
    ...config,
    fields: config.fields.map((field) => bindField('inspection', bindField('stage', field, organizationId), organizationId)),
  }
}

function entriesOf(state: MockState, kind: ListKind, organizationId: number): DirectoryEntry[] {
  const directoryId = LIST[kind].directoryId(organizationId)
  return (state.directoryEntries ?? []).filter((entry) => entry.organizationId === organizationId && entry.directoryId === directoryId)
}

function titleOf(kind: ListKind, entry: DirectoryEntry, organizationId: number): string {
  return entry.values[LIST[kind].titleFieldId(organizationId)] ?? Object.values(entry.values)[0] ?? ''
}

function roleOf(kind: ListKind, entry: DirectoryEntry, organizationId: number): string {
  return entry.values[LIST[kind].roleFieldId(organizationId)] ?? ''
}

function looksLikeRecordIdentity(value: string): boolean {
  return Boolean(parseDirectoryRecordRef(value) || value.startsWith('de:') || value.startsWith('de-'))
}

function findEntry(state: MockState, kind: ListKind, organizationId: number, raw: string): DirectoryEntry | undefined {
  const value = raw.trim()
  if (!value) return undefined
  const entries = entriesOf(state, kind, organizationId)
  const recordId = parseDirectoryRecordRef(value)
  if (recordId) return entries.find((entry) => entry.id === recordId)
  const byId = entries.find((entry) => entry.id === value)
  if (byId) return byId
  if (looksLikeRecordIdentity(value)) return undefined
  const titled = entries.filter((entry) => titleOf(kind, entry, organizationId).toLocaleLowerCase('ru') === value.toLocaleLowerCase('ru'))
  return titled.length === 1 ? titled[0] : undefined
}

function storedListRef(raw?: string): string | undefined {
  if (!raw?.trim()) return undefined
  const value = raw.trim()
  const recordId = parseDirectoryRecordRef(value)
  if (recordId) return directoryRecordRef(recordId)
  if (looksLikeRecordIdentity(value)) return directoryRecordRef(value)
  return undefined
}

function legacyListRole(kind: ListKind, raw: string): string | undefined {
  const value = raw.trim()
  return LIST[kind].options.find((item) => item.label === value || item.role === value)?.role
}

function starterEntryOf(state: MockState, kind: ListKind, organizationId: number, role: string): DirectoryEntry | undefined {
  const option = LIST[kind].options.find((item) => item.role === role)
  if (!option) return undefined
  const recordId = LIST[kind].recordId(organizationId, option.id)
  return entriesOf(state, kind, organizationId).find((item) => item.id === recordId)
}

function resolveWrite(
  state: MockState,
  kind: ListKind,
  organizationId: number,
  raw: string,
  previous?: string,
): { value: string; role: string; label: string } | { error: 'invalid' } {
  const found = findEntry(state, kind, organizationId, raw)
  const legacyRole = found ? undefined : legacyListRole(kind, raw)
  const entry = found ?? (legacyRole ? starterEntryOf(state, kind, organizationId, legacyRole) : undefined)
  if (!entry) return { error: 'invalid' }
  const previousId = previous ? parseDirectoryRecordRef(previous) ?? findEntry(state, kind, organizationId, previous)?.id : undefined
  if (entry.archived && entry.id !== previousId) return { error: 'invalid' }
  const role = roleOf(kind, entry, organizationId)
  if (!LIST[kind].isRole(role)) return { error: 'invalid' }
  return { value: directoryRecordRef(entry.id), role, label: titleOf(kind, entry, organizationId) }
}

export function resolveSampleStageWrite(state: MockState, organizationId: number, raw: string, previous?: string) {
  const resolved = resolveWrite(state, 'stage', organizationId, raw, previous)
  return 'error' in resolved ? { error: 'invalid_stage' as const } : { ...resolved, role: resolved.role as SampleStageRole }
}

export function resolveSampleInspectionWrite(state: MockState, organizationId: number, raw: string, previous?: string) {
  const resolved = resolveWrite(state, 'inspection', organizationId, raw, previous)
  return 'error' in resolved ? { error: 'invalid_inspection' as const } : { ...resolved, role: resolved.role as SampleInspectionRole }
}

export function sampleStageLabelOf(state: MockState, organizationId: number, stored?: string): string {
  if (!stored) return ''
  const entry = findEntry(state, 'stage', organizationId, stored)
  return entry ? titleOf('stage', entry, organizationId) : stored
}

export function sampleInspectionLabelOf(state: MockState, organizationId: number, stored?: string): string {
  if (!stored) return ''
  const entry = findEntry(state, 'inspection', organizationId, stored)
  return entry ? titleOf('inspection', entry, organizationId) : stored
}

export function sampleStageRoleOf(state: MockState, organizationId: number, stored?: string): SampleStageRole | undefined {
  if (!stored) return undefined
  const entry = findEntry(state, 'stage', organizationId, stored)
  const role = entry ? roleOf('stage', entry, organizationId) : legacyListRole('stage', stored)
  return isSampleStageRole(role ?? '') ? role as SampleStageRole : undefined
}

export function sampleInspectionRoleOf(state: MockState, organizationId: number, stored?: string): SampleInspectionRole | undefined {
  if (!stored) return undefined
  const entry = findEntry(state, 'inspection', organizationId, stored)
  const role = entry ? roleOf('inspection', entry, organizationId) : legacyListRole('inspection', stored)
  return isSampleInspectionRole(role ?? '') ? role as SampleInspectionRole : undefined
}

export function projectSampleListLabels(state: MockState, sample: Sample): Sample {
  const stageId = storedListRef(sample.stage)
  const inspectionId = storedListRef(sample.inspection)
  return {
    ...sample,
    stage: (sampleStageLabelOf(state, sample.organizationId, sample.stage) || sample.stage) as Sample['stage'],
    inspection: (sampleInspectionLabelOf(state, sample.organizationId, sample.inspection) || sample.inspection) as Sample['inspection'],
    ...(stageId ? { stageId } : {}),
    ...(inspectionId ? { inspectionId } : {}),
  }
}

function migrateSampleList(state: MockState, sample: Sample): Sample {
  const stage = sample.stage ? resolveSampleStageWrite(state, sample.organizationId, sample.stage, sample.stage) : undefined
  const inspection = sample.inspection ? resolveSampleInspectionWrite(state, sample.organizationId, sample.inspection, sample.inspection) : undefined
  const nextStage = stage && !('error' in stage) ? stage.value : sample.stage
  const nextInspection = inspection && !('error' in inspection) ? inspection.value : sample.inspection
  if (nextStage === sample.stage && nextInspection === sample.inspection) return sample
  return { ...sample, stage: nextStage as Sample['stage'], inspection: nextInspection as Sample['inspection'] }
}

function ensureKind(state: MockState, kind: ListKind): { state: MockState; changed: boolean } {
  const spec = LIST[kind]
  let directoryDefinitions = [...(state.directoryDefinitions ?? [])]
  let directoryEntries = [...(state.directoryEntries ?? [])]
  let sampleRegistrySettings = { ...(state.sampleRegistrySettings ?? {}) }
  let changed = false

  for (const organization of state.organizations) {
    const organizationId = organization.id
    const directoryId = spec.directoryId(organizationId)
    if (!directoryDefinitions.some((item) => item.id === directoryId)) {
      directoryDefinitions = [...directoryDefinitions, definitionOf(kind, organizationId)]
      for (const entry of starterEntries(kind, organizationId)) {
        if (!directoryEntries.some((item) => item.id === entry.id)) directoryEntries = [...directoryEntries, entry]
      }
      changed = true
    } else {
      directoryDefinitions = directoryDefinitions.map((item) => {
        if (item.id !== directoryId) return item
        const roleId = spec.roleFieldId(organizationId)
        if (item.fields.some((field) => field.id === roleId) && item.sections?.includes('samples')) return item
        changed = true
        return {
          ...item,
          sections: item.sections?.includes('samples') ? item.sections : [...(item.sections ?? []), 'samples'],
          fields: item.fields.some((field) => field.id === roleId)
            ? item.fields
            : [...item.fields, { id: roleId, key: 'custom', label: 'Роль', type: 'text', required: true, archived: false }],
        }
      })
    }
    const stored = sampleRegistrySettings[organizationId]
    if (stored) {
      const next = bindSampleListConfig(stored, organizationId)
      if (JSON.stringify(stored.fields.find((field) => field.id === spec.fieldId)) !== JSON.stringify(next.fields.find((field) => field.id === spec.fieldId))) {
        sampleRegistrySettings = { ...sampleRegistrySettings, [organizationId]: next }
        changed = true
      }
    }
  }

  return { state: changed ? { ...state, directoryDefinitions, directoryEntries, sampleRegistrySettings } : state, changed }
}

function constructorDirectoryIdsForRegistry(state: MockState, organizationId: number): Set<string> {
  const config = state.sampleRegistrySettings?.[organizationId]
  const ids = new Set<string>()
  for (const field of config?.fields ?? []) {
    const sourceId = field.constructorRead?.fieldId ?? field.constructorFieldId
    if (sourceId == null) continue
    const source = (state.constructorFields ?? []).find((item) => item.id === sourceId && item.organizationId === organizationId)
    if (source?.directoryId) ids.add(source.directoryId)
  }
  return ids
}

export function ensureSampleRegistryDirectorySections(state: MockState): MockState {
  let changed = false
  const directoryDefinitions = (state.directoryDefinitions ?? []).map((definition) => {
    if (!constructorDirectoryIdsForRegistry(state, definition.organizationId).has(definition.id)) return definition
    if (definition.sections?.includes('samples')) return definition
    changed = true
    const sections: DirectoryDefinition['sections'] = [...(definition.sections?.length ? definition.sections : ['constructor' as const]), 'samples']
    return { ...definition, sections }
  })
  return changed ? { ...state, directoryDefinitions } : state
}

/** Create stage and inspection directories, rewrite stored labels, and show registry constructor lists in the samples catalog. */
export function ensureSampleListDirectories(state: MockState): MockState {
  const stages = ensureKind(state, 'stage')
  const inspections = ensureKind(stages.state, 'inspection')
  const sectioned = ensureSampleRegistryDirectorySections(inspections.state)
  let samples = [...(sectioned.samples ?? [])]
  let changed = stages.changed || inspections.changed || sectioned !== inspections.state
  samples = samples.map((sample) => {
    const migrated = migrateSampleList(sectioned, sample)
    if (migrated !== sample) changed = true
    return migrated
  })
  return changed ? { ...sectioned, samples } : state
}

export function sampleListRecordUsed(state: MockState, organizationId: number, recordId: string): boolean {
  const ref = directoryRecordRef(recordId)
  const stage = entriesOf(state, 'stage', organizationId).find((item) => item.id === recordId)
  const inspection = entriesOf(state, 'inspection', organizationId).find((item) => item.id === recordId)
  const stageTitle = stage ? titleOf('stage', stage, organizationId) : ''
  const inspectionTitle = inspection ? titleOf('inspection', inspection, organizationId) : ''
  if (!stage && !inspection) return false
  return (state.samples ?? []).some((sample) => sample.organizationId === organizationId && !sample.deletedAt && (
    sample.stage === ref || sample.stage === recordId || sample.stageId === ref || sample.stageId === recordId
    || (stageTitle !== '' && !storedListRef(sample.stage) && sample.stage === stageTitle)
    || sample.inspection === ref || sample.inspection === recordId || sample.inspectionId === ref || sample.inspectionId === recordId
    || (inspectionTitle !== '' && !storedListRef(sample.inspection) && sample.inspection === inspectionTitle)
  ))
}

export function sampleListDirectoryRoleError(organizationId: number, definition: DirectoryDefinition, values: Record<string, string>): boolean {
  if (definition.id === sampleStageDirectoryId(organizationId)) return !isSampleStageRole(values[sampleStageRoleFieldId(organizationId)] ?? '')
  if (definition.id === sampleInspectionDirectoryId(organizationId)) return !isSampleInspectionRole(values[sampleInspectionRoleFieldId(organizationId)] ?? '')
  return false
}
