import { useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { PersonnelConfig } from '../../../../entities/personnel/model/types'
import { filterEnabled, resolvedTableConfig, visibleColumns, type PersonnelTableId } from '../../../../entities/personnel/model/table-config'
import { Button } from '../../../../shared/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../../../shared/ui/table'

const PAGE_SIZES = [10, 20, 50]

export function usePersonnelTable(config: PersonnelConfig | undefined, tableId: PersonnelTableId) {
  const { t } = useTranslation()
  const table = resolvedTableConfig(config, tableId)
  const columns = visibleColumns(table).map((column) => ({
    ...column,
    label: column.label || t(`personnel.records.columns.${column.id}`),
  }))
  return {
    table,
    columns,
    enabled: (filterId: string) => filterEnabled(table, filterId),
  }
}

export function StatusBadge({ status }: { status: string }) {
  const { t } = useTranslation()
  const tone = status === 'ok' || status === 'active'
    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200'
    : status === 'soon'
      ? 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200'
      : status === 'overdue' || status === 'expired' || status === 'revoked'
        ? 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200'
        : 'bg-muted text-muted-foreground'
  const key = status === 'ok' ? 'ok' : status
  return <span className={`inline-flex rounded-md px-2 py-0.5 text-xs font-medium ${tone}`}>{t(`personnel.records.status.${key}`, { defaultValue: status })}</span>
}

export function MetricStrip({ items }: { items: Array<{ label: string; value: number }> }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
      {items.map((item) => (
        <div key={item.label} className="rounded-xl border border-border bg-card px-4 py-3">
          <p className="text-xs text-muted-foreground">{item.label}</p>
          <p className="text-2xl font-semibold tabular-nums">{item.value}</p>
        </div>
      ))}
    </div>
  )
}

export function summarize(rows: ReadonlyArray<{ employeeId: string; status: string }>) {
  const employees = new Set(rows.map((row) => row.employeeId))
  const overdueIds = new Set(rows.filter((row) => row.status === 'overdue' || row.status === 'expired').map((row) => row.employeeId))
  const soon = new Set(rows.filter((row) => row.status === 'soon' && !overdueIds.has(row.employeeId)).map((row) => row.employeeId))
  return { employees: employees.size, rows: rows.length, overdue: overdueIds.size, soon: soon.size }
}

type Column<Row> = {
  id: string
  label: string
  render: (row: Row) => ReactNode
  sort?: (row: Row) => string | number
}

export function DataTable<Row>({
  columns,
  rows,
  rowKey,
  onOpen,
  empty,
}: {
  columns: Column<Row>[]
  rows: Row[]
  rowKey: (row: Row) => string
  onOpen?: (row: Row) => void
  empty: ReactNode
}) {
  const { t } = useTranslation()
  const [sortId, setSortId] = useState(columns[0]?.id ?? '')
  const [direction, setDirection] = useState<'asc' | 'desc'>('asc')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const sorted = useMemo(() => {
    const column = columns.find((item) => item.id === sortId)
    if (!column?.sort) return rows
    const next = [...rows].sort((left, right) => {
      const a = column.sort?.(left) ?? ''
      const b = column.sort?.(right) ?? ''
      return String(a).localeCompare(String(b), 'ru', { numeric: true })
    })
    return direction === 'asc' ? next : next.reverse()
  }, [columns, direction, rows, sortId])
  const pages = Math.max(1, Math.ceil(sorted.length / pageSize))
  const current = Math.min(page, pages)
  const slice = sorted.slice((current - 1) * pageSize, current * pageSize)
  if (rows.length === 0) return <>{empty}</>
  return (
    <div className="space-y-3">
      <div className="min-w-0 overflow-x-auto rounded-xl border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              {columns.map((column) => (
                <TableHead key={column.id}>
                  <button
                    type="button"
                    className="font-medium"
                    onClick={() => {
                      if (sortId === column.id) setDirection((value) => value === 'asc' ? 'desc' : 'asc')
                      else {
                        setSortId(column.id)
                        setDirection('asc')
                      }
                    }}
                  >
                    {column.label}
                  </button>
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {slice.map((row) => (
              <TableRow key={rowKey(row)} className={onOpen ? 'cursor-pointer' : undefined} onClick={onOpen ? () => onOpen(row) : undefined}>
                {columns.map((column) => <TableCell key={column.id}>{column.render(row)}</TableCell>)}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <label className="flex items-center gap-2">
          {t('personnel.records.page-size')}
          <select className="h-8 rounded-md border border-border bg-background px-2" value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setPage(1) }}>
            {PAGE_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
          </select>
        </label>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="sm" disabled={current <= 1} onClick={() => setPage(current - 1)}>{t('personnel.records.prev')}</Button>
          <span>{current} / {pages}</span>
          <Button type="button" variant="outline" size="sm" disabled={current >= pages} onClick={() => setPage(current + 1)}>{t('personnel.records.next')}</Button>
        </div>
      </div>
    </div>
  )
}

export function periodLabel(period: { count: number; unit: string } | null, t: (key: string, options?: Record<string, unknown>) => string): string {
  if (!period) return t('personnel.dash')
  return t(`personnel.records.period.${period.unit}`, { count: period.count })
}

export function daysLabel(days: number | null, t: (key: string, options?: Record<string, unknown>) => string): string {
  if (days == null) return t('personnel.dash')
  return t('personnel.days', { count: days })
}
