import { schemeNodeKey, type OrgSchemeNodeKind, type OrgSchemePosition } from '../../../entities/personnel/model/org-scheme'
import type { OrgStructureConfig } from '../../../entities/personnel/model/org-structure'
import type { OrgStructureSnapshot } from '../../../entities/personnel/model/personnelApi'

/** Card size used by the automatic layout. The canvas uses the same width. */
export const SCHEME_NODE_WIDTH = 280
export const SCHEME_NODE_HEIGHT = 156
export const SCHEME_GAP_X = 64
export const SCHEME_GAP_Y = 28
export const SCHEME_ORIGIN = 40

export type SchemeItem = {
  key: string
  kind: OrgSchemeNodeKind
  id: string
  name: string
  code: string
  typeLabel: string
  parentKey: string | null
  staffCount: number | null
  aggregatedStaff: number | null
  occupancy: number | null
  directActual: number
  aggregatedActual: number
  hasChildren: boolean
}

export type SchemeEmployee = {
  id: string
  name: string
  lastName: string
  firstName: string
  position: string
  photo: string | null
  departmentIds: readonly string[]
  workplaceIds: readonly string[]
}

export type SchemePerson = {
  id: string
  name: string
  position: string
  photo: string | null
  workplaceName: string
  departmentName: string
  direct: boolean
}

export type SchemeSearchHit = {
  key: string
  kind: 'department' | 'workplace' | 'employee'
  id: string
  label: string
  description: string
}

type DepartmentRow = OrgStructureSnapshot['nodes'][number]
type WorkplaceRow = OrgStructureSnapshot['workplaces'][number]

export function buildSchemeItems(
  config: OrgStructureConfig,
  nodes: readonly DepartmentRow[],
  workplaces: readonly WorkplaceRow[],
  workplaceLabel: string,
): SchemeItem[] {
  const nodeIds = new Set(nodes.map((node) => node.id))
  const items: SchemeItem[] = nodes.map((node) => {
    const type = config.nodeTypes.find((item) => item.id === node.kindId)
    const parentKey = node.parentId && nodeIds.has(node.parentId) ? schemeNodeKey('department', node.parentId) : null
    return {
      key: schemeNodeKey('department', node.id),
      kind: 'department',
      id: node.id,
      name: node.name,
      code: node.code,
      typeLabel: type?.label ?? '',
      parentKey,
      staffCount: node.staffCount,
      aggregatedStaff: node.aggregatedStaff,
      occupancy: node.occupancy,
      directActual: node.directActual,
      aggregatedActual: node.aggregatedActual,
      hasChildren: false,
    }
  })
  for (const seat of workplaces) {
    const parentKey = seat.departmentId && nodeIds.has(seat.departmentId) ? schemeNodeKey('department', seat.departmentId) : null
    items.push({
      key: schemeNodeKey('workplace', seat.id),
      kind: 'workplace',
      id: seat.id,
      name: seat.name,
      code: '',
      typeLabel: workplaceLabel,
      parentKey,
      staffCount: null,
      aggregatedStaff: null,
      occupancy: null,
      directActual: 0,
      aggregatedActual: 0,
      hasChildren: false,
    })
  }
  const childCount = new Map<string, number>()
  for (const item of items) {
    if (!item.parentKey) continue
    childCount.set(item.parentKey, (childCount.get(item.parentKey) ?? 0) + 1)
  }
  return items.map((item) => ({ ...item, hasChildren: (childCount.get(item.key) ?? 0) > 0 }))
}

export function schemeEmployees(rows: OrgStructureSnapshot['employees']): SchemeEmployee[] {
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    lastName: row.lastName,
    firstName: row.firstName,
    position: row.position,
    photo: row.photo,
    departmentIds: row.departmentIds,
    workplaceIds: row.workplaceIds,
  }))
}

/** Departments at depth 3 and deeper start folded. A child of a child stays visible. */
export function defaultCollapsed(items: readonly SchemeItem[]): Set<string> {
  const depth = depthsOf(items)
  const collapsed = new Set<string>()
  for (const item of items) {
    if (item.kind === 'department' && item.hasChildren && (depth.get(item.key) ?? 0) >= 3) collapsed.add(item.key)
  }
  return collapsed
}

