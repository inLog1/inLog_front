import { can } from '../../../entities/access/model/grants'
import { changedTabLinkError, tabTargetAllowed, type TabLinkNode, type TabLinkTab } from '../../../entities/admin/model/constructor-tab-links'
import { isDecimalText, parseDirectoryRef, parseRecordRef, dependentRecordIds, deletionToken } from '../../../entities/admin/model/constructor-refs'
import { ruleMatchesDirectoryValue } from '../../../entities/admin/model/constructor-rule-keys'
import { directoryBelongsToSection } from '../../../entities/personnel/model/directory-sections'
import { principal, toSnapshot, type FlowResult } from '../auth/flow'
import type {
  ConstructorFieldType,
  MockConstructorField,
  MockConstructorNode,
  MockConstructorRecord,
  MockConstructorTab,
  MockState,
} from '../db/types'

const FIELD_TYPES: readonly ConstructorFieldType[] = ['string', 'integer', 'decimal', 'date', 'file', 'dropdown']

const DEPENDENT_DETAIL = 'Linked nodes, tabs, fields, or records still exist. Remove them first. Nothing was deleted.'
const TYPE_DETAIL = 'This field already has saved values. The type was not changed, and the values were kept.'
const CHOICE_DETAIL = 'A saved value still uses a dropdown choice that would disappear. The choices were not changed.'
const RELATION_DETAIL = 'A related id does not belong to this organization. Nothing was saved.'
const TAB_LINK_NODE = 'Choose another tab of this node, a tab on the parent node, or a tab on a linked node. Nothing was saved.'
const TAB_LINK_CONFLICT = 'Связанные вкладки потеряют допустимый путь. Сначала исправьте связи вкладок. Структура не изменена.'
const RELATION_IN_USE = 'Сначала очистите значения этой связи и уберите её из правил и шаблонов отчёта. Поле не удалено.'
const TAB_LINK_CYCLE = 'These tab links would form a cycle. Nothing was saved.'

function done(state: MockState, status: number, body: unknown): FlowResult {
  return { state, status, body }
}

function problem(state: MockState, status: number, code: string, detail?: string): FlowResult {
  return done(state, status, detail ? { code, detail } : { code })
}

const WORKING_SCHEMA_READERS = [
  ['samples', 'read'],
  ['requests', 'read'],
  ['reports', 'read'],
] as const

function organizationScope(organization: { id: number; corporationId: number }) {
  return {
    type: 'organization' as const,
    organizationId: organization.id,
    corporationId: organization.corporationId,
  }
}

/** Working sections may read the schema. Opening the constructor still needs constructor.schema.read. */
function canReadSchemaForWork(
  state: MockState,
  userId: number,
  organization: { id: number; corporationId: number },
): boolean {
  const snapshot = toSnapshot(state)
  const scope = organizationScope(organization)
  if (can(snapshot, userId, 'constructor.schema', 'read', scope)) return true
  return WORKING_SCHEMA_READERS.some(([resource, action]) => can(snapshot, userId, resource, action, scope))
}

function canReadRecordsForWork(
  state: MockState,
  userId: number,
  organization: { id: number; corporationId: number },
): boolean {
  const snapshot = toSnapshot(state)
  const scope = organizationScope(organization)
  if (can(snapshot, userId, 'constructor.records', 'read', scope)) return true
  if (can(snapshot, userId, 'reports', 'generate', scope)) return true
  return WORKING_SCHEMA_READERS.some(([resource, action]) => can(snapshot, userId, resource, action, scope))
}

function gate(
  state: MockState,
  token: string | null,
  organizationId: number,
  resource: 'constructor.schema' | 'constructor.records',
  action: 'read' | 'create' | 'update' | 'delete',
) {
  const who = principal(state, token)
  if (!who.ok) return who
  const organization = state.organizations.find((item) => item.id === organizationId)
  if (!organization || organization.corporationId !== state.corporation.id) {
    return { ok: false as const, result: done(state, 404, { code: 'not_found' }) }
  }
  const allowed = action === 'read'
    ? (resource === 'constructor.schema'
      ? canReadSchemaForWork(state, who.user.id, organization)
      : canReadRecordsForWork(state, who.user.id, organization))
    : can(toSnapshot(state), who.user.id, resource, action, organizationScope(organization))
  if (!allowed) return { ok: false as const, result: done(state, 403, { code: 'forbidden' }) }
  return { ok: true as const, user: who.user }
}

function nextId(ids: number[]): number {
  return ids.reduce((max, id) => Math.max(max, id), 0) + 1
}

function text(value: unknown): string | null {
  return typeof value === 'string' ? value.trim() : null
}

function positive(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null
}

function namesOf(body: Record<string, unknown>, state: MockState): { nameEn: string; nameRu: string } | FlowResult {
  const nameEn = text(body.name_en)
  const nameRu = text(body.name_ru)
  if (nameEn == null || nameRu == null || (nameEn === '' && nameRu === '')) {
    return problem(state, 400, 'invalid_name', 'A node, tab, or field needs a name. Nothing was saved.')
  }
  return { nameEn, nameRu }
}

function organizationMismatch(body: Record<string, unknown>, organizationId: number, state: MockState): FlowResult | null {
  for (const key of ['organization', 'organizationId'] as const) {
    if (!(key in body) || body[key] == null || body[key] === '' || body[key] === 0) continue
    if (body[key] !== organizationId) return problem(state, 400, 'invalid_relation', RELATION_DETAIL)
  }
  return null
}

function nodeIn(state: MockState, organizationId: number, id: number): MockConstructorNode | null {
  return state.constructorNodes.find((node) => node.id === id && node.organizationId === organizationId) ?? null
}

function tabIn(state: MockState, organizationId: number, id: number): MockConstructorTab | null {
  return state.constructorTabs.find((tab) => tab.id === id && tab.organizationId === organizationId) ?? null
}

function fieldIn(state: MockState, organizationId: number, id: number): MockConstructorField | null {
  return state.constructorFields.find((field) => field.id === id && field.organizationId === organizationId) ?? null
}

function idList(value: unknown): number[] | null {
  if (value == null) return []
  if (!Array.isArray(value)) return null
  const ids: number[] = []
  for (const item of value) {
    const id = positive(item)
    if (id == null) return null
    if (!ids.includes(id)) ids.push(id)
  }
  return ids
}

function parentCycle(state: MockState, organizationId: number, nodeId: number, parentId: number | null): boolean {
  let cursor = parentId
  const seen = new Set<number>()
  while (cursor != null) {
    if (cursor === nodeId || seen.has(cursor)) return true
    seen.add(cursor)
    cursor = nodeIn(state, organizationId, cursor)?.parentId ?? null
  }
  return false
}

function isDescendant(state: MockState, organizationId: number, candidateId: number, ancestorId: number): boolean {
  let cursor = nodeIn(state, organizationId, candidateId)?.parentId ?? null
  const seen = new Set<number>()
  while (cursor != null) {
    if (cursor === ancestorId) return true
    if (seen.has(cursor)) return false
    seen.add(cursor)
    cursor = nodeIn(state, organizationId, cursor)?.parentId ?? null
  }
  return false
}

function brokenTabLinkKeys(state: MockState, organizationId: number): Set<string> {
  const nodes = linkNodes(state, organizationId)
  const tabs = linkTabs(state, organizationId)
  const tabsById = new Map(tabs.map((tab) => [tab.id, tab]))
  const nodesById = new Map(nodes.map((node) => [node.id, node]))
  const broken = new Set<string>()
  for (const tab of tabs) {
    const owner = nodesById.get(tab.nodeId)
    if (!owner) continue
    for (const relatedId of tab.relatedIds) {
      const target = tabsById.get(relatedId)
      if (!target || target.id === tab.id) continue
      if (!tabTargetAllowed(owner, target.nodeId, nodes)) broken.add(`${tab.id}:${relatedId}`)
    }
  }
  return broken
}

