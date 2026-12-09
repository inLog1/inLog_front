import type { Department, PersonnelValue, Workplace } from './types'

/**
 * Configuration is per organization and is not a second department registry.
 * Working nodes stay Department and Workplace records.
 *
 * Headcount:
 * - Direct staff is Department.staffCount. Null means the plan is unknown. Zero is an empty plan.
 * - Direct actual is the set of non-archived employees linked to this department by the personnel
 *   department field or by a workplace that belongs to this department. One employee is one person.
 * - Aggregated actual is that set over the department and its active descendants, not a sum of
 *   child counters. A person assigned both to a parent and to a nested workplace is counted once.
 * - Aggregated staff sums staffCount over the same subtree only when every node has a number.
 *   One unknown plan makes the aggregate unknown.
 * - Occupancy is round(aggregated actual / aggregated staff * 100). It is null when staff is
 *   null or zero, including a zero plan with a zero or positive actual.
 * - Organization totals use the same rules over every active department, with employees de-duplicated.
 */

export const ORG_ICON_KEYS = ['building', 'layers', 'users', 'briefcase'] as const
export type OrgIconKey = (typeof ORG_ICON_KEYS)[number]

export const ORG_TAB_KEYS = ['general', 'children', 'employees', 'workplaces'] as const
export type OrgTabKey = (typeof ORG_TAB_KEYS)[number]

export const ORG_COLUMN_IDS = ['name', 'code', 'type', 'staff', 'actual', 'occupancy'] as const
export type OrgColumnId = (typeof ORG_COLUMN_IDS)[number]

export const ORG_FIELD_KINDS = ['text', 'number', 'directory'] as const
export type OrgFieldKind = (typeof ORG_FIELD_KINDS)[number]

export type OrgNodeType = {
  id: string
  key: string
  label: string
  description: string
  iconKey: OrgIconKey
  order: number
  system: boolean
  allowRoot: boolean
  /** Includes its own id only when the same type may nest in itself. */
  parentTypeIds: string[]
  allowWorkplaces: boolean
}

export type OrgCardField = {
  id: string
  typeId: string
  key: string
  label: string
  kind: OrgFieldKind
  directoryKey: string | null
  required: boolean
  visible: boolean
  editable: boolean
  system: boolean
  order: number
  archived: boolean
}

export type OrgColumn = {
  /** A system column id, or the id of a card field shown in the registry. */
  id: string
  label: string
  visible: boolean
  order: number
}

export function isOrgSystemColumn(id: string): id is OrgColumnId {
  return (ORG_COLUMN_IDS as readonly string[]).includes(id)
}

export const ORG_FILTER_IDS = ['name', 'code', 'parent', 'type'] as const
export type OrgFilterId = (typeof ORG_FILTER_IDS)[number]
export type OrgHeadcountMode = 'nested' | 'direct'

/** How the department table looks. Node types and card fields stay on the same config. */
export type OrgRegistrySettings = {
  searchVisible: boolean
  filters: Array<{ id: OrgFilterId; place: 'table' }>
  headcount: OrgHeadcountMode
  exportEnabled: boolean
}

export function defaultOrgRegistry(): OrgRegistrySettings {
  return { searchVisible: true, filters: [], headcount: 'nested', exportEnabled: false }
}

export function ensureOrgRegistry(config: OrgStructureConfig): OrgStructureConfig {
  const registry = registryFrom(config.registry)
  if (JSON.stringify(config.registry) === JSON.stringify(registry)) return config
  return { ...config, registry }
}

