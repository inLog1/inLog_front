import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  personnelError,
  useGetPersonnelConfigQuery,
  useGetPersonnelScheduleQuery,
} from '../../../../entities/personnel'
import type { PersonnelConfig } from '../../../../entities/personnel/model/types'
import { defaultScheduleViews } from '../../../../entities/personnel/model/system-records'
import type { ScheduleKind } from '../../../../entities/personnel/model/record-views'
import { PageState } from '../../../../shared/ui/page'
import { TabButton } from '../../../../shared/ui/tab-button'
import { DataTable, MetricStrip, StatusBadge, daysLabel, periodLabel, summarize, usePersonnelTable } from './DataTable'
import { RecordFilters, inDateRange, textOf } from './filters'

export function PersonnelSchedules({
  organizationId,
  onOpen,
}: {
  organizationId: number
  onOpen: (employeeId: string, tabKey: string) => void
}) {
  const { t } = useTranslation()
  const configQuery = useGetPersonnelConfigQuery({ organizationId })
  const config = configQuery.data?.config
  const views = [...(config?.scheduleViews?.length ? config.scheduleViews : defaultScheduleViews(organizationId))]
    .filter((view) => view.visible)
    .sort((left, right) => left.order - right.order)
  const [kind, setKind] = useState<ScheduleKind>(views[0]?.key ?? 'training')
  const active = views.some((view) => view.key === kind) ? kind : (views[0]?.key ?? 'training')
  const schedule = useGetPersonnelScheduleQuery({ organizationId, kind: active }, { skip: views.length === 0 })
  if (views.length === 0) {
    return <PageState kind="empty" title={t('personnel.views.schedules')} description={t('personnel.records.schedules-hidden')} />
  }
  return (
    <div className="space-y-4">
      <div className="flex gap-2" role="tablist" aria-label={t('personnel.views.schedules')}>
        {views.map((view) => (
          <TabButton key={view.key} active={active === view.key} onClick={() => setKind(view.key)}>
            {view.label}
          </TabButton>
        ))}
      </div>
      {schedule.isLoading ? <PageState kind="loading" description={t('personnel.loading')} /> : null}
      {schedule.isError ? <PageState kind="error" description={t(`personnel.errors.${personnelError(schedule.error).code}`, { defaultValue: t('personnel.errors.generic') })} /> : null}
      {schedule.data && !schedule.data.available ? (
        <PageState kind="empty" title={t('personnel.views.schedules')} description={t('personnel.records.access-hidden')} />
      ) : null}
      {schedule.data?.available && config ? (
        <ScheduleTable organizationId={organizationId} config={config} kind={active} rows={schedule.data.rows as unknown as Array<Record<string, unknown>>} onOpen={onOpen} />
      ) : null}
    </div>
  )
}