function reportBehaviorProfile(state: MockState, node: MockConstructorNode): 'steel' | 'oil' | 'generic' {
  if (node.behaviorProfile) return node.behaviorProfile
  const setup = state.constructorSetups?.find((item) => item.organizationId === node.organizationId)
  if (setup?.templateId === 'oil-gas-core-lab' || setup?.templateId === 'core-storage-lab') return 'oil'
  return 'generic'
}

function fieldDto(field: MockConstructorField) {
  return {
    id: field.id,
    template_key: field.templateKey,
    group: field.nodeId,
    name_en: field.nameEn,
    name_ru: field.nameRu,
    structure_element: field.tabId ?? 0,
    type: field.type,
    dropdown_choices: field.dropdownChoices,
    directory_id: field.directoryId ?? null,
    relation_target_id: field.relationTargetNodeId ?? null,
    demo_relation_target_id: field.relationTargetNodeId ?? null,
    demo_relation_target_tab_id: field.relationTargetTabId ?? null,
    demo_directory_id: field.directoryId ?? null,
    relation_target_ids: field.relationTargetNodeIds?.length
      ? field.relationTargetNodeIds
      : field.relationTargetNodeId != null ? [field.relationTargetNodeId] : [],
    relation_target_tab_id: field.relationTargetTabId ?? null,
    system_relation: field.systemRelation === true,
    auto_relation: field.autoRelation === true,
    relation_match_source_field_id: field.relationMatchSourceFieldId ?? null,
    relation_match_target_field_id: field.relationMatchTargetFieldId ?? null,
    relation_match_target_field_ids: field.relationMatchTargetFieldIds?.length
      ? field.relationMatchTargetFieldIds
      : field.relationMatchTargetFieldId != null ? [field.relationMatchTargetFieldId] : [],
    parent_node: field.nodeId,
    parent_tab: field.tabId ?? undefined,
  }
}

function tabDto(state: MockState, tab: MockConstructorTab) {
  return {
    id: tab.id,
    template_key: tab.templateKey,
    group: tab.nodeId,
    name_en: tab.nameEn,
    name_ru: tab.nameRu,
    related_structure_elements: tab.relatedTabIds,
    report_tab_mode: tab.reportTabMode ?? 'paths',
    structure_element_fields: state.constructorFields
      .filter((field) => field.tabId === tab.id && field.organizationId === tab.organizationId)
      .map(fieldDto),
  }
}

function nodeDto(state: MockState, node: MockConstructorNode) {
  return {
    id: node.id,
    template_key: node.templateKey,
    name_en: node.nameEn,
    name_ru: node.nameRu,
    organization: node.organizationId,
    parent: node.parentId ?? 0,
    related_groups: node.relatedNodeIds,
    demo_report_tab_mode: node.reportMode ?? undefined,
    behavior_profile: reportBehaviorProfile(state, node),
    demo_behavior_profile: reportBehaviorProfile(state, node),
    required_relation_field_ids: node.requiredRelationFieldIds ?? [],
    ...(node.reportMode ? { report_tab_mode: node.reportMode } : {}),
    structure_element_fields: state.constructorFields
      .filter((field) => field.nodeId === node.id && field.organizationId === node.organizationId && field.tabId == null)
      .map(fieldDto),
    pre_made_structure_elements: state.constructorTabs
      .filter((tab) => tab.nodeId === node.id && tab.organizationId === node.organizationId)
      .map((tab) => tabDto(state, tab)),
  }
}

function linkNodes(state: MockState, organizationId: number): TabLinkNode[] {
  return state.constructorNodes
    .filter((node) => node.organizationId === organizationId)
    .map((node) => ({
      id: node.id,
      parentId: node.parentId,
      relatedIds: node.relatedNodeIds,
      organizationId: node.organizationId,
    }))
}

function linkTabs(state: MockState, organizationId: number): TabLinkTab[] {
  return state.constructorTabs
    .filter((tab) => tab.organizationId === organizationId)
    .map((tab) => ({
      id: tab.id,
      nodeId: tab.nodeId,
      relatedIds: tab.relatedTabIds,
    }))
}

function rejectTabLinks(previous: MockState, next: MockState, organizationId: number): FlowResult | null {
  const error = changedTabLinkError(linkNodes(next, organizationId), linkTabs(previous, organizationId), linkTabs(next, organizationId))
  if (error === 'cycle') return problem(previous, 400, 'invalid_relation', TAB_LINK_CYCLE)
  if (error === 'outside') return problem(previous, 400, 'invalid_relation', TAB_LINK_NODE)
  return null
}

function relatedNodes(state: MockState, organizationId: number, ids: number[], selfId?: number): number[] | null {
  if (selfId != null && ids.includes(selfId)) return null
  for (const id of ids) {
    if (!nodeIn(state, organizationId, id)) return null
  }
  return ids
}

function nodeHasDependents(state: MockState, node: MockConstructorNode): boolean {
  return state.constructorNodes.some((item) => item.parentId === node.id && item.organizationId === node.organizationId)
    || state.constructorTabs.some((tab) => tab.nodeId === node.id)
    || state.constructorFields.some((field) => field.nodeId === node.id)
    || state.constructorRecords.some((record) => record.nodeId === node.id)
}

function tabHasDependents(state: MockState, tab: MockConstructorTab): boolean {
  return state.constructorFields.some((field) => field.tabId === tab.id)
    || state.constructorRecords.some((record) => record.tabId === tab.id)
    || state.constructorTabs.some((item) => item.id !== tab.id && item.relatedTabIds.includes(tab.id))
}

function fieldHasValues(state: MockState, fieldId: number): boolean {
  return state.constructorRecords.some((record) => record.values.some((value) => value.fieldId === fieldId))
}

function autoFieldInUse(state: MockState, field: MockConstructorField): boolean {
  const usedValue = state.constructorRecords.some((record) => record.values.some((value) =>
    value.fieldId === field.id && value.value !== ''))
  if (usedValue) return true
  if (state.constructorFields.some((other) => other.id !== field.id && (
    other.relationMatchSourceFieldId === field.id
    || other.relationMatchTargetFieldId === field.id
    || (other.relationMatchTargetFieldIds ?? []).includes(field.id)
    || other.requiredWhenFieldId === field.id
    || other.forbiddenWhenFieldId === field.id
    || other.uniqueRootFieldId === field.id
  ))) return true
  return (state.reportTemplates ?? []).some((template) =>
    template.organizationId === field.organizationId && template.fieldIds.includes(field.id))
}

export function listNodes(state: MockState, token: string | null, organizationId: number): FlowResult {
  const access = gate(state, token, organizationId, 'constructor.schema', 'read')
  if (!access.ok) return access.result
  const nodes = state.constructorNodes
    .filter((node) => node.organizationId === organizationId)
    .map((node) => nodeDto(state, node))
  return done(state, 200, nodes)
}

export function readNode(state: MockState, token: string | null, organizationId: number, nodeId: number): FlowResult {
  const access = gate(state, token, organizationId, 'constructor.schema', 'read')
  if (!access.ok) return access.result
  const node = nodeIn(state, organizationId, nodeId)
  if (!node) return done(state, 404, { code: 'not_found' })
  return done(state, 200, nodeDto(state, node))
}

export function createNode(state: MockState, token: string | null, organizationId: number, body: Record<string, unknown>): FlowResult {
  const access = gate(state, token, organizationId, 'constructor.schema', 'create')
  if (!access.ok) return access.result
  const mismatch = organizationMismatch(body, organizationId, state)
  if (mismatch) return mismatch
  const names = namesOf(body, state)
  if ('status' in names) return names
  const parentRaw = body.parent
  const parentId = parentRaw == null || parentRaw === '' || parentRaw === 0 ? null : positive(parentRaw)
  if (parentRaw != null && parentRaw !== '' && parentRaw !== 0 && parentId == null) {
    return problem(state, 400, 'invalid_relation', RELATION_DETAIL)
  }
  if (parentId != null && !nodeIn(state, organizationId, parentId)) {
    return problem(state, 400, 'invalid_relation', RELATION_DETAIL)
  }
  const related = idList(body.related_groups)
  if (!related || !relatedNodes(state, organizationId, related)) {
    return problem(state, 400, 'invalid_relation', RELATION_DETAIL)
  }
  const node: MockConstructorNode = {
    id: nextId(state.constructorNodes.map((item) => item.id)),
    organizationId,
    parentId,
    nameEn: names.nameEn,
    nameRu: names.nameRu,
    relatedNodeIds: related,
    behaviorProfile: 'generic',
  }
  const next: MockState = { ...state, constructorNodes: [...state.constructorNodes, node] }
  return done(next, 201, nodeDto(next, node))
}

