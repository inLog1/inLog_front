import type { AdminPanelGroup } from '../../admin/model/types'
import { parseDirectoryRef, parseRecordRef } from '../../admin/model/constructor-refs'
import { constructorReadFieldType, describeConstructorRead, type ConstructorReadSchema } from './constructor-read'
import { constructorFillConflictsWithRegistration, resolveSampleConstructorRoot, sampleConstructorRootNodeIdResolved, type ConstructorReadBinding, type SampleConstructorRootSigns, type SampleRegistryConfig, type SampleRegistryField } from './registry-config'
import type { ConstructorSyncRecord } from './constructor-sync'
import type { ConstructorDraftRecord } from './contracts'

type Step = ConstructorReadBinding['steps'][number]
type Scope = { nodeId: number; tabId: number | null }

export type ConstructorFillAttribute = {
  registryFieldId: string
  fieldId: number
  type: SampleRegistryField['type']
  label: string
}

export type ConstructorFillLink = {
  fieldId: number
  targetKey: string
}

export type ConstructorFillSlot = {
  key: string
  nodeId: number
  tabId: number | null
  steps: Step[]
  depth: number
  links: ConstructorFillLink[]
  attributes: ConstructorFillAttribute[]
  extraFieldIds: number[]
}

export type ConstructorFillChoice = {
  mode: 'existing' | 'create'
  recordId?: number
  values: Record<string, string>
}

export type ConstructorFillState = Record<string, ConstructorFillChoice>

const tabId = (field: AdminPanelGroup) => field.structure_element || null
const scopeFields = (schema: ConstructorReadSchema, scope: Scope) =>
  schema.fields.filter(field => field.group === scope.nodeId && tabId(field) === scope.tabId)
const isIdentifier = (field: AdminPanelGroup) => field.name_en.toLowerCase() === 'identifier'
const isRelation = (field: AdminPanelGroup) => Boolean(field.relation_target_id ?? field.demo_relation_target_id ?? field.relation_target_ids?.length)
const originRef = (value: string) => {
  const match = /^@record:(-?[1-9]\d*)$/.exec(value)
  return match && Number.isSafeInteger(Number(match[1])) ? Number(match[1]) : parseRecordRef(value)
}

export function constructorFillEnabled(field: SampleRegistryField): boolean {
  return Boolean(field.constructorRead && field.constructorFill !== false && !field.archived)
}

export function constructorFillFields(config: SampleRegistryConfig): SampleRegistryField[] {
  return config.fields.filter(constructorFillEnabled)
}

export function constructorFillSlotForField(slots: ConstructorFillSlot[], field: SampleRegistryField): ConstructorFillSlot | undefined {
  if (!constructorFillEnabled(field)) return undefined
  return slots.find(slot => slot.attributes.some(item => item.registryFieldId === field.id))
}

/** Values of fill attributes for the registration form, keyed by registry field id. */
export function constructorFillRegistryValues(
  slots: ConstructorFillSlot[],
  state: ConstructorFillState,
  records: Record<number, ConstructorSyncRecord[]>,
): Record<string, string> {
  const values: Record<string, string> = {}
  for (const slot of slots) {
    const choice = state[slot.key]
    for (const attribute of slot.attributes) {
      if (choice?.mode === 'create') values[attribute.registryFieldId] = choice.values[String(attribute.fieldId)] ?? ''
      else {
        const row = (records[slot.nodeId] ?? []).find(item => item.id === choice?.recordId && item.tabId === slot.tabId)
        values[attribute.registryFieldId] = row?.values[String(attribute.fieldId)] ?? ''
      }
    }
  }
  return values
}

export function constructorFillRootSigns(schema?: ConstructorReadSchema, sampleBindingNodeIds?: number[]): SampleConstructorRootSigns | undefined {
  if (!schema && !sampleBindingNodeIds?.length) return undefined
  return { nodes: schema?.nodes, sampleBindingNodeIds }
}

export function constructorFillRootNodeId(config: SampleRegistryConfig, schema?: ConstructorReadSchema, sampleBindingNodeIds?: number[]): number | undefined {
  return sampleConstructorRootNodeIdResolved(config, constructorFillRootSigns(schema, sampleBindingNodeIds))
}

