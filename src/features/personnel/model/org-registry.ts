import type { OrgFilterId, OrgHeadcountMode, OrgStructureConfig } from '../../../entities/personnel/model/org-structure'

type RegistryNode = {
  id: string
  name: string
  code: string
  kindId: string | null
  parentId: string | null
  attributes: Record<string, string>
  directActual: number
  aggregatedActual: number
}

const HIDDEN_COLUMNS = new Set(['staff', 'actual', 'occupancy'])

/** Name stays first. Plan, actual and occupancy are replaced by the employees column. */
export function tableColumns(config: OrgStructureConfig): OrgStructureConfig['columns'] {
  const name = config.columns.find((column) => column.id === 'name')
  const rest = config.columns
    .filter((column) => column.id !== 'name' && column.visible && !HIDDEN_COLUMNS.has(column.id))
    .sort((left, right) => left.order - right.order)
  return name ? [{ ...name, visible: true }, ...rest] : rest
}

export function tunableColumns(config: OrgStructureConfig): OrgStructureConfig['columns'] {
  return config.columns
    .filter((column) => column.id !== 'name' && !HIDDEN_COLUMNS.has(column.id))
    .sort((left, right) => left.order - right.order)
}

export function moveTunableColumn(
  columns: OrgStructureConfig['columns'],
  id: string,
  direction: -1 | 1,
): OrgStructureConfig['columns'] {
  const tunable = columns
    .filter((column) => column.id !== 'name' && !HIDDEN_COLUMNS.has(column.id))
    .sort((left, right) => left.order - right.order)
  const index = tunable.findIndex((column) => column.id === id)
  const target = index + direction
  const current = tunable[index]
  const swap = tunable[target]
  if (!current || !swap) return columns
  return columns.map((column) => {
    if (column.id === current.id) return { ...column, order: swap.order }
    if (column.id === swap.id) return { ...column, order: current.order }
    return column
  })
}

export function headcountValue(mode: OrgHeadcountMode, direct: number, total: number): { total: number; direct: number | null } {
  if (mode === 'direct') return { total: direct, direct: null }
  return { total, direct }
}

/**
 * Search covers the name, the code and every attribute.
 * A filter keeps the matching departments and the path through their parents.
 * `null` means the table is not narrowed.
 */
export function visibleDepartmentIds(
  nodes: readonly RegistryNode[],
  needle: string,
  filters: readonly { id: OrgFilterId; value: string }[],
): Set<string> | null {
  const text = needle.trim().toLowerCase()
  const active = filters.filter((filter) => filter.value.trim() !== '')
  if (!text && active.length === 0) return null
  const matched = new Set<string>()
  for (const node of nodes) {
    if (text && !textHit(node, text)) continue
    if (!active.every((filter) => filterHit(nodes, node, filter.id, filter.value.trim()))) continue
    matched.add(node.id)
  }
  const keep = new Set<string>()
  for (const id of matched) {
    let cursor: string | null = id
    const seen = new Set<string>()
    while (cursor && !seen.has(cursor)) {
      seen.add(cursor)
      keep.add(cursor)
      cursor = nodes.find((node) => node.id === cursor)?.parentId ?? null
    }
  }
  return keep
}

function textHit(node: RegistryNode, needle: string): boolean {
  if (node.name.toLowerCase().includes(needle) || node.code.toLowerCase().includes(needle)) return true
  return Object.values(node.attributes).some((value) => value.toLowerCase().includes(needle))
}

function filterHit(nodes: readonly RegistryNode[], node: RegistryNode, id: OrgFilterId, value: string): boolean {
  if (id === 'name') return node.name.toLowerCase().includes(value.toLowerCase())
  if (id === 'code') return node.code.toLowerCase().includes(value.toLowerCase())
  if (id === 'type') return node.kindId === value
  if (id === 'parent') return node.id === value || descendsFrom(nodes, node.id, value)
  return false
}

function descendsFrom(nodes: readonly RegistryNode[], id: string, ancestorId: string): boolean {
  let cursor: string | null = id
  const seen = new Set<string>()
  while (cursor && !seen.has(cursor)) {
    seen.add(cursor)
    const parent: string | null = nodes.find((node) => node.id === cursor)?.parentId ?? null
    if (parent === ancestorId) return true
    cursor = parent
  }
  return false
}

/** Depth-first, each level sorted by name. Collapsed branches stay in the file. */
export function departmentsForExport<T extends RegistryNode>(nodes: readonly T[], keep: Set<string> | null): T[] {
  const visible = keep ? nodes.filter((node) => keep.has(node.id)) : [...nodes]
  const present = new Set(visible.map((node) => node.id))
  const byParent = new Map<string | null, T[]>()
  for (const node of visible) {
    const parent = node.parentId && present.has(node.parentId) ? node.parentId : null
    const list = byParent.get(parent) ?? []
    list.push(node)
    byParent.set(parent, list)
  }
  for (const list of byParent.values()) list.sort((left, right) => left.name.localeCompare(right.name, 'ru'))
  const rows: T[] = []
  const walk = (parentId: string | null) => {
    for (const node of byParent.get(parentId) ?? []) {
      rows.push(node)
      walk(node.id)
    }
  }
  walk(null)
  return rows
}

export function previewDepartments<T extends RegistryNode>(nodes: readonly T[], limit: number): Array<{ node: T; depth: number }> {
  const present = new Set(nodes.map((node) => node.id))
  const rows: Array<{ node: T; depth: number }> = []
  const walk = (parentId: string | null, depth: number) => {
    const children = nodes.filter((node) => (node.parentId && present.has(node.parentId) ? node.parentId === parentId : parentId === null))
    for (const node of children) {
      if (rows.length >= limit) return
      rows.push({ node, depth })
      walk(node.id, depth + 1)
    }
  }
  walk(null, 0)
  return rows
}
