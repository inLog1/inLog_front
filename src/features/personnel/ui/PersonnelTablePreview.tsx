import { useTranslation } from 'react-i18next'
import { useGetPersonnelAdmissionsQuery, useGetPersonnelCoursesQuery, useGetPersonnelDocumentsQuery, useGetPersonnelScheduleQuery } from '../../../entities/personnel'
import type { PersonnelTableConfig } from '../../../entities/personnel/model/types'
import { visibleColumns } from '../../../entities/personnel/model/table-config'
import { StatusBadge, daysLabel, periodLabel } from './records/DataTable'

/** Read-only samples from the same access-filtered endpoints as the section tables. */
export function PersonnelTablePreview({ organizationId, table, showData = true }: {
  organizationId: number
  table: PersonnelTableConfig
  showData?: boolean
}) {
  const { t } = useTranslation()
  const id = table.tableId
  const scheduleKind = id === 'schedule.medical' ? 'medical' : id === 'schedule.attestation' ? 'attestation' : 'training'
  const schedule = useGetPersonnelScheduleQuery({ organizationId, kind: scheduleKind }, { skip: !showData || !id.startsWith('schedule.') })
  const admissions = useGetPersonnelAdmissionsQuery({ organizationId }, { skip: !showData || id !== 'admissions' })
  const documents = useGetPersonnelDocumentsQuery({ organizationId }, { skip: !showData || id !== 'documents' })
  const courses = useGetPersonnelCoursesQuery({ organizationId }, { skip: !showData || id !== 'courses' })
  const query = id === 'courses' ? courses : id === 'documents' ? documents : id === 'admissions' ? admissions : schedule
  const source = id === 'courses' ? (courses.data?.courses ?? []).filter((row) => !row.archived) : id === 'documents' ? documents.data?.rows : id === 'admissions' ? admissions.data?.rows : schedule.data?.rows
  const rows = showData && query.data?.available && !query.isError ? (source ?? []).slice(0, 3) : []
  const columns = visibleColumns(table)
  return (
    <div className="overflow-x-auto rounded-md border border-border">
      <table className="w-full text-sm">
        <thead><tr>{columns.map((column) => <th key={column.id} className="whitespace-nowrap border-b border-border px-3 py-2 text-left font-medium">{column.label || t(`personnel.records.columns.${column.id}`)}</th>)}</tr></thead>
        <tbody>{rows.map((item) => {
          const row = item as unknown as Record<string, unknown>
          return <tr key={String(row.id)}>{columns.map((column) => <td key={column.id} className="whitespace-nowrap border-b border-border px-3 py-2">{previewCell(row, column.id, t)}</td>)}</tr>
        })}</tbody>
      </table>
      {query.isLoading ? <p className="p-3 text-muted-foreground">{t('personnel.loading')}</p> : query.isError ? <p role="alert" className="p-3 text-destructive">{t('personnel.errors.generic')}</p> : rows.length === 0 ? <p className="p-3 text-muted-foreground">{t(showData && query.data?.available ? 'personnel.constructor.sample-note' : 'personnel.constructor.preview-no-write')}</p> : null}
    </div>
  )
}

function previewCell(row: Record<string, unknown>, id: string, t: (key: string, options?: Record<string, unknown>) => string) {
  if (id === 'status') return <StatusBadge status={String(row.status ?? 'unset')} />
  if (id === 'days') return daysLabel(typeof row.days === 'number' ? row.days : null, t)
  if (id === 'periodicity') return periodLabel((row.periodicity as { count: number; unit: string } | null) ?? null, t)
  const keys: Record<string, string> = { employee: 'employeeName', course: 'courseTitle', next: 'nextOn', last: 'lastOn', exam: 'examOn', file: 'fileName' }
  const value = row[keys[id] ?? id]
  return value == null || value === '' ? t('personnel.dash') : String(value)
}