export function constructorFillRootProblem(config: SampleRegistryConfig, schema?: ConstructorReadSchema, sampleBindingNodeIds?: number[]): 'ambiguous' | 'mismatch' | 'missing' | undefined {
  const resolved = resolveSampleConstructorRoot(config, constructorFillRootSigns(schema, sampleBindingNodeIds))
  if (!resolved || resolved.status === 'ok') return undefined
  return resolved.status
}

export function constructorFillWritable(slots: ConstructorFillSlot[], state: ConstructorFillState, field: SampleRegistryField): boolean {
  const slot = constructorFillSlotForField(slots, field)
  if (!slot) return false
  if (slot.depth === 0) return true
  return (state[slot.key]?.mode ?? 'create') === 'create'
}

/** Missing selected record is not an existing read-only row. */
export function constructorFillUnselected(slots: ConstructorFillSlot[], state: ConstructorFillState, field: SampleRegistryField): boolean {
  const slot = constructorFillSlotForField(slots, field)
  if (!slot || slot.depth === 0) return false
  const choice = state[slot.key]
  return choice?.mode !== 'create' && choice?.recordId == null
}

export function constructorFillNeedsSetup(config: SampleRegistryConfig, schema?: ConstructorReadSchema, sampleBindingNodeIds?: number[]): boolean {
  return constructorFillFields(config).length > 0 && !config.constructorRegistration && !constructorFillRootNodeId(config, schema, sampleBindingNodeIds)
}

/** Manual registration writes fill attributes into the draft of a new related record. Existing records stay unchanged. */
export function constructorFillEditRegistryField(
  slots: ConstructorFillSlot[],
  state: ConstructorFillState,
  field: SampleRegistryField,
  value: string,
  records: Record<number, ConstructorSyncRecord[]>,
): ConstructorFillState {
  const slot = constructorFillSlotForField(slots, field)
  if (!slot || !field.constructorRead) return state
  const drafts = constructorFillDraftIds(slots)
  const current = state[slot.key] ?? { mode: 'create' as const, recordId: drafts[slot.key], values: {} }
  if (current.mode !== 'create' && slot.depth > 0) return state
  return constructorFillReplaceChoice(slots, state, slot.key, {
    mode: 'create',
    recordId: current.recordId ?? drafts[slot.key],
    values: { ...current.values, [String(field.constructorRead.fieldId)]: value },
  }, records)
}

export function constructorPathKey(rootNodeId: number, steps: Step[]): string {
  return [rootNodeId, ...steps.map(step => step.fieldId + ':' + step.targetNodeId + ':' + (step.targetTabId ?? 0))].join('/')
}

function slotScope(rootNodeId: number, steps: Step[]): Scope {
  const last = steps.at(-1)
  return last ? { nodeId: last.targetNodeId, tabId: last.targetTabId } : { nodeId: rootNodeId, tabId: null }
}

function requiredExtraFields(schema: ConstructorReadSchema, scope: Scope, connected: Set<number>, linkIds: Set<number>): number[] {
  const node = schema.nodes.find(item => item.id === scope.nodeId)
  const requiredRelations = new Set(node?.required_relation_field_ids ?? [])
  return scopeFields(schema, scope).flatMap(field => {
    if (isIdentifier(field) || connected.has(field.id) || linkIds.has(field.id)) return []
    if (isRelation(field)) return requiredRelations.has(field.id) ? [field.id] : []
    return []
  })
}