function registryFrom(value: unknown): OrgRegistrySettings {
  const fallback = defaultOrgRegistry()
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fallback
  const row = value as Record<string, unknown>
  if (typeof row.searchVisible !== 'boolean' || typeof row.exportEnabled !== 'boolean') return fallback
  if (row.headcount !== 'nested' && row.headcount !== 'direct') return fallback
  if (!Array.isArray(row.filters) || row.filters.length > ORG_FILTER_IDS.length) return fallback
  const filters: OrgRegistrySettings['filters'] = []
  const seen = new Set<string>()
  for (const item of row.filters) {
    if (!item || typeof item !== 'object') return fallback
    const id = (item as { id?: unknown }).id
    const place = (item as { place?: unknown }).place
    if (typeof id !== 'string' || !ORG_FILTER_IDS.includes(id as OrgFilterId) || seen.has(id) || place !== 'table') return fallback
    seen.add(id)
    filters.push({ id: id as OrgFilterId, place: 'table' })
  }
  return { searchVisible: row.searchVisible, exportEnabled: row.exportEnabled, headcount: row.headcount, filters }
}

export type OrgTabSetting = {
  typeId: string
  key: OrgTabKey
  visible: boolean
}

export type OrgStructureConfig = {
  organizationId: number
  revision: number
  nodeTypes: OrgNodeType[]
  fields: OrgCardField[]
  columns: OrgColumn[]
  tabs: OrgTabSetting[]
  metrics: { staff: boolean; actual: boolean; occupancy: boolean }
  searchFieldIds: string[]
  registry: OrgRegistrySettings
}

export type OrgAssignment = {
  employeeId: string
  departmentIds: readonly string[]
  workplaceIds: readonly string[]
}

export type OrgHeadcount = {
  directActual: number
  aggregatedActual: number
  aggregatedStaff: number | null
  occupancy: number | null
}

export type PlacementIssue =
  | 'cycle'
  | 'invalid_parent'
  | 'invalid_type'
  | 'invalid_nesting'
  | 'root_forbidden'
  | 'workplaces_forbidden'

const TYPE_ID = /^ont:[1-9]\d*:[0-9a-z-]{1,80}$/i
const FIELD_ID = /^osf:[1-9]\d*:[0-9a-z-]{1,80}$/i
const TYPE_KEY = /^[a-z][a-z0-9-]{0,40}$/

export function orgTypeId(organizationId: number, key: string): string {
  return `ont:${organizationId}:${key}`
}

export function defaultOrgConfig(organizationId: number): OrgStructureConfig {
  const specs: Array<{ key: string; label: string; iconKey: OrgIconKey; allowWorkplaces: boolean }> = [
    { key: 'unspecified', label: 'Не указан', iconKey: 'layers', allowWorkplaces: true },
    { key: 'center', label: 'Центр', iconKey: 'building', allowWorkplaces: true },
    { key: 'direction', label: 'Направление', iconKey: 'layers', allowWorkplaces: true },
    { key: 'laboratory', label: 'Лаборатория', iconKey: 'building', allowWorkplaces: false },
    { key: 'department', label: 'Отдел', iconKey: 'layers', allowWorkplaces: true },
    { key: 'group', label: 'Группа', iconKey: 'users', allowWorkplaces: true },
    { key: 'service', label: 'Служба', iconKey: 'briefcase', allowWorkplaces: true },
    { key: 'division', label: 'Дивизион', iconKey: 'building', allowWorkplaces: true },
  ]
  const parentTypeIds = specs.map((spec) => orgTypeId(organizationId, spec.key))
  const nodeTypes: OrgNodeType[] = specs.map((spec, index) => ({
    id: orgTypeId(organizationId, spec.key),
    key: spec.key,
    label: spec.label,
    description: '',
    iconKey: spec.iconKey,
    order: index + 1,
    system: false,
    allowRoot: true,
    parentTypeIds,
    allowWorkplaces: spec.allowWorkplaces,
  }))
  return {
    organizationId,
    revision: 0,
    nodeTypes,
    fields: [],
    columns: [
      { id: 'name', label: 'Подразделение', visible: true, order: 1 },
      { id: 'code', label: 'Код', visible: true, order: 2 },
      { id: 'type', label: 'Тип', visible: true, order: 3 },
      { id: 'staff', label: 'Штат', visible: true, order: 4 },
      { id: 'actual', label: 'Факт', visible: true, order: 5 },
      { id: 'occupancy', label: 'Укомплектованность', visible: true, order: 6 },
    ],
    tabs: nodeTypes.flatMap((type) => ORG_TAB_KEYS.map((key) => ({ typeId: type.id, key, visible: true }))),
    metrics: { staff: true, actual: true, occupancy: true },
    searchFieldIds: [],
    registry: defaultOrgRegistry(),
  }
}

