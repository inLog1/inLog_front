import type {
  CatalogAttributeType,
  DirectoryAttributeConstraints,
  DirectoryDefinition,
  DirectoryField,
  DirectoryPermissions,
} from '../../../entities/personnel/model/types'
import type { SampleRegistryConfig } from '../../../entities/sample/model/registry-config'
import { projectSampleRegistrySchema, type SectionSchemaAttribute } from '../../../entities/sample/model/section-schema'
import { normalizeConstraintsForWrite } from './attribute-field'
import { canDeleteDirectoryDefinition } from './directory-metadata'

export const CATALOG_ALL_ID = '__all__'

export type CatalogFieldRow = {
  directoryId: string
  directoryTitle: string
  field: DirectoryField
}

export function isCatalogAllView(catalogId: string | null, directories: { id: string }[]): boolean {
  if (catalogId === CATALOG_ALL_ID) return true
  if (catalogId == null) return true
  return !directories.some((item) => item.id === catalogId)
}

export function flattenCatalogFields<T extends { id: string; title: string; fields: DirectoryField[] }>(
  directories: T[],
): CatalogFieldRow[] {
  return directories.flatMap((directory) =>
    directory.fields.map((field) => ({
      directoryId: directory.id,
      directoryTitle: directory.title,
      field,
    })),
  )
}

export function filterAllCatalogFields(rows: CatalogFieldRow[], query: string): CatalogFieldRow[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return rows
  return rows.filter((row) =>
    row.field.label.toLowerCase().includes(needle)
    || row.field.key.toLowerCase().includes(needle)
    || row.directoryTitle.toLowerCase().includes(needle),
  )
}

/** The aggregate catalog is a view of both canonical schemas, not a second stored schema. */
export type SampleCatalogRow = {
  kind: 'sample'
  attribute: SectionSchemaAttribute
  groupLabel: string
  sectionLabel: string
}

export type AllCatalogRow = ({ kind: 'directory' } & CatalogFieldRow) | SampleCatalogRow

export function allCatalogRows(
  directories: { id: string; title: string; fields: DirectoryField[] }[],
  sampleConfig: SampleRegistryConfig | undefined,
  sectionLabel: string,
): AllCatalogRow[] {
  const schema = sampleConfig && projectSampleRegistrySchema(sampleConfig)
  const sampleRows: SampleCatalogRow[] = (schema?.attributes ?? []).map(attribute => ({
    kind: 'sample',
    attribute,
    groupLabel: schema?.groups.find(group => group.id === attribute.groupId)?.label ?? attribute.groupId,
    sectionLabel,
  }))
  return [
    ...sampleRows,
    ...flattenCatalogFields(directories).map(row => ({ kind: 'directory' as const, ...row })),
  ]
}

export function filterAllCatalogRows(rows: AllCatalogRow[], query: string): AllCatalogRow[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return rows
  return rows.filter(row => row.kind === 'directory'
    ? filterAllCatalogFields([row], needle).length > 0
    : [row.attribute.label, row.attribute.id, row.groupLabel, row.sectionLabel, row.attribute.sourceLabel ?? '']
      .some(value => value.toLowerCase().includes(needle)))
}

export type AttributeFieldDraft = {
  label: string
  required: boolean
  archived?: boolean
  type: CatalogAttributeType
  constraints?: DirectoryAttributeConstraints
}

export type FieldWrite = {
  id: string
  label: string
  required: boolean
  archived: boolean
  type: CatalogAttributeType
  constraints?: DirectoryAttributeConstraints
  bundleId?: string
}

export type AttributePlacement<T extends { id: string; fields: DirectoryField[] }> = {
  directory: T
  field: DirectoryField
}

/** Copies of one attribute across directories. A bundle id links them; otherwise the field id matches a single directory. */
export function attributePlacements<T extends { id: string; fields: DirectoryField[] }>(
  directories: T[],
  field: Pick<DirectoryField, 'id' | 'bundleId'>,
): AttributePlacement<T>[] {
  if (field.bundleId) {
    const linked = directories.flatMap((directory) =>
      directory.fields
        .filter((item) => item.bundleId === field.bundleId)
        .map((item) => ({ directory, field: item })),
    )
    if (linked.length > 0) return linked
  }
  const owner = directories.find((directory) => directory.fields.some((item) => item.id === field.id))
  if (!owner) return []
  const match = owner.fields.find((item) => item.id === field.id)
  return match ? [{ directory: owner, field: match }] : []
}

export type DeleteBlock = 'registry' | 'in-use' | 'label' | 'loading'

type UsageRecord = { values?: Record<string, string>; name?: string; code?: string }

export function filterCatalogDirectories<T extends DirectoryDefinition>(directories: T[], query: string): T[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return directories
  return directories.filter((item) => item.title.toLowerCase().includes(needle))
}

export function filterCatalogFields(fields: DirectoryField[], query: string): DirectoryField[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return fields
  return fields.filter((field) =>
    field.label.toLowerCase().includes(needle) || field.key.toLowerCase().includes(needle),
  )
}

/** Registry-backed directory; internal type kept for org-structure integration. */
export function isSystemDirectory(directory: DirectoryDefinition): boolean {
  return directory.source.type === 'registry'
}

