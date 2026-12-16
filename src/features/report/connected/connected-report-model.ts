import type { AdminPanelGroup, AdminPanelNode, AdminPanelNodeTab, AdminPanelReportTable } from '../../../entities/admin/model/types'

export type ReportFilterKind = 'text' | 'number' | 'date' | 'choice' | 'file'
export type ConnectedRow = { id: number; field: string; pad: string; unresolved: boolean; pathKey?: string; pathLabel?: string; values: Record<string, { value: string; type: string; items?: { id: number; value: string }[] }> }
export type ConnectedResult = { rows: ConnectedRow[]; columns: { key: string; label: string; filterKind?: ReportFilterKind; headers?: string[]; groupKey?: string }[] }
export type Scope = { node: AdminPanelNode; tab?: AdminPanelNodeTab; fields: AdminPanelGroup[]; data: AdminPanelReportTable }
type Cell = { value: string; display?: string; type: string }
type Entry = { id: number; scope: Scope; cells: Map<number, Cell> }

const fieldLabel = (field: AdminPanelGroup) => field.name_en || field.name_ru
const kind = (field: AdminPanelGroup): ReportFilterKind => field.type === 'integer' || field.type === 'decimal' ? 'number' : field.type === 'date' ? 'date' : field.type === 'dropdown' ? 'choice' : field.type === 'file' ? 'file' : 'text'
const scopeKey = (nodeId: number, tabId?: number | null) => `${nodeId}:${tabId || 0}`

/** Build rows only through explicit record references. Disconnected records are
 * kept separately instead of being accidentally multiplied with other branches. */
export function buildConnectedGraph(scopes: Scope[], selected: AdminPanelGroup[]): ConnectedResult & { unresolvedCount: number } {
  const entries: Entry[] = []
  for (const scope of scopes) {
    const byId = new Map<number, Entry>()
    for (const field of scope.fields) {
      for (const value of scope.data[fieldLabel(field)] ?? []) {
        const entry = byId.get(value.id) ?? { id: value.id, scope, cells: new Map<number, Cell>() }
        entry.cells.set(field.id, value)
        byId.set(value.id, entry)
      }
    }
    entries.push(...byId.values())
  }
  const index = new Map(entries.map(entry => [entry.id, entry]))
  const selectedScopes = new Set(scopes.map(scope => scopeKey(scope.node.id, scope.tab?.id)))
  const edges = new Map<number, number[]>()
  const targeted = new Set<number>()
  const unresolved = new Set<number>()
  for (const entry of entries) {
    const refs: number[] = []
    for (const field of entry.scope.fields) {
      const targetIds = field.relation_target_ids?.length ? field.relation_target_ids : field.relation_target_id ? [field.relation_target_id] : []
      if (!targetIds.length) continue
      const value = entry.cells.get(field.id)?.value ?? ''
      const match = /^@record:(\d+)$/.exec(value)
      if (!match) {
        if (entry.scope.tab && targetIds.some(id => selectedScopes.has(scopeKey(id, field.relation_target_tab_id)))) unresolved.add(entry.id)
        continue
      }
      const destination = index.get(Number(match[1]))
      if (destination && targetIds.includes(destination.scope.node.id) && (!field.relation_target_tab_id || destination.scope.tab?.id === field.relation_target_tab_id)) {
        refs.push(destination.id)
        targeted.add(destination.id)
      } else if (targetIds.some(id => selectedScopes.has(scopeKey(id, field.relation_target_tab_id)))) unresolved.add(entry.id)
    }
    edges.set(entry.id, refs)
  }
  const columns = selected.flatMap(field => {
    const scope = scopes.find(item => item.node.id === field.group && (item.tab?.id ?? 0) === (field.structure_element || 0))
    if (!scope || !scope.fields.some(item => item.id === field.id)) return []
    const head = scope.node.name_ru || scope.node.name_en
    const tab = scope.tab?.name_ru || scope.tab?.name_en || ''
    const label = field.name_ru || field.name_en
    return [{ key: `${scopeKey(scope.node.id, scope.tab?.id)}:${field.id}`, label: [head, tab, label].filter(Boolean).join(' · '), headers: [head, tab, label], filterKind: kind(field), ...(scope.tab ? { groupKey: scopeKey(scope.node.id, scope.tab.id) } : {}) }]
  })
  const roots = entries.filter(entry => !targeted.has(entry.id))
  const visited = new Set<number>()
  const depth = (scope: Scope) => {
    let id = scope.node.parent, count = 0
    const seen = new Set<number>()
    while (id && !seen.has(id)) { seen.add(id); count++; id = scopes.find(item => item.node.id === id)?.node.parent ?? 0 }
    return count
  }
  const rowFor = (root: Entry, id: number): { row: ConnectedRow; group: string | null } => {
    const collected = new Map<string, Entry>()
    const stack = [root.id]
    let broken = false
    while (stack.length) {
      const currentId = stack.pop()!
      const current = index.get(currentId)
      if (!current) continue
      if ([...collected.values()].some(item => item.id === currentId)) continue
      const key = scopeKey(current.scope.node.id, current.scope.tab?.id)
      if (collected.has(key)) { broken = true; continue }
      collected.set(key, current)
      visited.add(currentId)
      broken ||= unresolved.has(currentId)
      stack.push(...(edges.get(currentId) ?? []))
    }
    const values: ConnectedRow['values'] = {}
    for (const field of selected) {
      const key = scopeKey(field.group, field.structure_element)
      const source = collected.get(key)
      const cell = source?.cells.get(field.id)
      const value = cell?.display || cell?.value || ''
      values[`${key}:${field.id}`] = { value, type: cell?.type || field.type, ...(source?.scope.tab && cell ? { items: [{ id: source.id, value }] } : {}) }
    }
    const anchor = [...collected.values()].filter(item => !item.scope.tab).sort((a, b) => depth(b.scope) - depth(a.scope))[0]
    const group = root.scope.tab && (root.scope.node.report_tab_mode ?? root.scope.tab.report_tab_mode) === 'columns' && anchor ? `anchor:${anchor.id}` : null
    const path = root.scope.tab && (root.scope.node.report_tab_mode ?? root.scope.tab.report_tab_mode ?? 'paths') === 'paths' ? {
      pathKey: scopeKey(root.scope.node.id, root.scope.tab.id),
      pathLabel: `${root.scope.node.name_ru || root.scope.node.name_en} → ${root.scope.tab.name_ru || root.scope.tab.name_en}`,
    } : {}
    return { row: { id, field: '', pad: '', unresolved: broken, values, ...path }, group }
  }
  const assembled = roots.map((entry, index) => rowFor(entry, index + 1))
  for (const entry of entries) if (!visited.has(entry.id)) assembled.push(rowFor(entry, assembled.length + 1))
  const rows: ConnectedRow[] = []
  const grouped = new Map<string, ConnectedRow>()
  for (const { row, group } of assembled) {
    const existing = group ? grouped.get(group) : undefined
    if (!existing) { rows.push(row); if (group) grouped.set(group, row); continue }
    existing.unresolved ||= row.unresolved
    for (const [key, incoming] of Object.entries(row.values)) {
      const current = existing.values[key]
      if (!current || !current.value) { existing.values[key] = incoming; continue }
      if (!incoming.items?.length) continue
      const items = [...(current.items ?? []), ...incoming.items].filter((item, index, all) => all.findIndex(other => other.id === item.id) === index)
      existing.values[key] = { ...current, items, value: items.map(item => item.value).filter(Boolean).join('\n') }
    }
  }
  return { columns, rows, unresolvedCount: Math.max(unresolved.size, rows.filter(row => row.unresolved).length) }
}