export function resolveOrgConfig(
  stored: readonly OrgStructureConfig[] | undefined,
  organizationId: number,
): OrgStructureConfig {
  const fallback = defaultOrgConfig(organizationId)
  const current = stored?.find((item) => item.organizationId === organizationId)
  if (!current) return fallback
  return ensureOrgRegistry(withAnyDepartmentParent(withOpenParents(withMissingStarterTypes(current, fallback))))
}

function withMissingStarterTypes(current: OrgStructureConfig, fallback: OrgStructureConfig): OrgStructureConfig {
  const labelOf = (value: string) => value.trim().toLocaleLowerCase('ru')
  const missing = fallback.nodeTypes.filter((type) => !current.nodeTypes.some((item) =>
    item.key === type.key || labelOf(item.label) === labelOf(type.label),
  ))
  if (missing.length === 0) return current
  const ids = [...current.nodeTypes.map((type) => type.id), ...missing.map((type) => type.id)]
  const starterKeys = new Set(fallback.nodeTypes.map((type) => type.key))
  const nodeTypes = [
    ...current.nodeTypes.map((type) => ({
      ...type,
      allowRoot: starterKeys.has(type.key) ? true : type.allowRoot,
      parentTypeIds: [...new Set([...type.parentTypeIds, ...ids])],
    })),
    ...missing.map((type) => ({ ...type, allowRoot: true, parentTypeIds: ids })),
  ]
  return {
    ...current,
    nodeTypes,
    tabs: [
      ...current.tabs,
      ...missing.flatMap((type) => ORG_TAB_KEYS.map((key) => ({ typeId: type.id, key, visible: true }))),
    ],
  }
}

/**
 * A saved chain such as laboratory → department → group stops the next level:
 * a department is already someone's parent, so it is not a dead end, but it still
 * refuses another department. Any department can contain any department.
 */
function withAnyDepartmentParent(config: OrgStructureConfig): OrgStructureConfig {
  const ids = config.nodeTypes.map((type) => type.id)
  if (config.nodeTypes.every((type) => ids.every((id) => type.parentTypeIds.includes(id)))) return config
  return {
    ...config,
    nodeTypes: config.nodeTypes.map((type) => ({
      ...type,
      parentTypeIds: [...new Set([...type.parentTypeIds, ...ids])],
    })),
  }
}

/** A type that no rule names as a parent is a dead end: nothing can be created under it. */
function withOpenParents(config: OrgStructureConfig): OrgStructureConfig {
  const accepted = new Set(config.nodeTypes.flatMap((type) => type.parentTypeIds))
  const closed = config.nodeTypes.map((type) => type.id).filter((id) => !accepted.has(id))
  if (closed.length === 0) return config
  return {
    ...config,
    nodeTypes: config.nodeTypes.map((type) => ({
      ...type,
      parentTypeIds: [...new Set([...type.parentTypeIds, ...closed])],
    })),
  }
}

export function occupancyOf(actual: number, staff: number | null): number | null {
  if (staff == null || staff <= 0) return null
  return Math.round((actual / staff) * 100)
}

function activeDepartments(departments: readonly Department[], organizationId: number): Department[] {
  return departments.filter((item) => item.organizationId === organizationId && !item.archived)
}

