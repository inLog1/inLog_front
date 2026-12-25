import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import {
  personnelError,
  useArchivePersonnelCourseMutation,
  useAssignPersonnelCourseMutation,
  useCreatePersonnelCourseMutation,
  useDeletePersonnelCourseMutation,
  useGetEmployeesQuery,
  useGetPersonnelConfigQuery,
  useGetPersonnelCoursesQuery,
  useGetPersonnelScheduleQuery,
  useUpdatePersonnelCourseMutation,
} from '../../../../entities/personnel'
import type { CoursePeriodicity, CoursePeriodUnit } from '../../../../entities/personnel/model/types'
import { Button } from '../../../../shared/ui/button'
import { RequiredMark } from '../constructor/chrome'
import { Input } from '../../../../shared/ui/input'
import { PageState } from '../../../../shared/ui/page'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../../../shared/ui/dialog'
import { DataTable, periodLabel, usePersonnelTable } from './DataTable'
import { RecordFilters } from './filters'

type CourseDraft = {
  id?: string
  revision?: number
  title: string
  organizer: string
  count: string
  unit: CoursePeriodUnit | ''
  program: string
}

const emptyDraft = (): CourseDraft => ({ title: '', organizer: '', count: '', unit: '', program: '' })

export function PersonnelCourses({
  organizationId,
  canUpdate,
  canArchive,
  onOpen,
}: {
  organizationId: number
  canUpdate: boolean
  canArchive: boolean
  onOpen: (employeeId: string, tabKey: string) => void
}) {
  const { t } = useTranslation()
  const config = useGetPersonnelConfigQuery({ organizationId })
  const courses = useGetPersonnelCoursesQuery({ organizationId })
  const [query, setQuery] = useState('')
  const [organizer, setOrganizer] = useState('all')
  const [editing, setEditing] = useState<CourseDraft | null>(null)
  const [assigning, setAssigning] = useState<string | null>(null)
  const [archiveTarget, setArchiveTarget] = useState<{ id: string; revision: number; title: string; mode: 'archive' | 'delete' } | null>(null)
  const { columns, enabled } = usePersonnelTable(config.data?.config, 'courses')
  const rows = courses.data?.courses ?? []
  const filtered = useMemo(() => rows.filter((course) => {
    if (course.archived) return false
    if (enabled('search') && query.trim() && !`${course.title} ${course.program}`.toLowerCase().includes(query.trim().toLowerCase())) return false
    if (enabled('organizer') && organizer !== 'all' && course.organizer !== organizer) return false
    return true
  }), [enabled, organizer, query, rows])
  const organizers = [...new Set(rows.map((course) => course.organizer).filter(Boolean))].map((id) => ({ id, label: id }))
  if (courses.isLoading) return <PageState kind="loading" description={t('personnel.loading')} />
  if (courses.isError) return <PageState kind="error" description={t(`personnel.errors.${personnelError(courses.error).code}`, { defaultValue: t('personnel.errors.generic') })} />
  if (courses.data && !courses.data.available) return <PageState kind="empty" title={t('personnel.views.courses')} description={t('personnel.records.access-hidden')} />
  return (
    <div className="space-y-4">
      <RecordFilters
        search={enabled('search') ? { value: query, onChange: setQuery, label: t('personnel.records.search-course') } : undefined}
        selects={enabled('organizer') ? [{ id: 'organizer', label: t('personnel.records.columns.organizer'), value: organizer, onChange: setOrganizer, options: organizers, all: t('personnel.records.all-organizers') }] : []}
        extra={canUpdate ? <Button type="button" className="w-full" onClick={() => setEditing(emptyDraft())}>{t('personnel.records.add-course')}</Button> : null}
      />
      <DataTable
        columns={[
          ...columns.map((column) => ({
            id: column.id,
            label: column.label,
            sort: (row: (typeof rows)[number]) => column.id === 'assigned' ? row.assigned : column.id === 'nearest' ? row.nearest : column.id === 'periodicity' ? periodLabel(row.periodicity, t) : String(row[column.id as 'title'] ?? ''),
            render: (row: (typeof rows)[number]) => {
              if (column.id === 'periodicity') return periodLabel(row.periodicity, t)
              if (column.id === 'assigned') return String(row.assigned)
              if (column.id === 'nearest') return row.nearest || t('personnel.dash')
              const value = row[column.id as 'title' | 'organizer' | 'program']
              return value || t('personnel.dash')
            },
          })),
          {
            id: 'actions',
            label: t('personnel.table.actions'),
            render: (row: (typeof rows)[number]) => (
              <div className="flex flex-wrap gap-1" onClick={(event) => event.stopPropagation()}>
                {canUpdate ? <Button type="button" size="sm" variant="outline" onClick={() => setEditing({ id: row.id, revision: row.revision, title: row.title, organizer: row.organizer, count: row.periodicity ? String(row.periodicity.count) : '', unit: row.periodicity?.unit ?? '', program: row.program })}>{t('personnel.records.edit')}</Button> : null}
                {canUpdate ? <Button type="button" size="sm" variant="outline" onClick={() => setAssigning(row.id)}>{t('personnel.records.assign')}</Button> : null}
                {canArchive ? <Button type="button" size="sm" variant="outline" onClick={() => setArchiveTarget({ id: row.id, revision: row.revision, title: row.title, mode: row.assigned > 0 ? 'archive' : 'delete' })}>{row.assigned > 0 ? t('personnel.records.archive') : t('personnel.records.delete')}</Button> : null}
              </div>
            ),
          },
        ]}
        rows={filtered}
        rowKey={(row) => row.id}
        onOpen={(row) => setAssigning(row.id)}
        empty={<PageState kind="empty" title={t('personnel.views.courses')} description={rows.length === 0 ? t('personnel.records.empty.courses') : t('personnel.records.no-match')} />}
      />
      {editing ? <CourseDialog organizationId={organizationId} draft={editing} onClose={() => setEditing(null)} /> : null}
      {assigning ? <AssignDialog organizationId={organizationId} courseId={assigning} onOpen={onOpen} onClose={() => setAssigning(null)} /> : null}
      {archiveTarget ? <ArchiveCourse organizationId={organizationId} target={archiveTarget} onClose={() => setArchiveTarget(null)} /> : null}
    </div>
  )
}

