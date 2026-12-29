import { parseDirectoryRecordRef } from '../../../entities/sample/model/catalog'
import type { DirectoryDefinition, DirectoryEntry } from '../../../entities/personnel/model/types'
import type { SampleEvent } from '../../../entities/sample/model/types'
import type { MockState } from '../db/types'
import { resolveSampleInspectionWrite, resolveSampleStageWrite, sampleInspectionLabelOf, sampleStageLabelOf } from './sample-list-directories'
import { resolveSampleTypeWrite, sampleTypeLabelOf } from './sample-type-directory'

export const UNAVAILABLE_DIRECTORY_VALUE = 'Значение удалено или недоступно'

const DIRECTORY_REF_TOKEN = /@directory:[A-Za-z0-9._:-]+/g

function looksLikeDirectoryRecordId(recordId: string): boolean {
  return recordId.startsWith('de:') || recordId.startsWith('de-')
}

function definitionOf(state: MockState, organizationId: number, directoryId: string): DirectoryDefinition | undefined {
  return (state.directoryDefinitions ?? []).find((item) => item.id === directoryId && item.organizationId === organizationId)
}

function entryLabel(definition: DirectoryDefinition, entry: DirectoryEntry): string {
  const titled = definition.fields.find((field) => field.key === 'title') ?? definition.fields.find((field) => !field.archived)
  const value = titled ? entry.values[titled.id] : ''
  return value?.trim() || UNAVAILABLE_DIRECTORY_VALUE
}

function organizationEntry(state: MockState, organizationId: number, recordId: string, directoryId?: string): DirectoryEntry | undefined {
  return (state.directoryEntries ?? []).find((entry) => (
    entry.id === recordId
    && entry.organizationId === organizationId
    && (!directoryId || entry.directoryId === directoryId)
  ))
}

export function directoryRecordHistoryLabel(
  state: MockState,
  organizationId: number,
  raw: string | undefined,
  directoryId?: string,
): string {
  if (!raw?.trim()) return ''
  const value = raw.trim()
  const recordId = parseDirectoryRecordRef(value)
  if (!recordId) return value
  const entry = organizationEntry(state, organizationId, recordId, directoryId)
  if (!entry) return UNAVAILABLE_DIRECTORY_VALUE
  const definition = definitionOf(state, organizationId, entry.directoryId)
  if (!definition) return UNAVAILABLE_DIRECTORY_VALUE
  return entryLabel(definition, entry)
}

function resolvedOrRaw(resolved: { value: string } | { error: string }, raw: string): string {
  return 'error' in resolved ? raw.trim() : resolved.value
}

export function sampleTypeIdentity(state: MockState, organizationId: number, raw?: string): string {
  if (!raw?.trim()) return ''
  return resolvedOrRaw(resolveSampleTypeWrite(state, organizationId, raw, raw), raw)
}

export function sampleStageIdentity(state: MockState, organizationId: number, raw?: string): string {
  if (!raw?.trim()) return ''
  return resolvedOrRaw(resolveSampleStageWrite(state, organizationId, raw, raw), raw)
}

export function sampleInspectionIdentity(state: MockState, organizationId: number, raw?: string): string {
  if (!raw?.trim()) return ''
  return resolvedOrRaw(resolveSampleInspectionWrite(state, organizationId, raw, raw), raw)
}

function readableLabel(label: string, stored?: string): string {
  if (!stored?.trim()) return 'не указано'
  if (label && label !== stored) return label
  if (stored.startsWith('@directory:')) return UNAVAILABLE_DIRECTORY_VALUE
  return stored
}

export function sampleTypeHistoryLabel(state: MockState, organizationId: number, raw?: string): string {
  return readableLabel(sampleTypeLabelOf(state, organizationId, raw), raw)
}

export function sampleStageHistoryLabel(state: MockState, organizationId: number, raw?: string): string {
  return readableLabel(sampleStageLabelOf(state, organizationId, raw), raw)
}

export function sampleInspectionHistoryLabel(state: MockState, organizationId: number, raw?: string): string {
  return readableLabel(sampleInspectionLabelOf(state, organizationId, raw), raw)
}

export function sampleFieldHistoryLabel(
  state: MockState,
  organizationId: number,
  fieldId: string,
  raw: string | undefined,
  directoryId?: string,
): string {
  if (fieldId === 'sampleType') return sampleTypeHistoryLabel(state, organizationId, raw)
  if (fieldId === 'stage') return sampleStageHistoryLabel(state, organizationId, raw)
  if (fieldId === 'inspection') return sampleInspectionHistoryLabel(state, organizationId, raw)
  if (!raw?.trim()) return 'не указано'
  if (directoryId && raw.startsWith('@directory:')) {
    return directoryRecordHistoryLabel(state, organizationId, raw, directoryId) || UNAVAILABLE_DIRECTORY_VALUE
  }
  return raw
}

export function displaySampleHistoryText(state: MockState, organizationId: number, text: string): string {
  return text.replace(DIRECTORY_REF_TOKEN, (token) => {
    const recordId = parseDirectoryRecordRef(token)
    if (!recordId) return token
    const entry = organizationEntry(state, organizationId, recordId)
    if (entry) return directoryRecordHistoryLabel(state, organizationId, token)
    if (looksLikeDirectoryRecordId(recordId)) return UNAVAILABLE_DIRECTORY_VALUE
    return token
  })
}

export function displaySampleHistoryEvents(state: MockState, organizationId: number, events: readonly SampleEvent[]): SampleEvent[] {
  return events.map((event) => ({ ...event, text: displaySampleHistoryText(state, organizationId, event.text) }))
}

export function registrationHistoryText(label: string, role: string): string {
  const shown = label.trim() || role
  return role === 'Запланирован отбор'
    ? shown
    : `Зарегистрировано поступление. Статус: ${shown}`
}