export function updateNode(
  state: MockState,
  token: string | null,
  organizationId: number,
  nodeId: number,
  body: Record<string, unknown>,
): FlowResult {
  const access = gate(state, token, organizationId, 'constructor.schema', 'update')
  if (!access.ok) return access.result
  const mismatch = organizationMismatch(body, organizationId, state)
  if (mismatch) return mismatch
  const current = nodeIn(state, organizationId, nodeId)
  if (!current) return done(state, 404, { code: 'not_found' })
  const names = namesOf(body, state)
  if ('status' in names) return names
  let parentId = current.parentId
  if ('parent' in body) {
    const parentRaw = body.parent
    parentId = parentRaw == null || parentRaw === '' || parentRaw === 0 ? null : positive(parentRaw)
    if (parentRaw != null && parentRaw !== '' && parentRaw !== 0 && parentId == null) {
      return problem(state, 400, 'invalid_relation', RELATION_DETAIL)
    }
    if (parentId != null && !nodeIn(state, organizationId, parentId)) {
      return problem(state, 400, 'invalid_relation', RELATION_DETAIL)
    }
    if (parentCycle(state, organizationId, current.id, parentId)) {
      return problem(state, 400, 'invalid_relation', RELATION_DETAIL)
    }
  }
  let related = current.relatedNodeIds
  if ('related_groups' in body) {
    const parsed = idList(body.related_groups)
    const checked = parsed ? relatedNodes(state, organizationId, parsed, current.id) : null
    if (!checked) return problem(state, 400, 'invalid_relation', RELATION_DETAIL)
    const added = checked.filter((id) => !current.relatedNodeIds.includes(id))
    if (added.some((id) => isDescendant(state, organizationId, id, current.id))) {
      return problem(state, 400, 'invalid_relation', 'A structural link cannot point at this node or its descendant. Nothing was saved.')
    }
    related = checked
  }
  let reportMode = current.reportMode
  if (body.report_tab_mode === 'paths' || body.report_tab_mode === 'columns') {
    reportMode = body.report_tab_mode
  } else if ('report_tab_mode' in body && body.report_tab_mode != null) {
    return problem(state, 400, 'invalid_report_mode', 'Choose paths or columns for the node report layout. Nothing was saved.')
  }
  let requiredRelationFieldIds = current.requiredRelationFieldIds ?? []
  if ('required_relation_field_ids' in body) {
    const ids = idList(body.required_relation_field_ids)
    const valid = ids?.every(id => state.constructorFields.some(field => field.id === id && field.organizationId === organizationId && field.nodeId === nodeId && field.tabId == null && targetNodeIds(field).length > 0))
    if (!ids || !valid) return problem(state, 400, 'invalid_relation', 'Выберите поля связей текущего узла.')
    const missing = state.constructorRecords.some(record => record.organizationId === organizationId && record.nodeId === nodeId && record.tabId == null && ids.some(id => !record.values.find(value => value.fieldId === id)?.value))
    if (missing) return problem(state, 409, 'required_relation_in_use', 'Сначала заполните связь в существующих записях.')
    requiredRelationFieldIds = ids
  }
  const node: MockConstructorNode = {
    ...current,
    nameEn: names.nameEn,
    nameRu: names.nameRu,
    parentId,
    relatedNodeIds: related,
    requiredRelationFieldIds,
    reportMode,
  }
  if (('related_groups' in body) || ('parent' in body)) {
    const preview: MockState = {
      ...state,
      constructorNodes: state.constructorNodes.map((item) => item.id === node.id ? node : item),
    }
    const before = brokenTabLinkKeys(state, organizationId)
    const after = brokenTabLinkKeys(preview, organizationId)
    for (const key of after) {
      if (!before.has(key)) return problem(state, 409, 'tab_link_conflict', TAB_LINK_CONFLICT)
    }
  }
  let fields = state.constructorFields
  if (body.sync_relation_fields === true) {
    const wanted = new Set([...related, ...(parentId ? [parentId] : [])])
    const obsolete = fields.filter(field => field.nodeId === nodeId && field.organizationId === organizationId && field.tabId == null && field.autoRelation && field.relationTargetNodeId != null && !wanted.has(field.relationTargetNodeId))
    if (obsolete.some(field => autoFieldInUse(state, field))) return problem(state, 409, 'relation_in_use', RELATION_IN_USE)
    const removed = new Set(obsolete.map(field => field.id))
    fields = fields.filter(field => !removed.has(field.id))
    node.requiredRelationFieldIds = (node.requiredRelationFieldIds ?? []).filter(id => !removed.has(id))
    let nextFieldId = nextId(fields.map(field => field.id))
    for (const id of wanted) {
      if (fields.some(field => field.nodeId === nodeId && field.organizationId === organizationId && field.tabId == null && targetNodeIds(field).includes(id))) continue
      const target = nodeIn(state, organizationId, id)
      if (!target) continue
      const label = `ID ${target.nameRu || target.nameEn}`
      const duplicate = fields.some(field => field.organizationId === organizationId && field.nodeId === nodeId && field.tabId == null && field.nameRu.toLocaleLowerCase() === label.toLocaleLowerCase())
      fields = [...fields, { id: nextFieldId++, organizationId, nodeId, tabId: null, nameEn: `Auto relation ${id}`, nameRu: duplicate ? `${label} (${id})` : label, type: 'integer', dropdownChoices: [], relationTargetNodeId: id, autoRelation: true }]
    }
  }
  const next: MockState = {
    ...state,
    constructorNodes: state.constructorNodes.map((item) => item.id === node.id ? node : item),
    constructorFields: fields,
  }
  return done(next, 200, nodeDto(next, node))
}

export function deleteNode(state: MockState, token: string | null, organizationId: number, nodeId: number): FlowResult {
  const access = gate(state, token, organizationId, 'constructor.schema', 'delete')
  if (!access.ok) return access.result
  const node = nodeIn(state, organizationId, nodeId)
  if (!node) return done(state, 404, { code: 'not_found' })
  if (nodeHasDependents(state, node)) return problem(state, 409, 'has_dependents', DEPENDENT_DETAIL)
  return done({
    ...state,
    constructorNodes: state.constructorNodes.filter((item) => item.id !== node.id),
  }, 204, null)
}

export function listTabs(state: MockState, token: string | null, organizationId: number): FlowResult {
  const access = gate(state, token, organizationId, 'constructor.schema', 'read')
  if (!access.ok) return access.result
  return done(state, 200, state.constructorTabs
    .filter((tab) => tab.organizationId === organizationId)
    .map((tab) => tabDto(state, tab)))
}

