import { directoryRef, parseDirectoryRef } from '../../../entities/admin/model/constructor-refs'
import { directorySemanticKey } from '../../../entities/admin/model/constructor-rule-keys'
import { directoryFieldId, directoryId } from '../../../entities/personnel/model/template'
import type { DirectoryDefinition, DirectoryEntry } from '../../../entities/personnel/model/types'
import type { MockConstructorField, MockState } from '../db/types'

export function legacyDropdownKey(fieldId: number): string {
  return `constructor-field-${fieldId}`
}

function slug(value: string, index: number): string {
  const base = value.trim().toLowerCase()
    .replace(/[^a-z0-9\u0400-\u04ff]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
  return base || `value-${index + 1}`
}

function uniqueEntryId(entries: DirectoryEntry[], preferred: string): string {
  let id = preferred
  let suffix = 2
  while (entries.some((entry) => entry.id === id)) {
    id = `${preferred}-${suffix}`
    suffix += 1
  }
  return id
}

/**
 * Copies each legacy dropdown into a constructor directory and rewrites saved labels into entry refs.
 * A field that already has directoryId is left untouched, so a second run does not create another directory.
 */
export function migrateLegacyDropdownFields(state: MockState, organizationId?: number): MockState {
  const candidates = state.constructorFields.filter((field) =>
    field.type === 'dropdown'
    && !field.directoryId
    && (organizationId == null || field.organizationId === organizationId),
  )
  if (candidates.length === 0) return state

  const definitions = [...state.directoryDefinitions]
  const entries = [...state.directoryEntries]
  const records = state.constructorRecords.map((record) => ({
    ...record,
    values: record.values.map((value) => ({ ...value })),
  }))
  const fields = state.constructorFields.map((field) => ({ ...field }))
  let changed = false

  for (const field of candidates) {
    const labels: string[] = []
    const push = (raw: string) => {
      const label = raw.trim()
      if (!label || parseDirectoryRef(label) || labels.includes(label)) return
      labels.push(label)
    }
    for (const choice of field.dropdownChoices) push(choice)
    for (const record of records) {
      if (record.organizationId !== field.organizationId) continue
      for (const value of record.values) {
        if (value.fieldId === field.id) push(value.value)
      }
    }
    if (labels.length === 0) continue

    const key = legacyDropdownKey(field.id)
    let definition = definitions.find((item) => item.organizationId === field.organizationId && item.key === key)
    if (!definition) {
      const titleId = directoryFieldId(field.organizationId, key, 'title')
      definition = {
        id: directoryId(field.organizationId, key),
        organizationId: field.organizationId,
        key,
        title: field.nameRu || field.nameEn || key,
        description: '',
        revision: 1,
        source: { type: 'manual' },
        sections: ['constructor'],
        archived: false,
        fields: [{
          id: titleId,
          key: 'title',
          label: 'Название',
          type: 'text',
          required: true,
          archived: false,
        }],
      } satisfies DirectoryDefinition
      definitions.push(definition)
      changed = true
    }
    const titleField = definition.fields.find((item) => item.key === 'title') ?? definition.fields[0]
    const labelToEntry = new Map<string, string>()
    for (const entry of entries) {
      if (entry.directoryId !== definition.id || entry.organizationId !== field.organizationId) continue
      const label = titleField ? entry.values[titleField.id] : ''
      if (label) labelToEntry.set(label, entry.id)
    }
    labels.forEach((label, index) => {
      if (labelToEntry.has(label) || !titleField) return
      const row: DirectoryEntry = {
        id: uniqueEntryId(entries, `de:${field.organizationId}:${key}:${slug(label, index)}`),
        organizationId: field.organizationId,
        directoryId: definition.id,
        values: { [titleField.id]: label },
        revision: 1,
        archived: false,
        semanticKey: directorySemanticKey(label),
      }
      entries.push(row)
      labelToEntry.set(label, row.id)
      changed = true
    })
    for (const record of records) {
      if (record.organizationId !== field.organizationId) continue
      for (const value of record.values) {
        if (value.fieldId !== field.id || parseDirectoryRef(value.value)) continue
        const entryId = labelToEntry.get(value.value.trim())
        if (!entryId) continue
        value.value = directoryRef(entryId)
        changed = true
      }
    }
    const stored = fields.find((item) => item.id === field.id)
    if (stored && stored.directoryId !== definition.id) {
      stored.directoryId = definition.id
      stored.legacyMigrationKey = `legacy-dropdown:${field.id}`
      changed = true
    }
  }

  if (!changed) return state
  return {
    ...state,
    directoryDefinitions: definitions,
    directoryEntries: entries,
    constructorFields: fields,
    constructorRecords: records,
  }
}

export function fieldStillOnLegacyList(field: MockConstructorField): boolean {
  return field.type === 'dropdown' && !field.directoryId && field.dropdownChoices.length > 0
}