export function visibleSchemeItems(items: readonly SchemeItem[], collapsed: ReadonlySet<string>): SchemeItem[] {
  return items.filter((item) => !hiddenByCollapsedAncestor(item, items, collapsed))
}

export function schemeEdges(items: readonly SchemeItem[]): Array<{ id: string; source: string; target: string }> {
  const keys = new Set(items.map((item) => item.key))
  return items.flatMap((item) => {
    if (!item.parentKey || !keys.has(item.parentKey)) return []
    return [{ id: `${item.parentKey}->${item.key}`, source: item.parentKey, target: item.key }]
  })
}

export function expandAncestors(items: readonly SchemeItem[], key: string, collapsed: ReadonlySet<string>): Set<string> {
  const byKey = new Map(items.map((item) => [item.key, item]))
  const next = new Set(collapsed)
  let cursor = byKey.get(key)
  const seen = new Set<string>()
  while (cursor?.parentKey && !seen.has(cursor.parentKey)) {
    seen.add(cursor.parentKey)
    next.delete(cursor.parentKey)
    cursor = byKey.get(cursor.parentKey)
  }
  return next
}

/**
 * Left-to-right tree. Siblings stack vertically and a parent sits on the middle of its children.
 * The horizontal step is one card plus a short gap, including several roots.
 */
export function autoLayout(items: readonly SchemeItem[]): Map<string, { x: number; y: number }> {
  const children = new Map<string, SchemeItem[]>()
  const roots: SchemeItem[] = []
  const keys = new Set(items.map((item) => item.key))
  for (const item of items) {
    if (item.parentKey && keys.has(item.parentKey)) {
      const list = children.get(item.parentKey) ?? []
      list.push(item)
      children.set(item.parentKey, list)
    } else {
      roots.push(item)
    }
  }
  sortSiblings(roots)
  for (const list of children.values()) sortSiblings(list)
  const positions = new Map<string, { x: number; y: number }>()
  const place = (item: SchemeItem, x: number, y: number): number => {
    const kids = children.get(item.key) ?? []
    if (kids.length === 0) {
      positions.set(item.key, { x, y })
      return SCHEME_NODE_HEIGHT
    }
    let cursor = y
    for (const kid of kids) {
      const height = place(kid, x + SCHEME_NODE_WIDTH + SCHEME_GAP_X, cursor)
      cursor += height + SCHEME_GAP_Y
    }
    const total = cursor - y - SCHEME_GAP_Y
    positions.set(item.key, { x, y: y + Math.max(0, (total - SCHEME_NODE_HEIGHT) / 2) })
    return Math.max(total, SCHEME_NODE_HEIGHT)
  }
  let y = SCHEME_ORIGIN
  for (const root of roots) {
    const height = place(root, SCHEME_ORIGIN, y)
    y += height + SCHEME_GAP_Y * 2
  }
  return positions
}

/**
 * Saved coordinates win. A node without a saved point keeps the automatic place,
 * shifted by the same offset as its parent when that parent was moved.
 */
export function resolveSchemePositions(
  items: readonly SchemeItem[],
  saved: readonly OrgSchemePosition[],
): Map<string, { x: number; y: number }> {
  const savedMap = new Map(saved.map((point) => [schemeNodeKey(point.kind, point.id), { x: point.x, y: point.y }]))
  const automatic = autoLayout(items)
  const resolved = new Map(automatic)
  for (const item of items) {
    const point = savedMap.get(item.key)
    if (point) resolved.set(item.key, point)
  }
  for (const item of items) {
    if (savedMap.has(item.key) || !item.parentKey) continue
    const parentSaved = savedMap.get(item.parentKey)
    const parentAuto = automatic.get(item.parentKey)
    const selfAuto = automatic.get(item.key)
    const parentResolved = resolved.get(item.parentKey)
    if (!parentSaved || !parentAuto || !selfAuto || !parentResolved) continue
    resolved.set(item.key, {
      x: parentResolved.x + (selfAuto.x - parentAuto.x),
      y: parentResolved.y + (selfAuto.y - parentAuto.y),
    })
  }
  separateUnsaved(items, resolved, savedMap)
  return resolved
}

function overlaps(left: { x: number; y: number }, right: { x: number; y: number }): boolean {
  return left.x < right.x + SCHEME_NODE_WIDTH
    && left.x + SCHEME_NODE_WIDTH > right.x
    && left.y < right.y + SCHEME_NODE_HEIGHT
    && left.y + SCHEME_NODE_HEIGHT > right.y
}