function ScheduleTable({
  config,
  kind,
  rows,
  onOpen,
}: {
  organizationId: number
  config: PersonnelConfig
  kind: ScheduleKind
  rows: Array<Record<string, unknown>>
  onOpen: (employeeId: string, tabKey: string) => void
}) {
  const { t } = useTranslation()
  const tableId = `schedule.${kind}` as const
  const { columns, enabled } = usePersonnelTable(config, tableId)
  const [query, setQuery] = useState('')
  const [departmentId, setDepartmentId] = useState('all')
  const [status, setStatus] = useState('all')
  const [courseId, setCourseId] = useState('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const filtered = useMemo(() => rows.filter((row) => {
    if (enabled('search') && query.trim() && !textOf(row, ['employeeName', 'courseTitle', 'qualification', 'conclusion']).includes(query.trim().toLowerCase())) return false
    if (enabled('department') && departmentId !== 'all' && row.departmentId !== departmentId) return false
    if (enabled('status') && status !== 'all' && row.status !== status) return false
    if (enabled('course') && courseId !== 'all' && row.courseId !== courseId) return false
    if (enabled('due') && !inDateRange(String((kind === 'training' ? row.nextOn : row.until) ?? ''), from, to)) return false
    return true
  }), [courseId, departmentId, enabled, from, kind, query, rows, status, to])
  const metrics = summarize(filtered as Array<{ employeeId: string; status: string }>)
  const departments = uniqueOptions(rows, 'departmentId', 'department')
  const courses = uniqueOptions(rows, 'courseId', 'courseTitle')
  const empty = rows.length === 0
    ? t(`personnel.records.empty.${kind}`)
    : t('personnel.records.no-match')
  return (
    <div className="space-y-4">
      <MetricStrip items={[
        { label: t('personnel.records.metrics.employees'), value: metrics.employees },
        { label: t('personnel.records.metrics.rows'), value: metrics.rows },
        { label: t('personnel.records.metrics.overdue'), value: metrics.overdue },
        { label: t('personnel.records.metrics.soon'), value: metrics.soon },
      ]} />
      <RecordFilters
        search={enabled('search') ? { value: query, onChange: setQuery, label: t('personnel.records.search-employee') } : undefined}
        selects={[
          enabled('department') ? { id: 'department', label: t('personnel.filter-department'), value: departmentId, onChange: setDepartmentId, options: departments, all: t('personnel.filter-all-departments') } : null,
          enabled('status') ? { id: 'status', label: t('personnel.filter-status'), value: status, onChange: setStatus, options: statusOptions(t), all: t('personnel.filter-all-statuses') } : null,
          enabled('course') ? { id: 'course', label: t('personnel.records.columns.course'), value: courseId, onChange: setCourseId, options: courses, all: t('personnel.records.all-courses') } : null,
        ].flatMap((item) => item ? [item] : [])}
        period={enabled('due') ? { from, to, onFrom: setFrom, onTo: setTo, fromLabel: t('personnel.records.date-from'), toLabel: t('personnel.records.date-to') } : undefined}
      />
      <DataTable
        columns={columns.map((column) => ({
          id: column.id,
          label: column.label,
          sort: (row: Record<string, unknown>) => String(cellSort(row, column.id) ?? ''),
          render: (row: Record<string, unknown>) => renderCell(row, column.id, t),
        }))}
        rows={filtered}
        rowKey={(row) => String(row.id)}
        onOpen={(row) => onOpen(String(row.employeeId), String(row.cardTab ?? 'employee'))}
        empty={<PageState kind="empty" title={t('personnel.views.schedules')} description={empty} />}
      />
    </div>
  )
}

function renderCell(row: Record<string, unknown>, columnId: string, t: (key: string, options?: Record<string, unknown>) => string) {
  if (columnId === 'status') return <StatusBadge status={String(row.status ?? 'unset')} />
  if (columnId === 'days') return daysLabel(typeof row.days === 'number' ? row.days : null, t)
  if (columnId === 'periodicity') return periodLabel((row.periodicity as { count: number; unit: string } | null) ?? null, t)
  const key = {
    employee: 'employeeName',
    course: 'courseTitle',
    next: 'nextOn',
    department: 'department',
    position: 'position',
    last: 'lastOn',
    organizer: 'organizer',
    qualification: 'qualification',
    until: 'until',
    exam: 'examOn',
    conclusion: 'conclusion',
  }[columnId]
  const value = key ? row[key] : ''
  return value ? String(value) : t('personnel.dash')
}

function cellSort(row: Record<string, unknown>, columnId: string): string | number {
  if (columnId === 'days' && typeof row.days === 'number') return row.days
  return String(renderPlain(row, columnId))
}

function renderPlain(row: Record<string, unknown>, columnId: string): string {
  const key = columnId === 'employee' ? 'employeeName' : columnId === 'course' ? 'courseTitle' : columnId === 'next' ? 'nextOn' : columnId === 'last' ? 'lastOn' : columnId === 'exam' ? 'examOn' : columnId
  const value = row[key]
  return value == null ? '' : String(value)
}

function uniqueOptions(rows: Array<Record<string, unknown>>, idKey: string, labelKey: string) {
  const map = new Map<string, string>()
  for (const row of rows) {
    const id = String(row[idKey] ?? '')
    if (!id) continue
    map.set(id, String(row[labelKey] ?? id))
  }
  return [...map.entries()].map(([id, label]) => ({ id, label }))
}

function statusOptions(t: (key: string) => string) {
  return ['ok', 'soon', 'overdue', 'unset'].map((id) => ({ id, label: t(`personnel.records.status.${id}`) }))
}