export function departmentPlacement(
  config: OrgStructureConfig,
  departments: readonly Pick<Department, 'id' | 'organizationId' | 'parentId' | 'kindId' | 'archived'>[],
  organizationId: number,
  departmentId: string,
  parentId: string | null,
  kindId: string | null,
): PlacementIssue | null {
  if (parentId === departmentId) return 'cycle'
  if (parentId != null) {
    const parent = departments.find((item) => item.id === parentId)
    if (!parent || parent.organizationId !== organizationId) return 'invalid_parent'
    if (parent.archived) return 'invalid_parent'
    const seen = new Set<string>([departmentId])
    let cursor: string | null = parentId
    while (cursor) {
      if (seen.has(cursor)) return 'cycle'
      seen.add(cursor)
      const node = departments.find((item) => item.id === cursor)
      if (!node || node.organizationId !== organizationId) return 'invalid_parent'
      cursor = node.parentId
    }
  }
  if (!kindId) return null
  const type = config.nodeTypes.find((item) => item.id === kindId)
  if (!type) return 'invalid_type'
  if (parentId == null) return type.allowRoot ? null : 'root_forbidden'
  const parent = departments.find((item) => item.id === parentId)
  if (!parent?.kindId) return null
  const parentKindId = parent.kindId
  if (type.parentTypeIds.includes(parentKindId)) return null
  const parentIsAllowed = config.nodeTypes.some((item) => item.parentTypeIds.includes(parentKindId))
  return parentIsAllowed ? 'invalid_nesting' : null
}

export function workplacePlacement(
  config: OrgStructureConfig,
  departments: readonly Pick<Department, 'id' | 'organizationId' | 'kindId' | 'archived'>[],
  organizationId: number,
  departmentId: string | null,
): PlacementIssue | null {
  if (departmentId == null) return null
  const department = departments.find((item) => item.id === departmentId && item.organizationId === organizationId)
  if (!department || department.archived) return 'invalid_parent'
  if (!department.kindId) return null
  const type = config.nodeTypes.find((item) => item.id === department.kindId)
  if (!type || !type.allowWorkplaces) return 'workplaces_forbidden'
  return null
}

function subtree(id: string, byParent: Map<string, string[]>): string[] {
  const ids = [id]
  for (const child of byParent.get(id) ?? []) ids.push(...subtree(child, byParent))
  return ids
}

export function headcountFor(
  departments: readonly Department[],
  workplaces: readonly Pick<Workplace, 'id' | 'organizationId' | 'departmentId' | 'archived'>[],
  assignments: readonly OrgAssignment[],
  organizationId: number,
): { byId: Map<string, OrgHeadcount>; totals: { staff: number | null; actual: number; occupancy: number | null } } {
  const nodes = activeDepartments(departments, organizationId)
  const byParent = new Map<string, string[]>()
  for (const node of nodes) {
    if (!node.parentId || !nodes.some((item) => item.id === node.parentId)) continue
    const list = byParent.get(node.parentId) ?? []
    list.push(node.id)
    byParent.set(node.parentId, list)
  }
  const seats = workplaces.filter((item) => item.organizationId === organizationId && !item.archived)
  const seatDepartment = new Map(seats.map((item) => [item.id, item.departmentId]))
  const resolved = assignments.map((assignment) => {
    const direct = new Set<string>()
    for (const departmentId of assignment.departmentIds) {
      if (nodes.some((item) => item.id === departmentId)) direct.add(departmentId)
    }
    for (const workplaceId of assignment.workplaceIds) {
      const departmentId = seatDepartment.get(workplaceId)
      if (departmentId && nodes.some((item) => item.id === departmentId)) direct.add(departmentId)
    }
    return { employeeId: assignment.employeeId, direct }
  })
  const byId = new Map<string, OrgHeadcount>()
  for (const node of nodes) {
    const ids = subtree(node.id, byParent)
    const idSet = new Set(ids)
    const aggregatedActual = new Set(resolved.filter((item) => [...item.direct].some((departmentId) => idSet.has(departmentId))).map((item) => item.employeeId)).size
    const directActual = new Set(resolved.filter((item) => item.direct.has(node.id)).map((item) => item.employeeId)).size
    let aggregatedStaff: number | null = 0
    for (const id of ids) {
      const staff = nodes.find((item) => item.id === id)?.staffCount
      if (typeof staff !== 'number') {
        aggregatedStaff = null
        break
      }
      aggregatedStaff += staff
    }
    byId.set(node.id, {
      directActual,
      aggregatedActual,
      aggregatedStaff,
      occupancy: occupancyOf(aggregatedActual, aggregatedStaff),
    })
  }
  const actual = new Set(resolved.filter((item) => item.direct.size > 0).map((item) => item.employeeId)).size
  let staffTotal = 0
  let staffKnown = nodes.length > 0
  for (const node of nodes) {
    if (typeof node.staffCount !== 'number') {
      staffKnown = false
      break
    }
    staffTotal += node.staffCount
  }
  const staff = staffKnown ? staffTotal : null
  return { byId, totals: { staff, actual, occupancy: occupancyOf(actual, staff) } }
}