/** Unique path prefixes of fill bindings. Shared prefixes keep one slot even if field order differs. */
export function constructorFillSlots(schema: ConstructorReadSchema, config: SampleRegistryConfig): ConstructorFillSlot[] {
  const fields = constructorFillFields(config)
  if (!fields.length || constructorFillConflictsWithRegistration(config)) return []
  const rootNodeId = constructorFillRootNodeId(config, schema)
  if (!rootNodeId || fields.some(field => field.constructorRead!.rootNodeId !== rootNodeId)) return []
  if (!schema.nodes.some(node => node.id === rootNodeId)) return []
  const slots = new Map<string, ConstructorFillSlot>()
  const ensure = (steps: Step[]) => {
    const key = constructorPathKey(rootNodeId, steps)
    const current = slots.get(key)
    if (current) return current
    const scope = slotScope(rootNodeId, steps)
    const created: ConstructorFillSlot = { key, nodeId: scope.nodeId, tabId: scope.tabId, steps, depth: steps.length, links: [], attributes: [], extraFieldIds: [] }
    slots.set(key, created)
    return created
  }
  ensure([])
  for (const field of fields) {
    const binding = field.constructorRead!
    const source = describeConstructorRead(schema, binding)
    if (!source) continue
    for (let index = 0; index <= binding.steps.length; index++) ensure(binding.steps.slice(0, index))
    const slot = ensure(binding.steps)
    if (!slot.attributes.some(item => item.fieldId === binding.fieldId)) {
      slot.attributes.push({ registryFieldId: field.id, fieldId: binding.fieldId, type: field.type, label: field.label })
    }
    for (let index = 0; index < binding.steps.length; index++) {
      const parent = ensure(binding.steps.slice(0, index))
      const step = binding.steps[index]
      const targetKey = constructorPathKey(rootNodeId, binding.steps.slice(0, index + 1))
      if (!parent.links.some(link => link.fieldId === step.fieldId && link.targetKey === targetKey)) {
        parent.links.push({ fieldId: step.fieldId, targetKey })
      }
    }
  }
  for (const slot of slots.values()) {
    const connected = new Set(slot.attributes.map(item => item.fieldId))
    slot.extraFieldIds = requiredExtraFields(schema, { nodeId: slot.nodeId, tabId: slot.tabId }, connected, new Set(slot.links.map(link => link.fieldId)))
    if (!slot.attributes.length && !slot.extraFieldIds.length) {
      const fallback = scopeFields(schema, { nodeId: slot.nodeId, tabId: slot.tabId }).find(field => !isIdentifier(field) && !isRelation(field) && constructorReadFieldType(field))
      if (fallback) slot.extraFieldIds = [fallback.id]
    }
  }
  return [...slots.values()].sort((left, right) => right.depth - left.depth || left.key.localeCompare(right.key))
}

export function constructorFillSlotLabel(schema: ConstructorReadSchema, slot: ConstructorFillSlot): string {
  const node = schema.nodes.find(item => item.id === slot.nodeId)
  const tab = node?.pre_made_structure_elements?.find(item => item.id === slot.tabId)
  return (node?.name_ru || node?.name_en || String(slot.nodeId)) + (tab ? ' / ' + tab.name_ru : '')
}

export function constructorFillRecordLabel(schema: ConstructorReadSchema, slot: ConstructorFillSlot, row: ConstructorSyncRecord, directoryLabel: (directoryId: string, entryId: string) => string | undefined): string {
  if (row.label) return row.label
  for (const field of scopeFields(schema, { nodeId: slot.nodeId, tabId: slot.tabId })) {
    if (isRelation(field) || isIdentifier(field)) continue
    const raw = row.values[String(field.id)] ?? ''
    const directoryId = field.directory_id ?? field.demo_directory_id
    const entryId = parseDirectoryRef(raw)
    const value = entryId ? (directoryId ? directoryLabel(directoryId, entryId) ?? '' : '') : raw
    if (value) return value
  }
  return '#' + row.id
}

function parentIds(slot: ConstructorFillSlot, state: ConstructorFillState): Record<string, number | undefined> {
  return Object.fromEntries(slot.links.map(link => [link.targetKey, state[link.targetKey]?.recordId]))
}

export function constructorFillCompatibleRecords(
  slot: ConstructorFillSlot,
  records: ConstructorSyncRecord[],
  state: ConstructorFillState,
): ConstructorSyncRecord[] {
  return records.filter(row => row.tabId === slot.tabId && slot.links.every(link => {
    const parentId = state[link.targetKey]?.recordId
    if (parentId == null) return false
    return originRef(row.values[String(link.fieldId)] ?? '') === parentId
  }))
}

export function constructorFillReplaceChoice(
  slots: ConstructorFillSlot[],
  state: ConstructorFillState,
  key: string,
  choice: ConstructorFillChoice,
  records: Record<number, ConstructorSyncRecord[]>,
): ConstructorFillState {
  let next: ConstructorFillState = { ...state, [key]: choice }
  const drafts = constructorFillDraftIds(slots)
  for (let pass = 0; pass < slots.length; pass++) {
    for (const slot of slots) {
      if (slot.key === key) continue
      const current = next[slot.key]
      if (!current) continue
      if (slot.links.some(link => next[link.targetKey]?.recordId == null)) {
        next = { ...next, [slot.key]: current.mode === 'create'
          ? { mode: 'create', recordId: current.recordId ?? drafts[slot.key], values: current.values }
          : { mode: 'existing', values: {} } }
        continue
      }
      if (current.mode === 'existing' && current.recordId != null) {
        const compatible = constructorFillCompatibleRecords(slot, records[slot.nodeId] ?? [], next)
        if (!compatible.some(row => row.id === current.recordId)) next = { ...next, [slot.key]: { mode: 'existing', values: {} } }
      }
    }
  }
  return next
}

