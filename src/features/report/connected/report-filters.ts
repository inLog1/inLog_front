import type { ConnectedResult, ConnectedRow, ReportFilterKind } from './connected-report-model'

export type FilterPresence = 'filled' | 'empty'
export type FilterCriterion = {
  kind: ReportFilterKind
  presence?: FilterPresence
  text?: string
  from?: string
  to?: string
  values?: string[]
}
export type ReportFilters = Record<string, FilterCriterion>

export function filterIsActive(filter: FilterCriterion): boolean {
  return !!filter.presence || (filter.kind === 'text' && !!filter.text?.trim()) ||
    ((filter.kind === 'number' || filter.kind === 'date') && (!!filter.from || !!filter.to)) ||
    (filter.kind === 'choice' && !!filter.values?.length)
}

export function parseFilterNumber(value: string): number | null {
  const text = value.trim()
  if (!/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(text)) return null
  const number = Number(text.replace(',', '.'))
  return Number.isFinite(number) ? number : null
}

function dateValue(value: string): string | null {
  const text = value.trim()
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/.exec(text)
  const local = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(text)
  const normalized = iso ? `${iso[1]}-${iso[2]}-${iso[3]}` : local ? `${local[3]}-${local[2]}-${local[1]}` : ''
  if (!normalized) return null
  const date = new Date(`${normalized}T00:00:00Z`)
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== normalized ? null : normalized
}

export function rangeFilterError(filter: FilterCriterion): string | null {
  if (filter.kind !== 'number' && filter.kind !== 'date') return null
  const parse = filter.kind === 'number' ? parseFilterNumber : dateValue
  const from = filter.from ? parse(filter.from) : null, to = filter.to ? parse(filter.to) : null
  if (filter.from && from == null || filter.to && to == null) return filter.kind === 'number' ? 'Введите число.' : 'Укажите корректную дату.'
  return from != null && to != null && from > to ? 'Начало диапазона больше конца.' : null
}

function matchesFilter(raw: string, filter: FilterCriterion): boolean {
  const value = raw.trim(), empty = value === ''
  if (filter.presence === 'empty') return empty
  if (filter.presence === 'filled' && empty) return false
  if (filter.kind === 'text' && filter.text?.trim()) return !empty && value.toLocaleLowerCase('ru').includes(filter.text.trim().toLocaleLowerCase('ru'))
  if (filter.kind === 'choice' && filter.values?.length) return filter.values.includes(raw)
  if ((filter.kind === 'number' || filter.kind === 'date') && (filter.from || filter.to)) {
    if (empty || rangeFilterError(filter)) return false
    const parse = filter.kind === 'number' ? parseFilterNumber : dateValue
    const current = parse(value), from = filter.from ? parse(filter.from) : null, to = filter.to ? parse(filter.to) : null
    if (current == null) return false
    return (from == null || current >= from) && (to == null || current <= to)
  }
  return true
}

export function filterReportRows(result: ConnectedResult, filters: ReportFilters, exceptKey?: string): ConnectedRow[] {
  const available = new Map(result.columns.map(column => [column.key, column.filterKind ?? 'text']))
  const active = Object.entries(filters).filter(([key, filter]) => key !== exceptKey && available.get(key) === filter.kind && filterIsActive(filter))
  return result.rows.filter(row => {
    const grouped = new Map<string, [string, FilterCriterion][]>()
    for (const [key, filter] of active) {
      const group = result.columns.find(column => column.key === key)?.groupKey
      if (!group) { if (!matchesFilter(row.values[key]?.value ?? '', filter)) return false; continue }
      grouped.set(group, [...(grouped.get(group) ?? []), [key, filter]])
    }
    return [...grouped.values()].every(criteria => {
      const ids = new Set(criteria.flatMap(([key]) => row.values[key]?.items?.map(item => item.id) ?? []))
      if (!ids.size) return criteria.every(([key, filter]) => matchesFilter(row.values[key]?.value ?? '', filter))
      return [...ids].some(id => criteria.every(([key, filter]) => matchesFilter(row.values[key]?.items?.find(item => item.id === id)?.value ?? '', filter)))
    })
  })
}

export function reportFilterOptions(result: ConnectedResult, filters: ReportFilters, key: string): string[] {
  const group = result.columns.find(column => column.key === key)?.groupKey
  const siblings = group ? Object.entries(filters).filter(([other, filter]) => other !== key && result.columns.some(column => column.key === other && column.groupKey === group && column.filterKind === filter.kind) && filterIsActive(filter)) : []
  const values = new Set(filterReportRows(result, filters, key).flatMap(row => {
    const items = row.values[key]?.items
    return items ? items.filter(item => siblings.every(([other, filter]) => matchesFilter(row.values[other]?.items?.find(value => value.id === item.id)?.value ?? '', filter))).map(item => item.value) : [row.values[key]?.value ?? '']
  }).filter(value => value.trim() !== ''))
  for (const selected of filters[key]?.values ?? []) values.add(selected)
  return [...values].sort((a, b) => a.localeCompare(b, 'ru', { numeric: true, sensitivity: 'base' }))
}

export function currentReportFilters(result: ConnectedResult, filters: ReportFilters): ReportFilters {
  const available = new Map(result.columns.map(column => [column.key, column.filterKind ?? 'text']))
  return Object.fromEntries(Object.entries(filters).filter(([key, filter]) => available.get(key) === filter.kind && filterIsActive(filter)))
}

/** Update only filters visible in the current path; other paths retain theirs. */
export function mergeVisibleReportFilters(previous: ReportFilters, visibleColumns: ConnectedResult['columns'], next: ReportFilters): ReportFilters {
  const visible = new Set(visibleColumns.map(column => column.key))
  return { ...Object.fromEntries(Object.entries(previous).filter(([key]) => !visible.has(key))), ...next }
}

export function describeFilter(filter: FilterCriterion): string {
  if (filter.presence === 'empty') return 'Не заполнено'
  const parts: string[] = []
  if (filter.presence === 'filled') parts.push('Заполнено')
  if (filter.kind === 'text' && filter.text?.trim()) parts.push(`содержит «${filter.text.trim()}»`)
  if ((filter.kind === 'number' || filter.kind === 'date') && (filter.from || filter.to)) parts.push(`${filter.from ? `от ${filter.from}` : ''}${filter.from && filter.to ? ' ' : ''}${filter.to ? `до ${filter.to}` : ''}`)
  if (filter.kind === 'choice' && filter.values?.length) parts.push(filter.values.join(', '))
  return parts.join(' · ')
}