export function createTab(state: MockState, token: string | null, organizationId: number, body: Record<string, unknown>): FlowResult {
  const access = gate(state, token, organizationId, 'constructor.schema', 'create')
  if (!access.ok) return access.result
  const mismatch = organizationMismatch(body, organizationId, state)
  if (mismatch) return mismatch
  const names = namesOf(body, state)
  if ('status' in names) return names
  const nodeId = positive(body.group)
  if (nodeId == null || !nodeIn(state, organizationId, nodeId)) {
    return problem(state, 400, 'invalid_relation', RELATION_DETAIL)
  }
  const related = idList(body.related_structure_elements)
  if (!related) return problem(state, 400, 'invalid_relation', RELATION_DETAIL)
  for (const id of related) {
    const tab = tabIn(state, organizationId, id)
    if (!tab) return problem(state, 400, 'invalid_relation', RELATION_DETAIL)
  }
  const tab: MockConstructorTab = {
    id: nextId(state.constructorTabs.map((item) => item.id)),
    organizationId,
    nodeId,
    nameEn: names.nameEn,
    nameRu: names.nameRu,
    relatedTabIds: related,
    reportTabMode: body.report_tab_mode === 'columns' ? 'columns' : 'paths',
  }
  const next: MockState = { ...state, constructorTabs: [...state.constructorTabs, tab] }
  const rejected = rejectTabLinks(state, next, organizationId)
  if (rejected) return rejected
  return done(next, 201, tabDto(next, tab))
}

export function updateTabs(state: MockState, token: string | null, organizationId: number, body: Record<string, unknown>): FlowResult {
  const access = gate(state, token, organizationId, 'constructor.schema', 'update')
  if (!access.ok) return access.result
  const mismatch = organizationMismatch(body, organizationId, state)
  if (mismatch) return mismatch
  const targetId = positive(body.id)
  if (targetId == null) return problem(state, 400, 'invalid_relation', RELATION_DETAIL)
  const source = Array.isArray(body.structure_elements) && body.structure_elements.length > 0
    ? body.structure_elements
    : [body]
  const patches: Array<{ id: number; nameEn: string; nameRu: string; related: number[] | null; mode: 'paths' | 'columns' | null }> = []
  for (const item of source) {
    if (!item || typeof item !== 'object') return problem(state, 400, 'invalid_relation', RELATION_DETAIL)
    const record = item as Record<string, unknown>
    const id = positive(record.id)
    const tab = id == null ? null : tabIn(state, organizationId, id)
    if (!tab) return problem(state, 400, 'invalid_relation', RELATION_DETAIL)
    const group = positive(body.group)
    if (group != null && tab.nodeId !== group) return problem(state, 400, 'invalid_relation', RELATION_DETAIL)
    const names = namesOf(record, state)
    if ('status' in names) return names
    let related: number[] | null = null
    if ('related_structure_elements' in record) {
      const parsed = idList(record.related_structure_elements)
      if (!parsed) return problem(state, 400, 'invalid_relation', RELATION_DETAIL)
      for (const relatedId of parsed) {
        const other = tabIn(state, organizationId, relatedId)
        if (!other || other.id === tab.id) return problem(state, 400, 'invalid_relation', RELATION_DETAIL)
      }
      related = parsed
    }
    patches.push({
      id: tab.id,
      nameEn: names.nameEn,
      nameRu: names.nameRu,
      related,
      mode: record.report_tab_mode === 'columns' || record.report_tab_mode === 'paths' ? record.report_tab_mode : null,
    })
  }
  if (!patches.some((patch) => patch.id === targetId)) {
    return problem(state, 400, 'invalid_relation', RELATION_DETAIL)
  }
  const next: MockState = {
    ...state,
    constructorTabs: state.constructorTabs.map((tab) => {
      const patch = patches.find((item) => item.id === tab.id)
      if (!patch) return tab
      return {
        ...tab,
        nameEn: patch.nameEn,
        nameRu: patch.nameRu,
        relatedTabIds: patch.related ?? tab.relatedTabIds,
        reportTabMode: patch.mode ?? tab.reportTabMode,
      }
    }),
  }
  const updated = tabIn(next, organizationId, targetId)
  if (!updated) return problem(state, 400, 'invalid_relation', RELATION_DETAIL)
  const rejected = rejectTabLinks(state, next, organizationId)
  if (rejected) return rejected
  return done(next, 200, tabDto(next, updated))
}

export function deleteTab(state: MockState, token: string | null, organizationId: number, tabId: number): FlowResult {
  const access = gate(state, token, organizationId, 'constructor.schema', 'delete')
  if (!access.ok) return access.result
  const tab = tabIn(state, organizationId, tabId)
  if (!tab) return done(state, 404, { code: 'not_found' })
  if (tabHasDependents(state, tab)) return problem(state, 409, 'has_dependents', DEPENDENT_DETAIL)
  return done({
    ...state,
    constructorTabs: state.constructorTabs.filter((item) => item.id !== tab.id),
  }, 204, null)
}

export function listFields(
  state: MockState,
  token: string | null,
  organizationId: number,
  query: { group?: number | null; structureElement?: number | null },
): FlowResult {
  const access = gate(state, token, organizationId, 'constructor.schema', 'read')
  if (!access.ok) return access.result
  if (query.group != null && !nodeIn(state, organizationId, query.group)) {
    return problem(state, 400, 'invalid_relation', RELATION_DETAIL)
  }
  if (query.structureElement != null && !tabIn(state, organizationId, query.structureElement)) {
    return problem(state, 400, 'invalid_relation', RELATION_DETAIL)
  }
  const fields = state.constructorFields.filter((field) => {
    if (field.organizationId !== organizationId) return false
    if (query.group != null && field.nodeId !== query.group) return false
    if (query.structureElement != null && field.tabId !== query.structureElement) return false
    return true
  })
  return done(state, 200, fields.map(fieldDto))
}

function choicesOf(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null
  const choices: string[] = []
  for (const item of value) {
    const choice = text(item)
    if (!choice) return null
    if (!choices.includes(choice)) choices.push(choice)
  }
  return choices
}

function placement(
  state: MockState,
  organizationId: number,
  body: Record<string, unknown>,
): { nodeId: number; tabId: number | null } | FlowResult {
  const element = positive(body.structure_element)
  const group = positive(body.group)
  if ('structure_element' in body && body.structure_element != null && body.structure_element !== 0 && element == null) {
    return problem(state, 400, 'invalid_relation', RELATION_DETAIL)
  }
  if (element != null) {
    const tab = tabIn(state, organizationId, element)
    if (!tab) return problem(state, 400, 'invalid_relation', RELATION_DETAIL)
    if (group != null && group !== tab.nodeId) return problem(state, 400, 'invalid_relation', RELATION_DETAIL)
    return { nodeId: tab.nodeId, tabId: tab.id }
  }
  if (group == null || !nodeIn(state, organizationId, group)) {
    return problem(state, 400, 'invalid_relation', RELATION_DETAIL)
  }
  return { nodeId: group, tabId: null }
}

function duplicateLabel(fields: MockConstructorField[], nameEn: string, nameRu: string, ignoreId?: number): boolean {
  return fields.some((field) => {
    if (field.id === ignoreId) return false
    if (nameEn !== '' && field.nameEn === nameEn) return true
    if (nameRu !== '' && field.nameRu === nameRu) return true
    return false
  })
}

function constructorDirectory(state: MockState, organizationId: number, directoryId: string) {
  const definition = state.directoryDefinitions.find((item) => item.id === directoryId && item.organizationId === organizationId)
  if (!definition || definition.archived) return null
  if (!directoryBelongsToSection(definition, 'constructor')) return null
  return definition
}

function relationBinding(
  state: MockState,
  organizationId: number,
  body: Record<string, unknown>,
): { nodeId: number | null; tabId: number | null } | FlowResult {
  const nodeRaw = body.relation_target_id
  const tabRaw = body.relation_target_tab_id
  const nodeId = nodeRaw == null || nodeRaw === '' || nodeRaw === 0 ? null : positive(nodeRaw)
  const tabId = tabRaw == null || tabRaw === '' || tabRaw === 0 ? null : positive(tabRaw)
  if ((nodeRaw != null && nodeRaw !== '' && nodeRaw !== 0 && nodeId == null) || (tabRaw != null && tabRaw !== '' && tabRaw !== 0 && tabId == null)) {
    return problem(state, 400, 'invalid_relation', RELATION_DETAIL)
  }
  if (nodeId != null && !nodeIn(state, organizationId, nodeId)) return problem(state, 400, 'invalid_relation', RELATION_DETAIL)
  if (tabId != null) {
    const tab = tabIn(state, organizationId, tabId)
    if (!tab || (nodeId != null && tab.nodeId !== nodeId)) return problem(state, 400, 'invalid_relation', RELATION_DETAIL)
  }
  return { nodeId, tabId }
}