export function constructorFillSuggestMatches(
  slot: ConstructorFillSlot,
  records: ConstructorSyncRecord[],
  state: ConstructorFillState,
): ConstructorSyncRecord[] {
  const choice = state[slot.key]
  if (!choice || choice.mode !== 'create') return []
  const identity = [...slot.attributes.map(item => String(item.fieldId)), ...slot.extraFieldIds.map(String)]
  const filled = identity.filter(id => (choice.values[id] ?? '').trim())
  if (!filled.length) return []
  return constructorFillCompatibleRecords(slot, records, state).filter(row => filled.every(id => (row.values[id] ?? '') === (choice.values[id] ?? '')))
}

function choiceRecordId(choice: ConstructorFillChoice | undefined): number | undefined {
  return choice?.recordId
}

export function constructorFillMissing(schema: ConstructorReadSchema, slots: ConstructorFillSlot[], state: ConstructorFillState): string | undefined {
  for (const slot of slots) {
    const choice = state[slot.key]
    if (!choice?.recordId) return slot.key
    if (slot.links.some(link => state[link.targetKey]?.recordId == null)) return slot.key
    if (choice.mode === 'create') {
      const needed = [...slot.attributes.map(item => item.fieldId), ...slot.extraFieldIds]
      if (needed.some(id => !(choice.values[String(id)] ?? '').trim())) return slot.key
      const node = schema.nodes.find(item => item.id === slot.nodeId)
      if ((node?.required_relation_field_ids ?? []).some(id => slot.tabId == null && !slot.links.some(link => link.fieldId === id) && !(choice.values[String(id)] ?? '').trim())) return slot.key
    }
  }
  return undefined
}

/** Batch registration reuses an existing production chain and creates a new root per sample. */
export function buildBatchConstructorFillOrigin(
  schema: ConstructorReadSchema,
  config: SampleRegistryConfig,
  state: ConstructorFillState,
): { nodeId: number; recordId: number; values: Record<string, string>; draftRecords: ConstructorDraftRecord[]; fromSchema: true; fill: true; fillSelection: Record<string, number> } {
  const slots = constructorFillSlots(schema, config)
  const root = slots.find(slot => slot.depth === 0)
  if (!root) throw new Error('constructor-fill-root')
  for (const slot of slots) {
    if (slot.depth === 0) continue
    if (state[slot.key]?.mode !== 'existing' || state[slot.key]?.recordId == null) throw new Error('constructor-fill-incomplete')
  }
  const next: ConstructorFillState = {
    ...state,
    [root.key]: { mode: 'create', recordId: state[root.key]?.recordId ?? constructorFillDraftIds(slots)[root.key], values: { ...(state[root.key]?.values ?? {}) } },
  }
  const origin = buildConstructorFillOrigin(schema, config, Object.fromEntries(slots.map(slot => {
    if (slot.depth === 0) {
      const values = { ...(next[root.key]?.values ?? {}) }
      for (const attribute of [...slot.attributes.map(item => item.fieldId), ...slot.extraFieldIds]) {
        if (!(values[String(attribute)] ?? '').trim()) values[String(attribute)] = ' '
      }
      return [slot.key, { mode: 'create' as const, recordId: next[root.key]!.recordId, values }]
    }
    return [slot.key, next[slot.key]!]
  })))
  const rootDraft = origin.draftRecords.find(draft => draft.id === origin.recordId)
  if (rootDraft) {
    for (const [key, value] of Object.entries(rootDraft.values)) {
      if (value === ' ') rootDraft.values[key] = ''
    }
  }
  for (const [key, value] of Object.entries(origin.values)) {
    if (value === ' ') origin.values[key] = ''
  }
  return origin
}