export type ConfigIssue = { code: 'invalid_value' | 'type_in_use' | 'field_in_use' | 'rule_conflict'; reasons?: string[] }

function textOf(value: unknown, max: number, required: boolean): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if ((required && !trimmed) || trimmed.length > max) return null
  return trimmed
}

export function parseOrgConfig(
  organizationId: number,
  raw: unknown,
  previous: OrgStructureConfig | null,
): { config: Omit<OrgStructureConfig, 'revision'> } | ConfigIssue {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { code: 'invalid_value' }
  const body = raw as Record<string, unknown>
  if (!Array.isArray(body.nodeTypes) || body.nodeTypes.length === 0 || body.nodeTypes.length > 30) return { code: 'invalid_value' }
  const nodeTypes: OrgNodeType[] = []
  for (const item of body.nodeTypes) {
    if (!item || typeof item !== 'object') return { code: 'invalid_value' }
    const row = item as Record<string, unknown>
    const id = textOf(row.id, 100, true)
    const key = textOf(row.key, 41, true)
    const label = textOf(row.label, 80, true)
    const description = textOf(row.description ?? '', 300, false)
    if (!id || !TYPE_ID.test(id) || !id.startsWith(`ont:${organizationId}:`)) return { code: 'invalid_value' }
    if (!key || !TYPE_KEY.test(key) || !label || description == null) return { code: 'invalid_value' }
    if (typeof row.order !== 'number' || !Number.isInteger(row.order)) return { code: 'invalid_value' }
    if (typeof row.system !== 'boolean' || typeof row.allowRoot !== 'boolean' || typeof row.allowWorkplaces !== 'boolean') return { code: 'invalid_value' }
    if (!ORG_ICON_KEYS.includes(row.iconKey as OrgIconKey)) return { code: 'invalid_value' }
    if (!Array.isArray(row.parentTypeIds) || row.parentTypeIds.some((parent) => typeof parent !== 'string')) return { code: 'invalid_value' }
    const parentTypeIds = [...new Set(row.parentTypeIds as string[])]
    const prior = previous?.nodeTypes.find((type) => type.id === id)
    if (prior?.system && (!row.system || prior.key !== key)) return { code: 'invalid_value' }
    if (!prior && row.system) return { code: 'invalid_value' }
    nodeTypes.push({
      id,
      key,
      label,
      description,
      iconKey: row.iconKey as OrgIconKey,
      order: row.order,
      system: row.system,
      allowRoot: row.allowRoot,
      parentTypeIds,
      allowWorkplaces: row.allowWorkplaces,
    })
  }
  if (new Set(nodeTypes.map((item) => item.id)).size !== nodeTypes.length) return { code: 'invalid_value' }
  if (new Set(nodeTypes.map((item) => item.key)).size !== nodeTypes.length) return { code: 'invalid_value' }
  const typeIds = new Set(nodeTypes.map((item) => item.id))
  if (nodeTypes.some((item) => item.parentTypeIds.some((parent) => !typeIds.has(parent)))) return { code: 'invalid_value' }
  for (const prior of previous?.nodeTypes ?? []) {
    if (prior.system && !typeIds.has(prior.id)) return { code: 'type_in_use', reasons: [prior.label] }
  }

  const fields: OrgCardField[] = []
  if (!Array.isArray(body.fields) || body.fields.length > 40) return { code: 'invalid_value' }
  for (const item of body.fields) {
    if (!item || typeof item !== 'object') return { code: 'invalid_value' }
    const row = item as Record<string, unknown>
    const id = textOf(row.id, 120, true)
    const key = textOf(row.key, 41, true)
    const label = textOf(row.label, 80, true)
    const typeId = textOf(row.typeId, 100, true)
    if (!id || !FIELD_ID.test(id) || !id.startsWith(`osf:${organizationId}:`)) return { code: 'invalid_value' }
    if (!key || !TYPE_KEY.test(key) || !label || !typeId || !typeIds.has(typeId)) return { code: 'invalid_value' }
    if (!ORG_FIELD_KINDS.includes(row.kind as OrgFieldKind)) return { code: 'invalid_value' }
    if (typeof row.required !== 'boolean' || typeof row.visible !== 'boolean' || typeof row.editable !== 'boolean' || typeof row.archived !== 'boolean' || row.system !== false) return { code: 'invalid_value' }
    if (typeof row.order !== 'number' || !Number.isInteger(row.order)) return { code: 'invalid_value' }
    const directoryKey = row.directoryKey == null ? null : textOf(row.directoryKey, 80, true)
    if (row.kind === 'directory' && !directoryKey) return { code: 'invalid_value' }
    if (directoryKey === null && row.directoryKey != null && row.kind === 'directory') return { code: 'invalid_value' }
    fields.push({
      id,
      typeId,
      key,
      label,
      kind: row.kind as OrgFieldKind,
      directoryKey: row.kind === 'directory' ? directoryKey : null,
      required: row.required,
      visible: row.visible,
      editable: row.editable,
      system: false,
      order: row.order,
      archived: row.archived,
    })
  }
  if (new Set(fields.map((item) => item.id)).size !== fields.length) return { code: 'invalid_value' }

  if (!Array.isArray(body.columns) || body.columns.length < ORG_COLUMN_IDS.length || body.columns.length > ORG_COLUMN_IDS.length + 40) {
    return { code: 'invalid_value' }
  }
  const columns: OrgColumn[] = []
  const seenColumns = new Set<string>()
  for (const item of body.columns) {
    if (!item || typeof item !== 'object') return { code: 'invalid_value' }
    const row = item as Record<string, unknown>
    const id = textOf(row.id, 120, true)
    const label = textOf(row.label, 80, true)
    if (!id || !label || seenColumns.has(id)) return { code: 'invalid_value' }
    if (typeof row.visible !== 'boolean' || typeof row.order !== 'number' || !Number.isInteger(row.order)) return { code: 'invalid_value' }
    if (!isOrgSystemColumn(id) && !fields.some((field) => field.id === id)) return { code: 'invalid_value' }
    seenColumns.add(id)
    columns.push({ id, label, visible: row.visible, order: row.order })
  }
  if (!ORG_COLUMN_IDS.every((id) => seenColumns.has(id))) return { code: 'invalid_value' }
  if (!columns.find((item) => item.id === 'name')?.visible) return { code: 'invalid_value' }

  const metrics = body.metrics
  if (!metrics || typeof metrics !== 'object') return { code: 'invalid_value' }
  const metricRow = metrics as Record<string, unknown>
  if (typeof metricRow.staff !== 'boolean' || typeof metricRow.actual !== 'boolean' || typeof metricRow.occupancy !== 'boolean') return { code: 'invalid_value' }

  const tabs: OrgTabSetting[] = []
  if (!Array.isArray(body.tabs)) return { code: 'invalid_value' }
  for (const item of body.tabs) {
    if (!item || typeof item !== 'object') return { code: 'invalid_value' }
    const row = item as Record<string, unknown>
    if (typeof row.typeId !== 'string' || !typeIds.has(row.typeId)) return { code: 'invalid_value' }
    if (!ORG_TAB_KEYS.includes(row.key as OrgTabKey) || typeof row.visible !== 'boolean') return { code: 'invalid_value' }
    if (row.key === 'general' && !row.visible) return { code: 'invalid_value' }
    tabs.push({ typeId: row.typeId, key: row.key as OrgTabKey, visible: row.visible })
  }
  for (const type of nodeTypes) {
    for (const key of ORG_TAB_KEYS) {
      if (!tabs.some((item) => item.typeId === type.id && item.key === key)) {
        tabs.push({ typeId: type.id, key, visible: true })
      }
    }
  }

  const fieldIds = new Set(fields.map((item) => item.id))
  if (!Array.isArray(body.searchFieldIds) || body.searchFieldIds.some((item) => typeof item !== 'string' || !fieldIds.has(item))) {
    return { code: 'invalid_value' }
  }
  const registry = readRegistry(body.registry)
  if (!registry) return { code: 'invalid_value' }

  return {
    config: {
      organizationId,
      nodeTypes,
      fields,
      columns,
      tabs,
      metrics: { staff: metricRow.staff, actual: metricRow.actual, occupancy: metricRow.occupancy },
      searchFieldIds: [...new Set(body.searchFieldIds as string[])],
      registry,
    },
  }
}