function matchFieldId(state: MockState, organizationId: number, value: unknown): number | null | FlowResult {
  if (value == null || value === '' || value === 0) return null
  const id = positive(value)
  if (id == null || !fieldIn(state, organizationId, id)) return problem(state, 400, 'invalid_relation', RELATION_DETAIL)
  return id
}

export function createField(state: MockState, token: string | null, organizationId: number, body: Record<string, unknown>): FlowResult {
  const access = gate(state, token, organizationId, 'constructor.schema', 'create')
  if (!access.ok) return access.result
  const mismatch = organizationMismatch(body, organizationId, state)
  if (mismatch) return mismatch
  const names = namesOf(body, state)
  if ('status' in names) return names
  if (typeof body.type !== 'string' || !FIELD_TYPES.includes(body.type as ConstructorFieldType)) {
    return problem(state, 400, 'invalid_type', 'The field type is not supported. Nothing was saved.')
  }
  const type = body.type as ConstructorFieldType
  const directoryRaw = body.directory_id
  const directoryId = typeof directoryRaw === 'string' && directoryRaw.trim() !== '' ? directoryRaw.trim() : null
  if (directoryRaw != null && directoryRaw !== '' && directoryId == null) {
    return problem(state, 400, 'invalid_relation', RELATION_DETAIL)
  }
  if (directoryId && !constructorDirectory(state, organizationId, directoryId)) {
    return problem(state, 400, 'invalid_relation', 'The directory is not an available constructor directory. Nothing was saved.')
  }
  const choices = type === 'dropdown' && !directoryId ? choicesOf(body.dropdown_choices) : []
  if (type === 'dropdown' && !directoryId && (!choices || choices.length === 0)) {
    return problem(state, 400, 'invalid_type', 'A dropdown needs a constructor directory or at least one choice. Nothing was saved.')
  }
  const relation = relationBinding(state, organizationId, body)
  if ('status' in relation) return relation
  const sourceMatch = matchFieldId(state, organizationId, body.relation_match_source_field_id)
  if (sourceMatch && typeof sourceMatch === 'object') return sourceMatch
  const targetMatch = matchFieldId(state, organizationId, body.relation_match_target_field_id)
  if (targetMatch && typeof targetMatch === 'object') return targetMatch
  const place = placement(state, organizationId, body)
  if ('status' in place) return place
  const scope = state.constructorFields.filter((field) => field.nodeId === place.nodeId && field.tabId === place.tabId)
  if (duplicateLabel(scope, names.nameEn, names.nameRu)) {
    return problem(state, 409, 'duplicate_field', 'A field with this name already exists in this table. Nothing was saved.')
  }
  const field: MockConstructorField = {
    id: nextId(state.constructorFields.map((item) => item.id)),
    organizationId,
    nodeId: place.nodeId,
    tabId: place.tabId,
    nameEn: names.nameEn,
    nameRu: names.nameRu,
    type,
    dropdownChoices: choices ?? [],
    directoryId,
    relationTargetNodeId: relation.nodeId,
    relationTargetTabId: relation.tabId,
    systemRelation: false,
    relationMatchSourceFieldId: typeof sourceMatch === 'number' ? sourceMatch : null,
    relationMatchTargetFieldId: typeof targetMatch === 'number' ? targetMatch : null,
  }
  const next: MockState = { ...state, constructorFields: [...state.constructorFields, field] }
  return done(next, 201, fieldDto(field))
}

export function updateField(
  state: MockState,
  token: string | null,
  organizationId: number,
  fieldId: number,
  body: Record<string, unknown>,
): FlowResult {
  const access = gate(state, token, organizationId, 'constructor.schema', 'update')
  if (!access.ok) return access.result
  const mismatch = organizationMismatch(body, organizationId, state)
  if (mismatch) return mismatch
  const current = fieldIn(state, organizationId, fieldId)
  if (!current) return done(state, 404, { code: 'not_found' })
  const names = namesOf(body, state)
  if ('status' in names) return names
  if (typeof body.type !== 'string' || !FIELD_TYPES.includes(body.type as ConstructorFieldType)) {
    return problem(state, 400, 'invalid_type', 'The field type is not supported. Nothing was saved.')
  }
  const type = body.type as ConstructorFieldType
  const used = fieldHasValues(state, current.id)
  if (used && type !== current.type) return problem(state, 409, 'type_change_blocked', TYPE_DETAIL)
  const directoryRaw = 'directory_id' in body ? body.directory_id : current.directoryId ?? null
  const directoryId = directoryRaw == null || directoryRaw === '' ? null : typeof directoryRaw === 'string' ? directoryRaw : null
  if (directoryRaw != null && directoryRaw !== '' && directoryId == null) {
    return problem(state, 400, 'invalid_relation', RELATION_DETAIL)
  }
  if (directoryId && !constructorDirectory(state, organizationId, directoryId)) {
    return problem(state, 400, 'invalid_relation', 'The directory is not an available constructor directory. Nothing was saved.')
  }
  const relation = 'relation_target_id' in body || 'relation_target_tab_id' in body
    ? relationBinding(state, organizationId, body)
    : { nodeId: current.relationTargetNodeId ?? null, tabId: current.relationTargetTabId ?? null }
  if ('status' in relation) return relation
  if ((nodeIn(state, organizationId, current.nodeId)?.requiredRelationFieldIds ?? []).includes(current.id) && relation.nodeId !== current.relationTargetNodeId) {
    return problem(state, 409, 'required_relation_in_use', 'Сначала отключите обязательность связи.')
  }
  if (current.systemRelation && (
    type !== current.type
    || directoryId !== (current.directoryId ?? null)
    || relation.nodeId !== (current.relationTargetNodeId ?? null)
    || relation.tabId !== (current.relationTargetTabId ?? null)
  )) {
    return problem(state, 409, 'system_field', 'This relation field is maintained by the structure. Its source was not changed.')
  }
  if (used && (directoryId !== (current.directoryId ?? null) || relation.nodeId !== (current.relationTargetNodeId ?? null))) {
    return problem(state, 409, 'source_change_blocked', 'Saved values still use the current list or relation. The source was not changed.')
  }
  let choices = current.dropdownChoices
  if (type === 'dropdown' && !directoryId) {
    const parsed = choicesOf(body.dropdown_choices ?? current.dropdownChoices)
    if (!parsed || parsed.length === 0) {
      return problem(state, 400, 'invalid_type', 'A dropdown needs a constructor directory or at least one choice. Nothing was saved.')
    }
    if (used) {
      const removed = current.dropdownChoices.filter((choice) => !parsed.includes(choice))
      const blocked = state.constructorRecords.some((record) => record.values.some((value) =>
        value.fieldId === current.id && value.value !== '' && removed.includes(value.value),
      ))
      if (blocked) return problem(state, 409, 'choice_in_use', CHOICE_DETAIL)
    }
    choices = parsed
  } else if (type !== 'dropdown') {
    choices = []
  }
  let nodeId = current.nodeId
  let tabId = current.tabId
  if ('structure_element' in body && positive(body.structure_element) != null) {
    const place = placement(state, organizationId, body)
    if ('status' in place) return place
    nodeId = place.nodeId
    tabId = place.tabId
  } else if ('group' in body) {
    const group = positive(body.group)
    if (group == null || !nodeIn(state, organizationId, group) || group !== current.nodeId) {
      return problem(state, 400, 'invalid_relation', RELATION_DETAIL)
    }
  }
  const scope = state.constructorFields.filter((field) => field.nodeId === nodeId && field.tabId === tabId)
  if (duplicateLabel(scope, names.nameEn, names.nameRu, current.id)) {
    return problem(state, 409, 'duplicate_field', 'A field with this name already exists in this table. Nothing was saved.')
  }
  const field: MockConstructorField = {
    ...current,
    nodeId,
    tabId,
    nameEn: names.nameEn,
    nameRu: names.nameRu,
    type,
    dropdownChoices: directoryId ? current.dropdownChoices : choices,
    directoryId,
    relationTargetNodeId: relation.nodeId,
    relationTargetTabId: relation.tabId,
  }
  const next: MockState = {
    ...state,
    constructorFields: state.constructorFields.map((item) => item.id === field.id ? field : item),
  }
  return done(next, 200, fieldDto(field))
}