/** Built-in registry column — not a user-defined extension (key is not `custom`). */
export function isProtectedCatalogField(
  directory: DirectoryDefinition,
  field: DirectoryField,
): boolean {
  return directory.source.type === 'registry' && field.key !== 'custom'
}

export function isUserCatalogField(field: DirectoryField): boolean {
  return field.key === 'custom'
}

export function canEditDirectoryStructure(permissions: Pick<DirectoryPermissions, 'structure'>): boolean {
  return permissions.structure
}

export function canAddAttribute(
  directory: DirectoryDefinition,
  permissions: Pick<DirectoryPermissions, 'structure' | 'schemaCreate'>,
): boolean {
  if (directory.source.type === 'registry') return permissions.schemaCreate
  return permissions.structure
}

export function canDeleteAttribute(
  directory: DirectoryDefinition,
  permissions: Pick<DirectoryPermissions, 'structure' | 'schemaDelete'>,
): boolean {
  if (directory.source.type === 'registry') return permissions.schemaDelete
  return permissions.structure
}

export function canReorderAttributes(permissions: Pick<DirectoryPermissions, 'structure'>): boolean {
  return permissions.structure
}

/** Deletes the whole group and its attributes. Registry and starter groups stay. */
export function canDeleteAttributeGroup(
  directory: DirectoryDefinition,
  permissions: Pick<DirectoryPermissions, 'delete'>,
): boolean {
  return permissions.delete && canDeleteDirectoryDefinition(directory)
}

export function fieldWrite(field: DirectoryField): FieldWrite {
  return {
    id: field.id,
    label: field.label,
    required: field.required,
    archived: field.archived,
    type: field.type,
    ...(field.constraints ? { constraints: field.constraints } : {}),
    ...(field.bundleId ? { bundleId: field.bundleId } : {}),
  }
}

export function appendField(
  fields: DirectoryField[],
  draft: AttributeFieldDraft,
  temporaryId: string,
  bundleId?: string,
): FieldWrite[] {
  const constraints = normalizeConstraintsForWrite(draft.type, draft.constraints ?? {})
  return [
    ...fields.map(fieldWrite),
    {
      id: temporaryId,
      label: draft.label.trim(),
      required: draft.required,
      archived: draft.archived ?? false,
      type: draft.type,
      ...(constraints ? { constraints } : {}),
      ...(bundleId ? { bundleId } : {}),
    },
  ]
}

export function editableFieldPatch(
  directory: DirectoryDefinition,
  field: DirectoryField,
  draft: AttributeFieldDraft & { archived: boolean },
): {
  label: string
  required: boolean
  archived: boolean
  type: CatalogAttributeType
  constraints?: DirectoryAttributeConstraints
} {
  const label = draft.label.trim()
  if (isProtectedCatalogField(directory, field)) {
    return { label, required: field.required, archived: field.archived, type: field.type, constraints: field.constraints }
  }
  const constraints = normalizeConstraintsForWrite(field.type, draft.constraints ?? field.constraints ?? {})
  return {
    label,
    required: draft.required,
    archived: draft.archived,
    type: field.type,
    constraints,
  }
}

export function replaceField(
  directory: DirectoryDefinition,
  fieldId: string,
  draft: AttributeFieldDraft & { archived: boolean },
): FieldWrite[] | null {
  const current = directory.fields.find((field) => field.id === fieldId)
  if (!current) return null
  const patch = editableFieldPatch(directory, current, draft)
  return directory.fields.map((field) => field.id === fieldId ? { ...fieldWrite(field), ...patch } : fieldWrite(field))
}

export function omitField(fields: DirectoryField[], fieldId: string): FieldWrite[] | null {
  if (!fields.some((field) => field.id === fieldId)) return null
  return fields.filter((field) => field.id !== fieldId).map(fieldWrite)
}

export function moveField(fields: DirectoryField[], activeId: string, overId: string): DirectoryField[] {
  const from = fields.findIndex((field) => field.id === activeId)
  const to = fields.findIndex((field) => field.id === overId)
  if (from < 0 || to < 0 || from === to) return fields
  const next = fields.slice()
  const [item] = next.splice(from, 1)
  if (!item) return fields
  next.splice(to, 0, item)
  return next
}

export function fieldHasStoredValues(
  records: UsageRecord[],
  fieldId: string,
  field?: Pick<DirectoryField, 'key'>,
): boolean {
  return records.some((record) => {
    if (field?.key === 'name') return (record.name ?? record.values?.[fieldId] ?? '').trim() !== ''
    if (field?.key === 'code') return (record.code ?? record.values?.[fieldId] ?? '').trim() !== ''
    return (record.values?.[fieldId] ?? '').trim() !== ''
  })
}

export function attributeDeleteBlock(
  directory: DirectoryDefinition,
  field: DirectoryField,
  records: UsageRecord[],
  usageKnown: boolean,
): DeleteBlock | null {
  if (isProtectedCatalogField(directory, field)) return 'registry'
  if (!usageKnown) return 'loading'
  if (field.key === 'title' && records.length > 0) return 'label'
  if (fieldHasStoredValues(records, field.id, field)) return 'in-use'
  return null
}
