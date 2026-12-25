import type { AdminPanelGroup, AdminPanelNode } from '../../admin/model/types'
import { parseDirectoryRef, parseRecordRef } from '../../admin/model/constructor-refs'
import type { ConstructorReadBinding, SampleRegistryField } from './registry-config'
import type { ConstructorSyncRecord } from './constructor-sync'

type Scope = { nodeId: number; tabId: number | null }
type Step = ConstructorReadBinding['steps'][number]
export type ConstructorReadSchema = { nodes: AdminPanelNode[]; fields: AdminPanelGroup[] }
const MAX_DEPTH = 8
const scopeKey = (scope: Scope) => scope.nodeId + ':' + (scope.tabId ?? 0)
const nodeScope = (step: Step): Scope => ({ nodeId: step.targetNodeId, tabId: step.targetTabId })
const targetIds = (field: AdminPanelGroup) => {
  const single = field.relation_target_id ?? field.demo_relation_target_id
  return [...new Set(field.relation_target_ids?.length ? field.relation_target_ids : single == null ? [] : [single])]
}
const tabId = (field: AdminPanelGroup) => field.structure_element || null
const positiveId = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0

/** Suggested root for the picker only. Actual bindings always store explicit node IDs. */
export function constructorReadRoot(schema: ConstructorReadSchema): number | undefined {
  const roots = schema.nodes.filter(node => node.template_key === 'steel-node-7')
  if (roots.length) return roots.length === 1 ? roots[0].id : undefined
  // Older/custom schemas can lack the steel template key. This is only a UI suggestion.
  const named = schema.nodes.filter(node => node.name_ru?.trim().toLowerCase() === 'проба' || node.name_en?.trim().toLowerCase() === 'sample')
  return named.length === 1 ? named[0].id : undefined
}

function relationStep(field: AdminPanelGroup): Step | undefined {
  const targets = targetIds(field)
  if (targets.length !== 1) return undefined
  return { fieldId: field.id, targetNodeId: targets[0], targetTabId: field.relation_target_tab_id ?? field.demo_relation_target_tab_id ?? null }
}

function hasScope(schema: ConstructorReadSchema, scope: Scope) {
  const node = schema.nodes.find(item => item.id === scope.nodeId)
  return Boolean(node && (scope.tabId === null || node.pre_made_structure_elements?.some(tab => tab.id === scope.tabId)))
}

function scopeFields(schema: ConstructorReadSchema, scope: Scope) {
  return schema.fields.filter(field => field.group === scope.nodeId && tabId(field) === scope.tabId)
}

export function constructorReadFieldType(field: AdminPanelGroup): SampleRegistryField['type'] | undefined {
  if (targetIds(field).length || field.type === 'file') return undefined
  switch (field.type) {
    case 'string': return 'text'
    case 'integer': case 'decimal': return 'number'
    case 'date': return 'date'
    case 'dropdown': return 'select'
  }
}

export function constructorReadKey(binding: ConstructorReadBinding): string {
  return [binding.rootNodeId, ...binding.steps.map(step => step.fieldId + ':' + step.targetNodeId + ':' + (step.targetTabId ?? 0)), binding.fieldId].join('/')
}

/** Paths are directed by actual relation fields, never by hierarchy labels or reverse scans. */
export function constructorReadBranch(schema: ConstructorReadSchema, rootNodeId: number, steps: Step[]) {
  const scopes = [{ nodeId: rootNodeId, tabId: null }, ...steps.map(nodeScope)]
  const scope = scopes.at(-1)!
  const seen = new Set(scopes.map(scopeKey))
  const own = scopeFields(schema, scope)
  const fields = own.filter(field => constructorReadFieldType(field) !== undefined)
  const links = steps.length >= MAX_DEPTH ? [] : own.flatMap(field => {
    const step = relationStep(field)
    if (!step || !hasScope(schema, nodeScope(step)) || seen.has(scopeKey(nodeScope(step)))) return []
    return [{ field, step }]
  })
  return { fields, links }
}