export function deleteField(state: MockState, token: string | null, organizationId: number, fieldId: number): FlowResult {
  const access = gate(state, token, organizationId, 'constructor.schema', 'delete')
  if (!access.ok) return access.result
  const field = fieldIn(state, organizationId, fieldId)
  if (!field) return done(state, 404, { code: 'not_found' })
  if (field.systemRelation) {
    return problem(state, 409, 'system_field', 'This relation field is maintained by the structure. It was not deleted.')
  }
  if (fieldHasValues(state, field.id)) return problem(state, 409, 'has_dependents', DEPENDENT_DETAIL)
  return done({
    ...state,
    constructorFields: state.constructorFields.filter((item) => item.id !== field.id),
    constructorNodes: state.constructorNodes.map(node => node.id === field.nodeId ? { ...node, requiredRelationFieldIds: node.requiredRelationFieldIds?.filter(id => id !== field.id) } : node),
  }, 204, null)
}

function scopeFields(state: MockState, organizationId: number, nodeId: number, tabId: number | null): MockConstructorField[] {
  return state.constructorFields.filter((field) =>
    field.organizationId === organizationId && field.nodeId === nodeId && field.tabId === tabId,
  )
}

function resolveField(fields: MockConstructorField[], key: string): MockConstructorField | null | 'ambiguous' {
  const byEnglish = fields.filter((field) => field.nameEn !== '' && field.nameEn === key)
  if (byEnglish.length > 1) return 'ambiguous'
  if (byEnglish.length === 1) return byEnglish[0]
  const byRussian = fields.filter((field) => field.nameRu !== '' && field.nameRu === key)
  if (byRussian.length > 1) return 'ambiguous'
  if (byRussian.length === 1) return byRussian[0]
  return null
}

function targetNodeIds(field: MockConstructorField): number[] {
  if (field.relationTargetNodeIds && field.relationTargetNodeIds.length > 0) return field.relationTargetNodeIds
  return field.relationTargetNodeId != null ? [field.relationTargetNodeId] : []
}

function storedLabel(state: MockState, field: MockConstructorField | undefined, value: string): string {
  if (!field || value === '') return ''
  if (!field.directoryId) return value
  const entryId = parseDirectoryRef(value)
  if (!entryId) return value
  const entry = state.directoryEntries.find((item) =>
    item.id === entryId && item.directoryId === field.directoryId && item.organizationId === field.organizationId,
  )
  const definition = state.directoryDefinitions.find((item) => item.id === field.directoryId)
  const title = definition?.fields.find((item) => item.key === 'title') ?? definition?.fields[0]
  return entry && title ? entry.values[title.id] ?? '' : ''
}