/** A missing registry keeps the previous table. A present registry must be complete. */
function readRegistry(value: unknown): OrgRegistrySettings | null {
  if (value == null) return defaultOrgRegistry()
  const registry = registryFrom(value)
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const row = value as Record<string, unknown>
  if (typeof row.searchVisible !== 'boolean' || typeof row.exportEnabled !== 'boolean') return null
  if (row.headcount !== 'nested' && row.headcount !== 'direct') return null
  if (!Array.isArray(row.filters)) return null
  if (registry.filters.length !== row.filters.length) return null
  return registry
}

export function configConflicts(
  config: Omit<OrgStructureConfig, 'revision'> | OrgStructureConfig,
  departments: readonly Department[],
  workplaces: readonly Workplace[],
  previous: OrgStructureConfig | null,
): ConfigIssue | null {
  const removedTypes = (previous?.nodeTypes ?? []).filter((type) => !config.nodeTypes.some((item) => item.id === type.id))
  const usedTypes = removedTypes.filter((type) => departments.some((item) => item.organizationId === config.organizationId && item.kindId === type.id))
  if (usedTypes.length > 0) return { code: 'type_in_use', reasons: usedTypes.map((item) => item.label) }
  const removedFields = (previous?.fields ?? []).filter((field) => !config.fields.some((item) => item.id === field.id))
  const usedFields = removedFields.filter((field) => departments.some((item) => item.organizationId === config.organizationId && (item.attributes?.[field.id] ?? '').trim() !== ''))
  if (usedFields.length > 0) return { code: 'field_in_use', reasons: usedFields.map((item) => item.label) }
  const full = { ...config, revision: previous?.revision ?? 0 }
  const reasons: string[] = []
  for (const node of departments) {
    if (node.organizationId !== config.organizationId || node.archived || !node.kindId) continue
    const issue = departmentPlacement(full, departments, config.organizationId, node.id, node.parentId, node.kindId)
    if (issue) reasons.push(node.name)
  }
  for (const seat of workplaces) {
    if (seat.organizationId !== config.organizationId || seat.archived) continue
    const issue = workplacePlacement(full, departments, config.organizationId, seat.departmentId)
    if (issue) reasons.push(seat.name)
  }
  return reasons.length > 0 ? { code: 'rule_conflict', reasons } : null
}