function scopeLabel(schema: ConstructorReadSchema, scope: Scope) {
  const node = schema.nodes.find(item => item.id === scope.nodeId)
  const tab = node?.pre_made_structure_elements?.find(item => item.id === scope.tabId)
  return node ? node.name_ru + (tab ? ' / ' + tab.name_ru : '') : ''
}

export function describeConstructorRead(schema: ConstructorReadSchema, binding: ConstructorReadBinding) {
  if (!binding || !positiveId(binding.rootNodeId) || !hasScope(schema, { nodeId: binding.rootNodeId, tabId: null }) || !positiveId(binding.fieldId) || !Array.isArray(binding.steps) || binding.steps.length > MAX_DEPTH) return undefined
  let scope: Scope = { nodeId: binding.rootNodeId, tabId: null }
  const seen = new Set([scopeKey(scope)])
  const labels = [scopeLabel(schema, scope)]
  for (const step of binding.steps) {
    if (!step || !positiveId(step.fieldId) || !positiveId(step.targetNodeId) || !(step.targetTabId === null || positiveId(step.targetTabId))) return undefined
    const field = scopeFields(schema, scope).find(item => item.id === step.fieldId)
    const current = field && relationStep(field)
    if (!current || current.targetNodeId !== step.targetNodeId || current.targetTabId !== step.targetTabId) return undefined
    scope = nodeScope(step)
    if (!hasScope(schema, scope) || seen.has(scopeKey(scope))) return undefined
    seen.add(scopeKey(scope))
    labels.push(field!.name_ru + ' → ' + scopeLabel(schema, scope))
  }
  const field = scopeFields(schema, scope).find(item => item.id === binding.fieldId)
  const type = field && constructorReadFieldType(field)
  if (!field || !type) return undefined
  return { field, type, label: field.name_ru, sourceLabel: [...labels, field.name_ru].join(' → ') }
}

/** One resolver per sample: shared path prefixes reuse exactly the same record, even if field order differs. */
export function resolveConstructorReadValues(
  schema: ConstructorReadSchema,
  records: Record<number, ConstructorSyncRecord[]>,
  root: { nodeId: number; recordId: number } | undefined,
  fields: SampleRegistryField[],
  directoryLabel: (directoryId: string, entryId: string) => string | undefined,
): Record<string, string> {
  const result: Record<string, string> = {}
  const paths = new Map<string, ConstructorSyncRecord | undefined>()
  const recordAt = (scope: Scope, id: number) => {
    const matches = (records[scope.nodeId] ?? []).filter(row => row.id === id && row.tabId === scope.tabId)
    return matches.length === 1 ? matches[0] : undefined
  }
  for (const field of fields) {
    const binding = field.constructorRead
    if (!binding) continue
    result[field.id] = ''
    const source = describeConstructorRead(schema, binding)
    if (field.archived || !root || !source || source.type !== field.type || root.nodeId !== binding.rootNodeId) continue
    let key = String(root.nodeId)
    if (!paths.has(key)) paths.set(key, recordAt({ nodeId: root.nodeId, tabId: null }, root.recordId))
    let row = paths.get(key)
    for (const step of binding.steps) {
      key += '/' + step.fieldId + ':' + step.targetNodeId + ':' + (step.targetTabId ?? 0)
      if (!paths.has(key)) {
        const id = parseRecordRef(row?.values[String(step.fieldId)] ?? '')
        paths.set(key, id == null ? undefined : recordAt(nodeScope(step), id))
      }
      row = paths.get(key)
    }
    const raw = row?.values[String(source.field.id)] ?? ''
    const directoryId = source.field.directory_id ?? source.field.demo_directory_id
    const entryId = parseDirectoryRef(raw)
    result[field.id] = entryId ? (directoryId ? directoryLabel(directoryId, entryId) ?? '' : '') : raw
  }
  return result
}