function normalizeValue(
  state: MockState,
  field: MockConstructorField,
  entry: unknown,
  previous: string | null,
  selfId: number | null,
): string | null {
  if (!entry || typeof entry !== 'object') return null
  const record = entry as { type?: unknown; value?: unknown }
  if (typeof record.type === 'string' && record.type !== field.type) {
    const dropdownAlias = field.type === 'dropdown' && record.type === 'string'
    const relationAlias = field.relationTargetNodeId != null && (record.type === 'string' || record.type === 'dropdown')
    if (!dropdownAlias && !relationAlias) return null
  }
  const raw = record.value
  // Relation fields can be displayed as numeric IDs but store a record reference.
  // Validate the reference before applying the scalar integer parser.
  const targets = targetNodeIds(field)
  if (targets.length > 0 && !field.directoryId) {
    if (raw == null || raw === '') return ''
    if (typeof raw !== 'string') return null
    const recordId = parseRecordRef(raw)
    if (recordId == null) return null
    const target = state.constructorRecords.find((item) => item.id === recordId && item.organizationId === field.organizationId)
    if (!target || !targets.includes(target.nodeId)) return null
    if (selfId != null && target.id === selfId) return null
    if (field.relationTargetTabId != null && target.tabId !== field.relationTargetTabId) return null
    if (selfId != null && field.relationTargetNodeId === field.nodeId) {
      let next: MockConstructorRecord | undefined = target
      const seen = new Set<number>()
      while (next) {
        if (next.id === selfId || seen.has(next.id)) return null
        seen.add(next.id)
        const nextId = parseRecordRef(next.values.find(value => value.fieldId === field.id)?.value ?? '')
        next = nextId == null ? undefined : state.constructorRecords.find(item => item.id === nextId && item.organizationId === field.organizationId && item.nodeId === field.nodeId)
      }
    }
    return raw
  }
  if (field.type === 'integer') {
    if ((raw == null || raw === '') && field.nameEn === 'Identifier') return ''
    if (typeof raw === 'number' && Number.isInteger(raw)) return String(raw)
    if (typeof raw === 'string' && /^-?\d+$/.test(raw)) return String(Number(raw))
    return null
  }
  if (field.type === 'decimal') {
    if (raw == null || raw === '') return ''
    const text = typeof raw === 'number' && Number.isFinite(raw) ? String(raw) : typeof raw === 'string' ? raw.trim() : null
    if (text == null || !isDecimalText(text)) return null
    return text
  }
  let value = ''
  if (typeof raw === 'string') value = raw
  else if (raw == null) value = ''
  else if (field.type === 'file' && typeof raw === 'object' && raw && typeof (raw as { name?: unknown }).name === 'string') {
    value = (raw as { name: string }).name
  } else return null
  if (value.startsWith('blob:')) return null
  if (field.type === 'date' && value !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  if (field.directoryId) {
    if (value === '') return ''
    const entryId = parseDirectoryRef(value)
    if (!entryId) return null
    const directoryEntry = state.directoryEntries.find((item) =>
      item.id === entryId && item.directoryId === field.directoryId && item.organizationId === field.organizationId,
    )
    if (!directoryEntry) return null
    if (directoryEntry.archived && value !== previous) return null
    return value
  }
  if (field.type === 'dropdown' && value !== '' && !field.dropdownChoices.includes(value)) return null
  return value
}

function matchTargetIds(field: MockConstructorField): number[] {
  const ids = [
    ...(field.relationMatchTargetFieldId != null ? [field.relationMatchTargetFieldId] : []),
    ...(field.relationMatchTargetFieldIds ?? []),
  ]
  return [...new Set(ids)]
}

function directoryIdentity(
  state: MockState,
  field: MockConstructorField | undefined,
  value: string,
): { label: string; semanticKey: string | null } {
  const label = storedLabel(state, field, value)
  if (!field?.directoryId || value === '') return { label, semanticKey: null }
  const entryId = parseDirectoryRef(value)
  if (!entryId) return { label, semanticKey: null }
  const entry = state.directoryEntries.find((item) =>
    item.id === entryId && item.directoryId === field.directoryId && item.organizationId === field.organizationId,
  )
  return { label, semanticKey: entry?.semanticKey ?? null }
}

function ruleHit(labels: string[] | undefined, identity: { label: string; semanticKey: string | null }): boolean {
  return ruleMatchesDirectoryValue(labels, identity.label, identity.semanticKey)
}

function relationsMatch(
  state: MockState,
  fields: MockConstructorField[],
  values: MockConstructorRecord['values'],
  selfId: number | null,
): boolean {
  for (const field of fields) {
    const selected = values.find((item) => item.fieldId === field.id)?.value ?? ''
    const targets = matchTargetIds(field)
    if (field.relationMatchSourceFieldId != null && targets.length > 0 && selected !== '') {
      const source = values.find((item) => item.fieldId === field.relationMatchSourceFieldId)?.value ?? ''
      const targetId = parseRecordRef(selected)
      const target = targetId == null ? null : state.constructorRecords.find((item) => item.id === targetId && item.organizationId === field.organizationId)
      const targetValue = targets
        .map((id) => target?.values.find((item) => item.fieldId === id)?.value ?? '')
        .find((item) => item !== '') ?? ''
      if (source === '' || source !== targetValue) return false
      if (field.targetLinkMustBeEmpty) {
        const ownLink = target?.values.find((item) => item.fieldId === field.id)?.value ?? ''
        if (ownLink !== '') return false
      }
    }
    const required = directoryIdentity(
      state,
      fields.find((item) => item.id === field.requiredWhenFieldId),
      values.find((item) => item.fieldId === field.requiredWhenFieldId)?.value ?? '',
    )
    if (ruleHit(field.requiredWhenLabels, required) && selected === '') return false
    const forbidden = directoryIdentity(
      state,
      fields.find((item) => item.id === field.forbiddenWhenFieldId),
      values.find((item) => item.fieldId === field.forbiddenWhenFieldId)?.value ?? '',
    )
    if (ruleHit(field.forbiddenWhenLabels, forbidden) && selected !== '') return false
    if (field.exclusiveGroup && selected !== '') {
      const selectedId = parseRecordRef(selected)
      const peers = state.constructorFields.filter((item) =>
        item.organizationId === field.organizationId
        && item.exclusiveGroup === field.exclusiveGroup
        && item.nodeId !== field.nodeId,
      )
      const blocked = selectedId != null && state.constructorRecords.some((record) => {
        if (record.organizationId !== field.organizationId || (selfId != null && record.id === selfId)) return false
        if (!peers.some((item) => item.nodeId === record.nodeId)) return false
        return record.values.some((value) => peers.some((item) => item.id === value.fieldId) && parseRecordRef(value.value) === selectedId)
      })
      if (blocked) return false
    }
    const uniqueRoot = directoryIdentity(
      state,
      fields.find((item) => item.id === field.uniqueRootFieldId),
      values.find((item) => item.fieldId === field.uniqueRootFieldId)?.value ?? '',
    )
    if (field.uniqueRootFieldId != null && field.relationMatchSourceFieldId != null && ruleHit(field.uniqueRootLabels, uniqueRoot)) {
      const anchor = values.find((item) => item.fieldId === field.relationMatchSourceFieldId)?.value ?? ''
      if (anchor !== '') {
        const duplicate = state.constructorRecords.some((record) => {
          if (record.organizationId !== field.organizationId || record.nodeId !== field.nodeId) return false
          if (selfId != null && record.id === selfId) return false
          const otherAnchor = record.values.find((item) => item.fieldId === field.relationMatchSourceFieldId)?.value ?? ''
          if (otherAnchor !== anchor) return false
          const otherLabel = directoryIdentity(
            state,
            fields.find((item) => item.id === field.uniqueRootFieldId),
            record.values.find((item) => item.fieldId === field.uniqueRootFieldId)?.value ?? '',
          )
          return ruleHit(field.uniqueRootLabels, otherLabel)
        })
        if (duplicate) return false
      }
    }
  }
  return true
}

const STEEL_SAMPLE_NODE_KEY = 'steel-node-7'
const STEEL_SAMPLE_TYPE_KEY = 'steel-field-52'
const STEEL_SAMPLE_KIND_KEY = 'steel-field-107'
const STEEL_SAMPLE_SOURCE_KEY = 'steel-field-106'
const STEEL_SAMPLE_PRODUCT_KEY = 'steel-field-14'
const STEEL_PRIMARY_TYPE_LABELS = ['Патрубок', 'Фрагмент / темплет', 'Планки']

function steelSampleError(
  state: MockState,
  node: MockConstructorNode | null | undefined,
  fields: MockConstructorField[],
  next: MockConstructorRecord['values'],
): FlowResult | null {
  if (!node || node.behaviorProfile !== 'steel' || node.templateKey !== STEEL_SAMPLE_NODE_KEY) return null
  if (!fields.some((field) => field.tabId == null)) return null
  const byKey = (key: string) => fields.find((field) => field.templateKey === key)
  const typeField = byKey(STEEL_SAMPLE_TYPE_KEY)
  const kindField = byKey(STEEL_SAMPLE_KIND_KEY)
  const sourceField = byKey(STEEL_SAMPLE_SOURCE_KEY)
  const productField = byKey(STEEL_SAMPLE_PRODUCT_KEY)
  if (!typeField || !kindField || !sourceField || !productField) return null
  const raw = (field: MockConstructorField) => next.find((item) => item.fieldId === field.id)?.value ?? ''
  const typeIdentity = directoryIdentity(state, typeField, raw(typeField))
  const kindIdentity = directoryIdentity(state, kindField, raw(kindField))
  const primaryType = ruleHit(STEEL_PRIMARY_TYPE_LABELS, typeIdentity)
  const primaryKind = ruleHit(['Первичная'], kindIdentity)
  const preparedKind = ruleHit(['Подготовленная'], kindIdentity)
  if ((!typeIdentity.semanticKey && typeIdentity.label === '') || (!primaryKind && !preparedKind) || primaryType !== primaryKind) {
    return problem(state, 400, 'invalid_sample_type', 'Укажите соответствующие вид и тип пробы.')
  }
  const parent = parseRecordRef(raw(sourceField))
  const product = raw(productField)
  if (primaryKind && (parent != null || product === '')) {
    return problem(state, 400, 'invalid_sample_relation', 'Для первичной пробы укажите изделие без исходной пробы.')
  }
  if (!preparedKind) return null
  const source = parent == null ? undefined : state.constructorRecords.find((record) =>
    record.id === parent && record.organizationId === node.organizationId && record.nodeId === node.id && record.tabId == null)
  const sourceKind = directoryIdentity(state, kindField, source?.values.find((item) => item.fieldId === kindField.id)?.value ?? '')
  const sourceParent = parseRecordRef(source?.values.find((item) => item.fieldId === sourceField.id)?.value ?? '')
  if (!source || sourceParent != null || !ruleHit(['Первичная'], sourceKind)) {
    return problem(state, 400, 'invalid_sample_relation', 'Выберите первичную пробу.')
  }
  const sourceProduct = source.values.find((item) => item.fieldId === productField.id)?.value ?? ''
  if (product !== '' && product !== sourceProduct) {
    return problem(state, 400, 'invalid_sample_relation', 'Изделие должно совпадать с изделием исходной пробы.')
  }
  return null
}

function applyValues(
  state: MockState,
  fields: MockConstructorField[],
  current: MockConstructorRecord['values'],
  data: unknown,
  selfId: number | null,
): MockConstructorRecord['values'] | FlowResult {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return problem(state, 400, 'invalid_value', 'The record data is not an object. Nothing was saved.')
  }
  const next = current.map((value) => ({ ...value }))
  for (const [key, entry] of Object.entries(data)) {
    const field = resolveField(fields, key)
    if (field == null || field === 'ambiguous') {
      return problem(state, 400, 'invalid_field', 'A value does not match a field of this table. Nothing was saved.')
    }
    const previous = current.find((item) => item.fieldId === field.id)?.value ?? null
    const value = normalizeValue(state, field, entry, previous, selfId)
    if (value == null) return problem(state, 400, 'invalid_value', 'A value does not match the field type. Nothing was saved.')
    const index = next.findIndex((item) => item.fieldId === field.id)
    const stored = { fieldId: field.id, value }
    if (index >= 0) next[index] = stored
    else next.push(stored)
  }
  if (!relationsMatch(state, fields, next, selfId)) {
    return problem(state, 400, 'invalid_relation', 'A linked record does not satisfy the relation rules. Nothing was saved.')
  }
  const node = fields[0] && nodeIn(state, fields[0].organizationId, fields[0].nodeId)
  const steel = steelSampleError(state, node, fields, next)
  if (steel) return steel
  if (node && fields.some(field => field.tabId == null) && (node.requiredRelationFieldIds ?? []).some(id => !next.find(value => value.fieldId === id)?.value)) {
    return problem(state, 400, 'required_relation', 'Заполните обязательные связи записи.')
  }
  return next
}