/**
 * Active child departments and active workplaces block archiving.
 * An active employee assignment does not: the personnel copy says archiving keeps that link,
 * and only deletion is refused while people are assigned.
 * ORG-DEC-001 asked to block active employees as well. That change is not applied:
 * the personnel model and the department card keep the assignment on archive.
 */
export function departmentArchiveBlock(
  departments: readonly Pick<Department, 'id' | 'organizationId' | 'parentId' | 'archived'>[],
  workplaces: readonly Pick<Workplace, 'organizationId' | 'departmentId' | 'archived'>[],
  organizationId: number,
  departmentId: string,
): 'active_children' | null {
  const child = departments.some((item) => item.organizationId === organizationId && item.parentId === departmentId && !item.archived)
  const seat = workplaces.some((item) => item.organizationId === organizationId && item.departmentId === departmentId && !item.archived)
  return child || seat ? 'active_children' : null
}

type AssignmentCarrier = {
  organizationId: number
  archived: boolean
  values: Readonly<Record<string, PersonnelValue>>
  rows?: readonly { values: Readonly<Record<string, PersonnelValue>> }[]
}

function carries(employee: AssignmentCarrier, fieldId: string, targetId: string): boolean {
  if (employee.values[fieldId] === targetId) return true
  return (employee.rows ?? []).some((row) => row.values[fieldId] === targetId)
}