/** A new card keeps the automatic slot only when that slot is free. Saved cards stay put. */
function separateUnsaved(
  items: readonly SchemeItem[],
  resolved: Map<string, { x: number; y: number }>,
  saved: ReadonlyMap<string, { x: number; y: number }>,
) {
  for (const item of items) {
    if (saved.has(item.key)) continue
    let point = resolved.get(item.key)
    if (!point) continue
    for (let step = 0; step < items.length; step += 1) {
      const blocked = [...resolved.entries()].some(([key, other]) => key !== item.key && overlaps(point!, other))
      if (!blocked) break
      point = { x: point.x, y: point.y + SCHEME_NODE_HEIGHT + SCHEME_GAP_Y }
    }
    resolved.set(item.key, point)
  }
}

export function positionsEqual(
  left: ReadonlyMap<string, { x: number; y: number }>,
  right: ReadonlyMap<string, { x: number; y: number }>,
): boolean {
  if (left.size !== right.size) return false
  for (const [key, point] of left) {
    const other = right.get(key)
    if (!other || Math.round(point.x) !== Math.round(other.x) || Math.round(point.y) !== Math.round(other.y)) return false
  }
  return true
}

export function searchScheme(
  items: readonly SchemeItem[],
  employees: readonly SchemeEmployee[],
  query: string,
): SchemeSearchHit[] {
  const needle = query.trim().toLocaleLowerCase('ru')
  if (!needle) return []
  const byDepartment = new Map(items.filter((item) => item.kind === 'department').map((item) => [item.id, item]))
  const byWorkplace = new Map(items.filter((item) => item.kind === 'workplace').map((item) => [item.id, item]))
  const hits: SchemeSearchHit[] = []
  for (const item of items) {
    if (item.kind === 'department' && includesAny(needle, item.name, item.code)) {
      hits.push({ key: item.key, kind: 'department', id: item.id, label: item.name, description: item.code })
    }
    if (item.kind === 'workplace' && includesAny(needle, item.name)) {
      const parent = item.parentKey ? items.find((candidate) => candidate.key === item.parentKey) : null
      hits.push({ key: item.key, kind: 'workplace', id: item.id, label: item.name, description: parent?.name ?? item.typeLabel })
    }
  }
  for (const person of employees) {
    if (!includesAny(needle, person.name, person.lastName, person.firstName)) continue
    const seen = new Set<string>()
    for (const departmentId of person.departmentIds) {
      const item = byDepartment.get(departmentId)
      if (!item || seen.has(item.key)) continue
      seen.add(item.key)
      hits.push({ key: item.key, kind: 'employee', id: person.id, label: person.name, description: joinDescription(person.position, item.name) })
    }
    for (const workplaceId of person.workplaceIds) {
      const item = byWorkplace.get(workplaceId)
      if (!item || seen.has(item.key)) continue
      seen.add(item.key)
      hits.push({ key: item.key, kind: 'employee', id: person.id, label: person.name, description: joinDescription(person.position, item.name) })
    }
  }
  return hits.slice(0, 20)
}

/** Unique people of a department subtree. Direct means assigned to this department or its own workplaces. */
export function peopleInDepartment(
  departmentId: string,
  items: readonly SchemeItem[],
  employees: readonly SchemeEmployee[],
): SchemePerson[] {
  const subtree = departmentSubtree(departmentId, items)
  const ownSeats = new Set(items.filter((item) => item.kind === 'workplace' && item.parentKey === schemeNodeKey('department', departmentId)).map((item) => item.id))
  const subtreeSeats = new Set(items.flatMap((item) => {
    if (item.kind !== 'workplace' || !item.parentKey) return []
    const parentId = departmentIdOfKey(item.parentKey)
    return parentId && subtree.has(parentId) ? [item.id] : []
  }))
  const workplaceName = new Map(items.filter((item) => item.kind === 'workplace').map((item) => [item.id, item.name]))
  const departmentName = new Map(items.filter((item) => item.kind === 'department').map((item) => [item.id, item.name]))
  const people: SchemePerson[] = []
  const seen = new Set<string>()
  for (const person of employees) {
    const departmentHit = person.departmentIds.find((id) => subtree.has(id))
    const workplaceHit = person.workplaceIds.find((id) => subtreeSeats.has(id))
    if (!departmentHit && !workplaceHit) continue
    if (seen.has(person.id)) continue
    seen.add(person.id)
    const direct = person.departmentIds.includes(departmentId) || person.workplaceIds.some((id) => ownSeats.has(id))
    const workplace = person.workplaceIds.find((id) => subtreeSeats.has(id))
    const nestedDepartment = person.departmentIds.find((id) => subtree.has(id) && id !== departmentId)
    people.push({
      id: person.id,
      name: person.name,
      position: person.position,
      photo: person.photo,
      workplaceName: workplace ? workplaceName.get(workplace) ?? '' : '',
      departmentName: nestedDepartment ? departmentName.get(nestedDepartment) ?? '' : '',
      direct,
    })
  }
  people.sort((left, right) => left.name.localeCompare(right.name, 'ru') || left.id.localeCompare(right.id))
  return people
}