function recordPlace(state: MockState, organizationId: number, body: Record<string, unknown>) {
  return placement(state, organizationId, body)
}

export function createRecord(state: MockState, token: string | null, organizationId: number, body: Record<string, unknown>): FlowResult {
  const access = gate(state, token, organizationId, 'constructor.records', 'create')
  if (!access.ok) return access.result
  const mismatch = organizationMismatch(body, organizationId, state)
  if (mismatch) return mismatch
  const place = recordPlace(state, organizationId, body)
  if ('status' in place) return place
  const fields = scopeFields(state, organizationId, place.nodeId, place.tabId)
  const values = applyValues(state, fields, [], body.data, null)
  if (!Array.isArray(values)) return values
  assignIdentifier(state, organizationId, place.nodeId, place.tabId, values)
  const record: MockConstructorRecord = {
    id: nextId(state.constructorRecords.map((item) => item.id)),
    organizationId,
    nodeId: place.nodeId,
    tabId: place.tabId,
    values,
  }
  return done({ ...state, constructorRecords: [...state.constructorRecords, record] }, 201, { id: record.id })
}

export function updateRecord(
  state: MockState,
  token: string | null,
  organizationId: number,
  recordId: number,
  body: Record<string, unknown>,
): FlowResult {
  const access = gate(state, token, organizationId, 'constructor.records', 'update')
  if (!access.ok) return access.result
  const mismatch = organizationMismatch(body, organizationId, state)
  if (mismatch) return mismatch
  const current = state.constructorRecords.find((record) => record.id === recordId && record.organizationId === organizationId)
  if (!current) return done(state, 404, { code: 'not_found' })
  const place = recordPlace(state, organizationId, body)
  if ('status' in place) return place
  if (place.nodeId !== current.nodeId || place.tabId !== current.tabId) {
    return problem(state, 400, 'invalid_relation', RELATION_DETAIL)
  }
  const fields = scopeFields(state, organizationId, current.nodeId, current.tabId)
  const values = applyValues(state, fields, current.values, body.data, current.id)
  if (!Array.isArray(values)) return values
  assignIdentifier(state, organizationId, current.nodeId, current.tabId, values)
  const record: MockConstructorRecord = { ...current, values }
  return done({
    ...state,
    constructorRecords: state.constructorRecords.map((item) => item.id === record.id ? record : item),
  }, 200, { id: record.id })
}

export function deleteRecord(
  state: MockState,
  token: string | null,
  organizationId: number,
  recordId: number,
  confirm: string | null = null,
): FlowResult {
  const access = gate(state, token, organizationId, 'constructor.records', 'delete')
  if (!access.ok) return access.result
  const current = state.constructorRecords.find((record) => record.id === recordId && record.organizationId === organizationId)
  if (!current) return done(state, 404, { code: 'not_found' })
  const sameOrg = state.constructorRecords.filter((record) => record.organizationId === organizationId)
  const dependents = dependentRecordIds(sameOrg, current.id)
  if (dependents.length > 0 && confirm !== deletionToken(dependents)) {
    return done(state, 409, {
      code: 'stale_dependents',
      detail: 'The related records changed or were not confirmed. Nothing was deleted.',
      dependents,
      confirm: deletionToken(dependents),
    })
  }
  const remove = new Set([current.id, ...dependents])
  return done({
    ...state,
    constructorRecords: state.constructorRecords.filter((record) => !remove.has(record.id)),
  }, 204, null)
}

export function previewRecordDeletion(
  state: MockState,
  token: string | null,
  organizationId: number,
  recordId: number,
): FlowResult {
  const access = gate(state, token, organizationId, 'constructor.records', 'delete')
  if (!access.ok) return access.result
  const current = state.constructorRecords.find((record) => record.id === recordId && record.organizationId === organizationId)
  if (!current) return done(state, 404, { code: 'not_found' })
  const sameOrg = state.constructorRecords.filter((record) => record.organizationId === organizationId)
  const dependents = dependentRecordIds(sameOrg, current.id)
  return done(state, 200, {
    id: current.id,
    dependents: dependents.map((id) => ({ id, label: recordLabel(state, organizationId, id) })),
    confirm: deletionToken(dependents),
  })
}

function recordLabel(state: MockState, organizationId: number, recordId: number): string {
  const record = state.constructorRecords.find((item) => item.id === recordId && item.organizationId === organizationId)
  if (!record) return `#${recordId}`
  const fields = state.constructorFields.filter((field) => field.organizationId === organizationId && field.nodeId === record.nodeId)
  for (const field of fields) {
    if (field.relationTargetNodeId != null || field.type !== 'string') continue
    const value = record.values.find((item) => item.fieldId === field.id)?.value ?? ''
    if (value) return value
  }
  return `#${recordId}`
}

export function listRecordOptions(
  state: MockState,
  token: string | null,
  organizationId: number,
  nodeId: number,
  tabId: number | null,
): FlowResult {
  const access = gate(state, token, organizationId, 'constructor.records', 'read')
  if (!access.ok) return access.result
  if (!nodeIn(state, organizationId, nodeId)) return done(state, 404, { code: 'not_found' })
  if (tabId != null && !tabIn(state, organizationId, tabId)) return done(state, 404, { code: 'not_found' })
  const records = state.constructorRecords.filter((record) =>
    record.organizationId === organizationId
    && record.nodeId === nodeId
    && (tabId == null || record.tabId === tabId),
  )
  return done(state, 200, records.map((record) => ({
    id: record.id,
    label: relatedOptionLabel(state, organizationId, record),
    tabId: record.tabId,
    values: Object.fromEntries(record.values.map((item) => [String(item.fieldId), item.value])),
  })))
}

function assignIdentifier(
  state: MockState,
  organizationId: number,
  nodeId: number,
  tabId: number | null,
  values: MockConstructorRecord['values'],
): void {
  const field = state.constructorFields.find((item) =>
    item.organizationId === organizationId
    && item.nodeId === nodeId
    && item.tabId === tabId
    && item.nameEn === 'Identifier'
    && item.type === 'integer',
  )
  if (!field) return
  const current = values.find((item) => item.fieldId === field.id)
  if (current && current.value.trim()) return
  const used = new Set(state.constructorRecords
    .filter((record) => record.organizationId === organizationId && record.nodeId === nodeId && record.tabId === tabId)
    .map((record) => record.values.find((item) => item.fieldId === field.id)?.value ?? ''))
  const numbers = [...used].filter((value) => /^\d+$/.test(value)).map(Number)
  let next = Math.max(0, ...numbers) + 1
  while (used.has(String(next))) next += 1
  if (current) current.value = String(next)
  else values.push({ fieldId: field.id, value: String(next) })
}

function relatedOptionLabel(state: MockState, organizationId: number, record: MockConstructorRecord): string {
  const fields = state.constructorFields.filter((field) =>
    field.organizationId === organizationId && field.nodeId === record.nodeId && field.tabId === record.tabId,
  )
  const identifier = fields.find((field) => field.nameEn === 'Identifier')
  const idText = identifier
    ? (record.values.find((item) => item.fieldId === identifier.id)?.value ?? '').trim()
    : ''
  const left = idText || String(record.id)
  const name = recordLabel(state, organizationId, record.id)
  if (!name || name === `#${record.id}`) {
    const node = state.constructorNodes.find((item) => item.id === record.nodeId && item.organizationId === organizationId)
    const fallback = node?.nameRu || node?.nameEn || ''
    return fallback ? `${left} — ${fallback}` : left
  }
  return `${left} — ${name}`
}