/** Active employees block workplace archive and delete. Archived employees keep their historical link. */
export function workplaceArchiveBlock(
  employees: readonly AssignmentCarrier[],
  organizationId: number,
  fieldId: string,
  workplaceId: string,
): 'in_use' | null {
  const used = employees.some((employee) => employee.organizationId === organizationId && !employee.archived && carries(employee, fieldId, workplaceId))
  return used ? 'in_use' : null
}

/**
 * A workplace move must not leave an active employee whose department disagrees with the workplace.
 * The employee card already rejects that pair (`workplace_department`). A workplace without a
 * department does not constrain the employee, and an employee without a department does not
 * constrain the workplace. Archived employees keep the historical link and do not block the move.
 * Callers skip this when the department id is unchanged, so a rename stays free.
 */
export function workplaceMoveConflicts<T extends AssignmentCarrier>(
  employees: readonly T[],
  organizationId: number,
  workplaceFieldId: string,
  departmentFieldId: string,
  workplaceId: string,
  nextDepartmentId: string | null,
): T[] {
  if (!nextDepartmentId) return []
  return employees.filter((employee) => {
    if (employee.organizationId !== organizationId || employee.archived) return false
    if (employee.values[workplaceFieldId] !== workplaceId) return false
    const department = employee.values[departmentFieldId]
    return typeof department === 'string' && department.length > 0 && department !== nextDepartmentId
  })
}

/**
 * Assigning a type keeps the same department id.
 * An untyped parent has no type constraint. An untyped child does not block a parent's new type.
 * Clearing a type that is already set is refused, so a typed tree is not silently loosened.
 */
export function kindChangeIssue(
  config: OrgStructureConfig,
  departments: readonly Department[],
  workplaces: readonly Pick<Workplace, 'id' | 'name' | 'organizationId' | 'departmentId' | 'archived'>[],
  organizationId: number,
  departmentId: string,
  parentId: string | null,
  nextKindId: string | null,
  previousKindId: string | null,
): { code: PlacementIssue | 'invalid_type'; reasons?: string[] } | null {
  if (nextKindId == null) {
    if (previousKindId) return { code: 'invalid_type' }
    const placement = departmentPlacement(config, departments, organizationId, departmentId, parentId, null)
    return placement ? { code: placement } : null
  }
  const placement = departmentPlacement(config, departments, organizationId, departmentId, parentId, nextKindId)
  if (placement) return { code: placement }
  const nextType = config.nodeTypes.find((item) => item.id === nextKindId)
  if (!nextType) return { code: 'invalid_type' }
  const childNames: string[] = []
  for (const child of departments) {
    if (child.organizationId !== organizationId || child.parentId !== departmentId || child.archived || !child.kindId) continue
    const childType = config.nodeTypes.find((item) => item.id === child.kindId)
    if (!childType || !childType.parentTypeIds.includes(nextKindId)) childNames.push(child.name)
  }
  if (childNames.length > 0) return { code: 'invalid_nesting', reasons: childNames }
  const seats = workplaces.filter((item) => item.organizationId === organizationId && item.departmentId === departmentId && !item.archived)
  if (seats.length > 0 && !nextType.allowWorkplaces) return { code: 'workplaces_forbidden', reasons: seats.map((item) => item.name) }
  return null
}
