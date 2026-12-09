import { inheritAccess } from './access'
import { accessAllows } from './access'
import type { PersonnelConfig, PersonnelTableColumn, PersonnelTableConfig, PersonnelTableFilterConfig } from './types'

export const PERSONNEL_TABLE_IDS = [
  'registry',
  'schedule.training',
  'schedule.attestation',
  'schedule.medical',
  'admissions',
  'courses',
  'documents',
] as const

export type PersonnelTableId = (typeof PERSONNEL_TABLE_IDS)[number]

type ColumnSeed = { id: string; required?: boolean }

const TABLE_COLUMNS: Record<PersonnelTableId, ColumnSeed[]> = {
  registry: [],
  'schedule.training': [
    { id: 'employee', required: true },
    { id: 'course', required: true },
    { id: 'next', required: true },
    { id: 'status', required: true },
    { id: 'department' },
    { id: 'position' },
    { id: 'last' },
    { id: 'periodicity' },
    { id: 'days' },
    { id: 'organizer' },
  ],
  'schedule.attestation': [
    { id: 'employee', required: true },
    { id: 'qualification', required: true },
    { id: 'until', required: true },
    { id: 'department' },
    { id: 'position' },
    { id: 'last' },
    { id: 'status' },
    { id: 'days' },
  ],
  'schedule.medical': [
    { id: 'employee', required: true },
    { id: 'exam', required: true },
    { id: 'until', required: true },
    { id: 'conclusion', required: true },
    { id: 'department' },
    { id: 'position' },
    { id: 'status' },
    { id: 'days' },
  ],
  admissions: [
    { id: 'employee', required: true },
    { id: 'method', required: true },
    { id: 'order', required: true },
    { id: 'from', required: true },
    { id: 'until', required: true },
    { id: 'status', required: true },
    { id: 'department' },
    { id: 'position' },
    { id: 'days' },
  ],
  courses: [
    { id: 'title', required: true },
    { id: 'organizer' },
    { id: 'periodicity' },
    { id: 'program' },
    { id: 'assigned' },
    { id: 'nearest' },
  ],
  documents: [
    { id: 'employee', required: true },
    { id: 'title', required: true },
    { id: 'kind' },
    { id: 'file', required: true },
    { id: 'date', required: true },
    { id: 'number' },
    { id: 'until' },
    { id: 'status' },
    { id: 'department' },
    { id: 'note' },
  ],
}

const TABLE_FILTERS: Record<PersonnelTableId, string[]> = {
  registry: ['search', 'department', 'position', 'status'],
  'schedule.training': ['search', 'department', 'status', 'course', 'due'],
  'schedule.attestation': ['search', 'department', 'status', 'due'],
  'schedule.medical': ['search', 'department', 'status', 'due'],
  admissions: ['method', 'search', 'department', 'status', 'period'],
  courses: ['search', 'organizer'],
  documents: ['search', 'kind', 'employee', 'period'],
}

export function isPersonnelTableId(value: string): value is PersonnelTableId {
  return (PERSONNEL_TABLE_IDS as readonly string[]).includes(value)
}

export function requiredColumn(tableId: string, columnId: string): boolean {
  if (!isPersonnelTableId(tableId)) return false
  return TABLE_COLUMNS[tableId].some((column) => column.id === columnId && column.required)
}

export function columnCatalog(tableId: PersonnelTableId): string[] {
  return TABLE_COLUMNS[tableId].map((column) => column.id)
}

export function filterCatalog(tableId: PersonnelTableId): string[] {
  return TABLE_FILTERS[tableId]
}

function defaultColumns(tableId: PersonnelTableId): PersonnelTableColumn[] {
  return TABLE_COLUMNS[tableId].map((column, order) => ({
    id: column.id,
    visible: true,
    order,
    label: '',
  }))
}

function defaultFilters(tableId: PersonnelTableId): PersonnelTableFilterConfig[] {
  return TABLE_FILTERS[tableId].map((id) => ({ id, enabled: true }))
}

export function defaultTableConfig(tableId: PersonnelTableId): PersonnelTableConfig {
  return {
    tableId,
    columns: defaultColumns(tableId),
    filters: defaultFilters(tableId),
    access: inheritAccess(),
  }
}

/** Stored settings win. New catalog columns are appended and stay visible until a person hides them. */
export function resolvedTableConfig(config: PersonnelConfig | null | undefined, tableId: PersonnelTableId): PersonnelTableConfig {
  const fallback = defaultTableConfig(tableId)
  const stored = config?.tableConfigs?.find((item) => item.tableId === tableId)
  if (!stored) return fallback
  const known = new Set(fallback.columns.map((column) => column.id))
  const columns: PersonnelTableColumn[] = []
  for (const column of [...stored.columns].sort((left, right) => left.order - right.order)) {
    if (!known.has(column.id) || columns.some((item) => item.id === column.id)) continue
    const required = requiredColumn(tableId, column.id)
    columns.push({
      id: column.id,
      visible: required ? true : column.visible,
      order: columns.length,
      label: column.label.trim(),
    })
  }
  for (const column of fallback.columns) {
    if (columns.some((item) => item.id === column.id)) continue
    columns.push({ ...column, order: columns.length })
  }
  const filters = fallback.filters.map((filter) => {
    const previous = stored.filters.find((item) => item.id === filter.id)
    return previous ? { id: filter.id, enabled: previous.enabled } : filter
  })
  return {
    tableId,
    columns,
    filters,
    access: stored.access ?? inheritAccess(),
  }
}

export function resolvedTables(config: PersonnelConfig | null | undefined): PersonnelTableConfig[] {
  return PERSONNEL_TABLE_IDS.map((tableId) => resolvedTableConfig(config, tableId))
}

export function filterEnabled(table: PersonnelTableConfig, filterId: string): boolean {
  return table.filters.find((filter) => filter.id === filterId)?.enabled !== false
}

export function visibleColumns(table: PersonnelTableConfig): PersonnelTableColumn[] {
  return table.columns.filter((column) => column.visible).sort((left, right) => left.order - right.order)
}

export function tableAllows(
  table: PersonnelTableConfig,
  roleIds: readonly string[],
  superadmin: boolean,
): boolean {
  return accessAllows(table.access, roleIds, 'view', superadmin)
}