export function peopleAtWorkplace(workplaceId: string, employees: readonly SchemeEmployee[]): SchemePerson[] {
  return employees
    .filter((person) => person.workplaceIds.includes(workplaceId))
    .map((person) => ({
      id: person.id,
      name: person.name,
      position: person.position,
      photo: person.photo,
      workplaceName: '',
      departmentName: '',
      direct: true,
    }))
    .sort((left, right) => left.name.localeCompare(right.name, 'ru') || left.id.localeCompare(right.id))
}

function departmentSubtree(departmentId: string, items: readonly SchemeItem[]): Set<string> {
  const children = new Map<string, string[]>()
  for (const item of items) {
    if (item.kind !== 'department' || !item.parentKey) continue
    const parentId = departmentIdOfKey(item.parentKey)
    if (!parentId) continue
    const list = children.get(parentId) ?? []
    list.push(item.id)
    children.set(parentId, list)
  }
  const ids = new Set<string>()
  const walk = (id: string) => {
    if (ids.has(id)) return
    ids.add(id)
    for (const child of children.get(id) ?? []) walk(child)
  }
  walk(departmentId)
  return ids
}

function departmentIdOfKey(key: string): string | null {
  return key.startsWith('department:') ? key.slice('department:'.length) : null
}

/** Parent for a department created from a canvas card. A workplace cannot contain children, so the new department joins its parent. */
export function schemeAddParentId(item: Pick<SchemeItem, 'kind' | 'id' | 'parentKey'>): string | null {
  if (item.kind === 'department') return item.id
  return item.parentKey ? departmentIdOfKey(item.parentKey) : null
}

function depthsOf(items: readonly SchemeItem[]): Map<string, number> {
  const byKey = new Map(items.map((item) => [item.key, item]))
  const depth = new Map<string, number>()
  const visit = (item: SchemeItem, seen: Set<string>): number => {
    const known = depth.get(item.key)
    if (known != null) return known
    if (!item.parentKey || seen.has(item.key) || !byKey.has(item.parentKey)) {
      depth.set(item.key, 0)
      return 0
    }
    seen.add(item.key)
    const value = visit(byKey.get(item.parentKey) as SchemeItem, seen) + 1
    depth.set(item.key, value)
    return value
  }
  for (const item of items) visit(item, new Set())
  return depth
}

function hiddenByCollapsedAncestor(item: SchemeItem, items: readonly SchemeItem[], collapsed: ReadonlySet<string>): boolean {
  const byKey = new Map(items.map((candidate) => [candidate.key, candidate]))
  let parent = item.parentKey
  const seen = new Set<string>()
  while (parent && !seen.has(parent)) {
    if (collapsed.has(parent)) return true
    seen.add(parent)
    parent = byKey.get(parent)?.parentKey ?? null
  }
  return false
}

function sortSiblings(items: SchemeItem[]) {
  items.sort((left, right) => {
    if (left.kind !== right.kind) return left.kind === 'department' ? -1 : 1
    return left.name.localeCompare(right.name, 'ru') || left.key.localeCompare(right.key)
  })
}

function includesAny(needle: string, ...values: string[]): boolean {
  return values.some((value) => value.toLocaleLowerCase('ru').includes(needle))
}

function joinDescription(position: string, place: string): string {
  return [position, place].filter(Boolean).join(' · ')
}