function CourseDialog({ organizationId, draft, onClose }: { organizationId: number; draft: CourseDraft; onClose: () => void }) {
  const { t } = useTranslation()
  const [form, setForm] = useState(draft)
  const [error, setError] = useState('')
  const [create, createState] = useCreatePersonnelCourseMutation()
  const [update, updateState] = useUpdatePersonnelCourseMutation()
  const periodicity = readPeriod(form)
  const save = async () => {
    if (!form.title.trim() || periodicity === undefined) {
      setError(t('personnel.records.course-invalid'))
      return
    }
    const body = { organizationId, title: form.title.trim(), organizer: form.organizer.trim(), program: form.program.trim(), periodicity }
    try {
      if (form.id && form.revision) await update({ ...body, courseId: form.id, expectedRevision: form.revision }).unwrap()
      else await create(body).unwrap()
      toast.success(t(draft.id ? 'personnel.course-saved' : 'personnel.course-created'))
      onClose()
    } catch (caught) {
      setError(t(`personnel.errors.${personnelError(caught).code}`, { defaultValue: t('personnel.errors.generic') }))
    }
  }
  const saving = createState.isLoading || updateState.isLoading
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent>
        <DialogHeader><DialogTitle>{form.id ? t('personnel.records.edit-course') : t('personnel.records.add-course')}</DialogTitle></DialogHeader>
        <div className="grid gap-3">
          <label className="grid gap-1 text-sm" data-field="course-title">
            <span>{t('personnel.records.columns.title')}<RequiredMark /></span>
            <Input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />
          </label>
          <label className="grid gap-1 text-sm">
            {t('personnel.records.columns.organizer')}
            <Input value={form.organizer} onChange={(event) => setForm({ ...form, organizer: event.target.value })} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="grid gap-1 text-sm">
              {t('personnel.records.period-count')}
              <Input value={form.count} inputMode="numeric" onChange={(event) => setForm({ ...form, count: event.target.value })} />
            </label>
            <label className="grid gap-1 text-sm">
              {t('personnel.records.period-unit')}
              <select className="h-9 rounded-md border border-border bg-background px-2" value={form.unit} onChange={(event) => setForm({ ...form, unit: event.target.value as CourseDraft['unit'] })}>
                <option value="">{t('personnel.records.period-none')}</option>
                <option value="day">{t('personnel.records.period.day', { count: 1 })}</option>
                <option value="month">{t('personnel.records.period.month', { count: 1 })}</option>
                <option value="year">{t('personnel.records.period.year', { count: 1 })}</option>
              </select>
            </label>
          </div>
          <label className="grid gap-1 text-sm">
            {t('personnel.records.columns.program')}
            <Input value={form.program} onChange={(event) => setForm({ ...form, program: event.target.value })} />
          </label>
          {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>{t('personnel.constructor.cancel')}</Button>
          <Button type="button" disabled={saving} onClick={() => void save()}>{t('personnel.constructor.save')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function readPeriod(form: CourseDraft): CoursePeriodicity | null | undefined {
  if (!form.count && !form.unit) return null
  const count = Number(form.count)
  if (!Number.isInteger(count) || count < 1 || count > 120 || !form.unit) return undefined
  return { count, unit: form.unit }
}

function AssignDialog({
  organizationId,
  courseId,
  onOpen,
  onClose,
}: {
  organizationId: number
  courseId: string
  onOpen: (employeeId: string, tabKey: string) => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const employees = useGetEmployeesQuery({ organizationId, archived: false, q: '' })
  const schedule = useGetPersonnelScheduleQuery({ organizationId, kind: 'training' })
  const [assign, state] = useAssignPersonnelCourseMutation()
  const [query, setQuery] = useState('')
  const [departmentId, setDepartmentId] = useState('all')
  const [picked, setPicked] = useState<string[]>([])
  const [error, setError] = useState('')
  const assigned = new Set((schedule.data?.rows ?? []).flatMap((row) => 'courseId' in row && row.courseId === courseId ? [row.employeeId] : []))
  const rows = (employees.data?.employees ?? []).filter((employee) => {
    if (query.trim() && !employee.summary.name.toLowerCase().includes(query.trim().toLowerCase())) return false
    if (departmentId !== 'all' && employee.summary.departmentId !== departmentId) return false
    return true
  })
  const departments = [...new Map((employees.data?.employees ?? []).filter((employee) => employee.summary.departmentId).map((employee) => [employee.summary.departmentId, employee.summary.department])).entries()].map(([id, label]) => ({ id, label }))
  const save = async () => {
    try {
      const result = await assign({ organizationId, courseId, employeeIds: picked }).unwrap()
      toast.success(t('personnel.records.assigned', { count: result.assigned.length, skipped: result.skipped.length }))
      onClose()
    } catch (caught) {
      setError(t(`personnel.errors.${personnelError(caught).code}`, { defaultValue: t('personnel.errors.generic') }))
    }
  }
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>{t('personnel.records.assign')}</DialogTitle></DialogHeader>
        <RecordFilters
          search={{ value: query, onChange: setQuery, label: t('personnel.records.search-employee') }}
          selects={[{ id: 'department', label: t('personnel.filter-department'), value: departmentId, onChange: setDepartmentId, options: departments, all: t('personnel.filter-all-departments') }]}
        />
        <div className="max-h-72 space-y-1 overflow-auto">
          {rows.map((employee) => {
            const already = assigned.has(employee.id)
            return (
              <label key={employee.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={picked.includes(employee.id)}
                  disabled={already}
                  onChange={(event) => setPicked(event.target.checked ? [...picked, employee.id] : picked.filter((id) => id !== employee.id))}
                />
                <button type="button" className="underline" onClick={() => onOpen(employee.id, 'training')}>{employee.summary.name}</button>
                <span className="text-muted-foreground">{employee.summary.department}</span>
                {already ? <span className="text-xs text-muted-foreground">{t('personnel.records.already-assigned')}</span> : null}
              </label>
            )
          })}
        </div>
        {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>{t('personnel.constructor.cancel')}</Button>
          <Button type="button" disabled={state.isLoading || picked.length === 0} onClick={() => void save()}>{t('personnel.constructor.save')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function ArchiveCourse({
  organizationId,
  target,
  onClose,
}: {
  organizationId: number
  target: { id: string; revision: number; title: string; mode: 'archive' | 'delete' }
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [archive, archiveState] = useArchivePersonnelCourseMutation()
  const [remove, removeState] = useDeletePersonnelCourseMutation()
  const [error, setError] = useState('')
  const run = async () => {
    try {
      if (target.mode === 'delete') await remove({ organizationId, courseId: target.id, expectedRevision: target.revision }).unwrap()
      else await archive({ organizationId, courseId: target.id, expectedRevision: target.revision, archived: true }).unwrap()
      toast.success(t('corporation.saved'))
      onClose()
    } catch (caught) {
      setError(t(`personnel.errors.${personnelError(caught).code}`, { defaultValue: t('personnel.errors.generic') }))
    }
  }
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent>
        <DialogHeader><DialogTitle>{target.mode === 'delete' ? t('personnel.records.delete-course') : t('personnel.records.archive-course')}</DialogTitle></DialogHeader>
        <p className="text-sm">{target.mode === 'delete' ? t('personnel.records.delete-course-body', { title: target.title }) : t('personnel.records.archive-course-body', { title: target.title })}</p>
        {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>{t('personnel.constructor.cancel')}</Button>
          <Button type="button" disabled={archiveState.isLoading || removeState.isLoading} onClick={() => void run()}>{t('personnel.constructor.save')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
