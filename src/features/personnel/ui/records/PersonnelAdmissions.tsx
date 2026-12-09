import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { personnelError, useGetEmployeesQuery, useGetPersonnelAdmissionsQuery, useGetPersonnelConfigQuery } from '../../../../entities/personnel'
import { Button } from '../../../../shared/ui/button'
import { PageState } from '../../../../shared/ui/page'
import { DataTable, MetricStrip, StatusBadge, daysLabel, summarize, usePersonnelTable } from './DataTable'
import { RecordFilters, RecordSelect, inDateRange, textOf } from './filters'

export function PersonnelAdmissions({
  organizationId,
  canUpdate,
  onOpen,
}: {
  organizationId: number
  canUpdate: boolean
  onOpen: (employeeId: string, tabKey: string) => void
}) {
  const { t } = useTranslation()
  const config = useGetPersonnelConfigQuery({ organizationId })
  const admissions = useGetPersonnelAdmissionsQuery({ organizationId })
  const employees = useGetEmployeesQuery({ organizationId, archived: false, q: '' })
  const [methodId, setMethodId] = useState('all')
  const [query, setQuery] = useState('')
  const [departmentId, setDepartmentId] = useState('all')
  const [status, setStatus] = useState('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [employeeId, setEmployeeId] = useState('')
  const rows = admissions.data?.rows ?? []
  const { columns, enabled } = usePersonnelTable(config.data?.config, 'admissions')
  const filtered = useMemo(() => rows.filter((row) => {
    if (enabled('method') && methodId !== 'all' && row.methodId !== methodId) return false
    if (enabled('search') && query.trim() && !textOf(row as unknown as Record<string, unknown>, ['employeeName', 'method', 'order']).includes(query.trim().toLowerCase())) return false
    if (enabled('department') && departmentId !== 'all' && row.departmentId !== departmentId) return false
    if (enabled('status') && status !== 'all' && row.status !== status) return false
    if (enabled('period') && !inDateRange(row.until, from, to)) return false
    return true
  }), [departmentId, enabled, from, methodId, query, rows, status, to])
  if (admissions.isLoading || config.isLoading) return <PageState kind="loading" description={t('personnel.loading')} />
  if (admissions.isError) return <PageState kind="error" description={t(`personnel.errors.${personnelError(admissions.error).code}`, { defaultValue: t('personnel.errors.generic') })} />
  if (admissions.data && !admissions.data.available) return <PageState kind="empty" title={t('personnel.views.admitted')} description={t('personnel.records.access-hidden')} />
  const methods = unique(rows.map((row) => ({ id: row.methodId, label: row.method })).filter((item) => item.id))
  const departments = unique(rows.map((row) => ({ id: row.departmentId, label: row.department })).filter((item) => item.id))
  const metrics = summarize(filtered)
  const admitted = new Set(filtered.filter((row) => row.status === 'active' || row.status === 'soon').map((row) => row.employeeId)).size
  return (
    <div className="space-y-4">
      <MetricStrip items={[
        { label: t('personnel.records.metrics.admitted'), value: admitted },
        { label: t('personnel.records.metrics.rows'), value: metrics.rows },
        { label: t('personnel.records.metrics.overdue'), value: metrics.overdue },
        { label: t('personnel.records.metrics.soon'), value: metrics.soon },
      ]} />
      <RecordFilters
        search={enabled('search') ? { value: query, onChange: setQuery, label: t('personnel.records.search-employee') } : undefined}
        selects={[
          enabled('method') ? { id: 'method', label: t('personnel.records.columns.method'), value: methodId, onChange: setMethodId, options: methods, all: t('personnel.records.all-methods') } : null,
          enabled('department') ? { id: 'department', label: t('personnel.filter-department'), value: departmentId, onChange: setDepartmentId, options: departments, all: t('personnel.filter-all-departments') } : null,
          enabled('status') ? { id: 'status', label: t('personnel.filter-status'), value: status, onChange: setStatus, options: permitStatuses(t), all: t('personnel.filter-all-statuses') } : null,
        ].flatMap((item) => item ? [item] : [])}
        period={enabled('period') ? { from, to, onFrom: setFrom, onTo: setTo, fromLabel: t('personnel.records.date-from'), toLabel: t('personnel.records.date-to') } : undefined}
        extra={canUpdate ? (
          <>
            <RecordSelect label={t('personnel.records.employee')} value={employeeId} onChange={setEmployeeId}>
              <option value="">{t('personnel.records.pick-employee')}</option>
              {(employees.data?.employees ?? []).map((employee) => (
                <option key={employee.id} value={employee.id}>{employee.summary.name}</option>
              ))}
            </RecordSelect>
            <Button type="button" className="w-full" disabled={!employeeId} onClick={() => onOpen(employeeId, 'permits')}>{t('personnel.records.add-permit')}</Button>
          </>
        ) : null}
      />
      <DataTable
        columns={columns.map((column) => ({
          id: column.id,
          label: column.label,
          sort: (row: (typeof rows)[number]) => column.id === 'days' ? row.days ?? 0 : String(plain(row, column.id)),
          render: (row: (typeof rows)[number]) => column.id === 'status' ? <StatusBadge status={row.status} /> : column.id === 'days' ? daysLabel(row.days, t) : (plain(row, column.id) || t('personnel.dash')),
        }))}
        rows={filtered}
        rowKey={(row) => row.id}
        onOpen={(row) => onOpen(row.employeeId, 'permits')}
        empty={<PageState kind="empty" title={t('personnel.views.admitted')} description={rows.length === 0 ? t('personnel.records.empty.admissions') : t('personnel.records.no-match')} />}
      />
    </div>
  )
}

function plain(row: { employeeName: string; method: string; order: string; from: string; until: string; department: string; position: string }, columnId: string): string {
  const value = {
    employee: row.employeeName,
    method: row.method,
    order: row.order,
    from: row.from,
    until: row.until,
    department: row.department,
    position: row.position,
  }[columnId]
  return value ?? ''
}

function unique(items: Array<{ id: string; label: string }>) {
  const map = new Map<string, string>()
  for (const item of items) map.set(item.id, item.label)
  return [...map.entries()].map(([id, label]) => ({ id, label }))
}

function permitStatuses(t: (key: string) => string) {
  return ['active', 'soon', 'expired', 'pending', 'unset', 'revoked'].map((id) => ({ id, label: t(`personnel.records.status.${id}`) }))
}