/** Drafts stay local until registration. Existing IDs are reused; new rows get negative IDs. */
export function buildConstructorFillOrigin(
  schema: ConstructorReadSchema,
  config: SampleRegistryConfig,
  state: ConstructorFillState,
): { nodeId: number; recordId: number; values: Record<string, string>; draftRecords: ConstructorDraftRecord[]; fromSchema: true; fill: true; fillSelection: Record<string, number> } {
  const slots = constructorFillSlots(schema, config)
  const missing = constructorFillMissing(schema, slots, state)
  if (missing) throw new Error('constructor-fill-incomplete')
  const root = slots.find(slot => slot.depth === 0)
  if (!root) throw new Error('constructor-fill-root')
  const ids = new Map<string, number>()
  let nextDraft = -1
  for (const slot of slots) {
    const choice = state[slot.key]!
    if (choice.mode === 'existing') ids.set(slot.key, choice.recordId!)
    else ids.set(slot.key, choice.recordId ?? nextDraft--)
  }
  const draftRecords: ConstructorDraftRecord[] = []
  for (const slot of [...slots].sort((left, right) => right.depth - left.depth)) {
    const choice = state[slot.key]!
    if (choice.mode !== 'create') continue
    const values: Record<string, string> = { ...choice.values }
    for (const link of slot.links) values[String(link.fieldId)] = '@record:' + ids.get(link.targetKey)
    draftRecords.push({ id: ids.get(slot.key)!, nodeId: slot.nodeId, tabId: slot.tabId ?? undefined, values })
  }
  const rootId = ids.get(root.key)!
  const rootDraft = draftRecords.find(draft => draft.id === rootId)
  const values = rootDraft?.values ?? Object.fromEntries(root.links.map(link => [String(link.fieldId), '@record:' + ids.get(link.targetKey)]))
  const fillSelection = Object.fromEntries([...ids.entries()].filter(([, id]) => id > 0))
  return { nodeId: root.nodeId, recordId: rootId, values, draftRecords, fromSchema: true, fill: true, fillSelection }
}

export function constructorFillDraftIds(slots: ConstructorFillSlot[]): Record<string, number> {
  const ordered = [...slots].sort((left, right) => left.depth - right.depth || left.key.localeCompare(right.key))
  return Object.fromEntries(ordered.map((slot, index) => [slot.key, -index - 1]))
}

export function emptyConstructorFillState(slots: ConstructorFillSlot[], options?: { canCreate?: boolean }): ConstructorFillState {
  const drafts = constructorFillDraftIds(slots)
  const canCreate = options?.canCreate !== false
  return Object.fromEntries(slots.map(slot => [slot.key, slot.depth === 0 || canCreate
    ? { mode: 'create' as const, recordId: drafts[slot.key], values: {} }
    : { mode: 'existing' as const, values: {} }]))
}

/** Prefills a subsample form from the parent binding: new root draft, inherited production records by ID. */
export function constructorFillInheritedState(
  slots: ConstructorFillSlot[],
  binding: { nodeId: number; recordId: number },
  records: Record<number, ConstructorSyncRecord[]>,
): ConstructorFillState | undefined {
  const root = slots.find(slot => slot.depth === 0)
  if (!root || root.nodeId !== binding.nodeId) return undefined
  const recordAt = (nodeId: number, tabId: number | null, id: number) =>
    (records[nodeId] ?? []).find(row => row.id === id && row.tabId === tabId)
  const rootRow = recordAt(binding.nodeId, null, binding.recordId)
  if (!rootRow) return undefined
  const drafts = constructorFillDraftIds(slots)
  const next: ConstructorFillState = {
    [root.key]: { mode: 'create', recordId: drafts[root.key], values: { ...rootRow.values } },
  }
  for (const slot of slots) {
    if (slot.depth === 0) continue
    let row: ConstructorSyncRecord | undefined = rootRow
    for (const step of slot.steps) {
      const id = originRef(row?.values[String(step.fieldId)] ?? '')
      row = id == null ? undefined : recordAt(step.targetNodeId, step.targetTabId, id)
    }
    if (!row) return undefined
    next[slot.key] = { mode: 'existing', recordId: row.id, values: {} }
  }
  return next
}

export function assignConstructorFillRecord(slots: ConstructorFillSlot[], state: ConstructorFillState, key: string, recordId: number | undefined, records: Record<number, ConstructorSyncRecord[]>): ConstructorFillState {
  const current = state[key] ?? { mode: 'existing', values: {} }
  return constructorFillReplaceChoice(slots, state, key, { ...current, mode: 'existing', recordId, values: current.values }, records)
}

export { parentIds as constructorFillParentIds, choiceRecordId as constructorFillChoiceId }
