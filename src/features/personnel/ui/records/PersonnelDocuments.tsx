import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import {
  personnelError,
  useCreatePersonnelDocumentMutation,
  useDeletePersonnelDocumentMutation,
  useGetEmployeesQuery,
  useGetPersonnelConfigQuery,
  useGetPersonnelDocumentsQuery,
  useUpdatePersonnelDocumentMutation,
} from '../../../../entities/personnel'
import { downloadStoredFile, readPersonnelFile } from '../../../../entities/personnel/model/personnel-files'
import type { DocumentRow } from '../../../../entities/personnel/model/record-views'
import { Button } from '../../../../shared/ui/button'
import { RequiredMark } from '../constructor/chrome'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '../../../../shared/ui/dialog'
import { Input } from '../../../../shared/ui/input'
import { PageState } from '../../../../shared/ui/page'
import { DataTable, StatusBadge, usePersonnelTable } from './DataTable'
import { RecordFilters, inDateRange, textOf } from './filters'

type Draft = {
  employeeId: string
  revision: number
  rowId?: string
  title: string
  kindId: string
  file: string
  date: string
  number: string
  until: string
  note: string
}

export function PersonnelDocuments({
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
  const documents = useGetPersonnelDocumentsQuery({ organizationId })
  const [query, setQuery] = useState('')
  const [kindId, setKindId] = useState('all')
  const [employeeId, setEmployeeId] = useState('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [editing, setEditing] = useState<Draft | null>(null)
  const [removing, setRemoving] = useState<DocumentRow | null>(null)
  const { columns, enabled } = usePersonnelTable(config.data?.config, 'documents')
  const rows = documents.data?.rows ?? []
  const filtered = useMemo(() => rows.filter((row) => {
    if (enabled('search') && query.trim() && !textOf(row as unknown as Record<string, unknown>, ['title', 'employeeName', 'number']).includes(query.trim().toLowerCase())) return false
    if (enabled('kind') && kindId !== 'all' && row.kindId !== kindId) return false
    if (enabled('employee') && employeeId !== 'all' && row.employeeId !== employeeId) return false
    if (enabled('period') && !inDateRange(row.date, from, to)) return false
    return true
  }), [employeeId, enabled, from, kindId, query, rows, to])
  if (documents.isLoading) return <PageState kind="loading" description={t('personnel.loading')} />
  if (documents.isError) return <PageState kind="error" description={t(`personnel.errors.${personnelError(documents.error).code}`, { defaultValue: t('personnel.errors.generic') })} />
  if (documents.data && !documents.data.available) return <PageState kind="empty" title={t('personnel.views.documents')} description={t('personnel.records.access-hidden')} />
  const kinds = unique(rows.map((row) => ({ id: row.kindId, label: row.kind })).filter((item) => item.id))
  const people = unique(rows.map((row) => ({ id: row.employeeId, label: row.employeeName })))
  return (
    <div className="space-y-4">
      <RecordFilters
        search={enabled('search') ? { value: query, onChange: setQuery, label: t('personnel.records.search-document') } : undefined}
        selects={[
          enabled('kind') ? { id: 'kind', label: t('personnel.records.columns.kind'), value: kindId, onChange: setKindId, options: kinds, all: t('personnel.records.all-kinds') } : null,
          enabled('employee') ? { id: 'employee', label: t('personnel.records.employee'), value: employeeId, onChange: setEmployeeId, options: people, all: t('personnel.records.all-employees') } : null,
        ].flatMap((item) => item ? [item] : [])}
        period={enabled('period') ? { from, to, onFrom: setFrom, onTo: setTo, fromLabel: t('personnel.records.date-from'), toLabel: t('personnel.records.date-to') } : undefined}
        extra={canUpdate ? <Button type="button" className="w-full" onClick={() => setEditing({ employeeId: '', revision: 0, title: '', kindId: '', file: '', date: '', number: '', until: '', note: '' })}>{t('personnel.records.add-document')}</Button> : null}
      />
      <DataTable
        columns={[
          ...columns.map((column) => ({
            id: column.id,
            label: column.label,
            sort: (row: DocumentRow) => column.id === 'date' ? row.date : String(plain(row, column.id)),
            render: (row: DocumentRow) => renderDocument(row, column.id, t),
          })),
          {
            id: 'actions',
            label: t('personnel.table.actions'),
            render: (row: DocumentRow) => (
              <div className="flex flex-wrap gap-1" onClick={(event) => event.stopPropagation()}>
                {row.fileName ? (
                  <Button type="button" size="sm" variant="outline" onClick={() => { if (!downloadStoredFile(row.fileValue)) toast.message(t('personnel.records.file-metadata')) }}>{t('personnel.records.download')}</Button>
                ) : null}
                {canUpdate ? <Button type="button" size="sm" variant="outline" onClick={() => setEditing({ employeeId: row.employeeId, revision: row.employeeRevision, rowId: row.rowId, title: row.title, kindId: row.kindId, file: row.fileValue, date: row.date, number: row.number, until: row.until, note: row.note })}>{t('personnel.records.edit')}</Button> : null}
                {canArchive ? <Button type="button" size="sm" variant="outline" onClick={() => setRemoving(row)}>{t('personnel.records.delete')}</Button> : null}
              </div>
            ),
          },
        ]}
        rows={filtered}
        rowKey={(row) => row.id}
        onOpen={(row) => onOpen(row.employeeId, 'documents')}
        empty={<PageState kind="empty" title={t('personnel.views.documents')} description={rows.length === 0 ? t('personnel.records.empty.documents') : t('personnel.records.no-match')} />}
      />
      {editing ? (
        <DocumentDialog
          organizationId={organizationId}
          draft={editing}
          kinds={config.data?.options?.['document-kinds']?.records ?? []}
          onClose={() => setEditing(null)}
        />
      ) : null}
      {removing ? <DeleteDocument organizationId={organizationId} row={removing} onClose={() => setRemoving(null)} /> : null}
    </div>
  )
}

function renderDocument(row: DocumentRow, columnId: string, t: (key: string) => string) {
  if (columnId === 'status') return <StatusBadge status={row.status} />
  if (columnId === 'file') return row.fileName || t('personnel.dash')
  return plain(row, columnId) || t('personnel.dash')
}

function plain(row: DocumentRow, columnId: string): string {
  const value = {
    employee: row.employeeName,
    title: row.title,
    kind: row.kind,
    file: row.fileName,
    date: row.date,
    number: row.number,
    until: row.until,
    department: row.department,
    note: row.note,
  }[columnId]
  return value ?? ''
}

function unique(items: Array<{ id: string; label: string }>) {
  const map = new Map<string, string>()
  for (const item of items) if (item.id) map.set(item.id, item.label)
  return [...map.entries()].map(([id, label]) => ({ id, label }))
}

function DocumentDialog({
  organizationId,
  draft,
  kinds,
  onClose,
}: {
  organizationId: number
  draft: Draft
  kinds: Array<{ id: string; label: string; archived: boolean }>
  onClose: () => void
}) {
  const { t } = useTranslation()
  const employees = useGetEmployeesQuery({ organizationId, archived: false, q: '' })
  const [form, setForm] = useState(draft)
  const [error, setError] = useState('')
  const [create, createState] = useCreatePersonnelDocumentMutation()
  const [update, updateState] = useUpdatePersonnelDocumentMutation()
  const selected = (employees.data?.employees ?? []).find((employee) => employee.id === form.employeeId)
  const revision = form.rowId ? form.revision : selected?.revision ?? 0
  const save = async () => {
    if (!form.employeeId || !form.title.trim() || !revision) {
      setError(t('personnel.records.document-invalid'))
      document.getElementById('document-title')?.focus()
      return
    }
    const body = {
      organizationId,
      employeeId: form.employeeId,
      expectedRevision: revision,
      title: form.title.trim(),
      kindId: form.kindId,
      file: form.file,
      date: form.date,
      number: form.number,
      until: form.until,
      note: form.note,
    }
    try {
      if (form.rowId) await update({ ...body, rowId: form.rowId }).unwrap()
      else await create(body).unwrap()
      toast.success(t('corporation.saved'))
      onClose()
    } catch (caught) {
      setError(t(`personnel.errors.${personnelError(caught).code}`, { defaultValue: t('personnel.errors.generic') }))
    }
  }
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent>
        <DialogHeader><DialogTitle>{form.rowId ? t('personnel.records.edit-document') : t('personnel.records.add-document')}</DialogTitle></DialogHeader>
        <div className="grid gap-3">
          <label className="grid gap-1 text-sm">
            <span>{t('personnel.records.employee')}<RequiredMark /></span>
            <select className="h-9 rounded-md border border-border bg-background px-2" value={form.employeeId} disabled={Boolean(form.rowId)} onChange={(event) => setForm({ ...form, employeeId: event.target.value })}>
              <option value="">{t('personnel.records.pick-employee')}</option>
              {(employees.data?.employees ?? []).map((employee) => <option key={employee.id} value={employee.id}>{employee.summary.name}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm" data-field="document-title">
            <span>{t('personnel.records.columns.title')}<RequiredMark /></span>
            <Input id="document-title" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />
          </label>
          <label className="grid gap-1 text-sm">
            {t('personnel.records.columns.kind')}
            <select className="h-9 rounded-md border border-border bg-background px-2" value={form.kindId} onChange={(event) => setForm({ ...form, kindId: event.target.value })}>
              <option value="">{t('personnel.dash')}</option>
              {kinds.filter((kind) => !kind.archived).map((kind) => <option key={kind.id} value={kind.id}>{kind.label}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            {t('personnel.records.columns.file')}
            <Input type="file" onChange={(event) => {
              const file = event.target.files?.[0]
              if (!file) return
              void readPersonnelFile(file).then((value) => setForm((current) => ({ ...current, file: value })))
            }} />
          </label>
          <label className="grid gap-1 text-sm">{t('personnel.records.columns.date')}<Input type="date" value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} /></label>
          <label className="grid gap-1 text-sm">{t('personnel.records.columns.number')}<Input value={form.number} onChange={(event) => setForm({ ...form, number: event.target.value })} /></label>
          <label className="grid gap-1 text-sm">{t('personnel.records.columns.until')}<Input type="date" value={form.until} onChange={(event) => setForm({ ...form, until: event.target.value })} /></label>
          <label className="grid gap-1 text-sm">{t('personnel.records.columns.note')}<Input value={form.note} onChange={(event) => setForm({ ...form, note: event.target.value })} /></label>
          {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>{t('personnel.constructor.cancel')}</Button>
          <Button type="button" disabled={createState.isLoading || updateState.isLoading} onClick={() => void save()}>{t('personnel.constructor.save')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function DeleteDocument({ organizationId, row, onClose }: { organizationId: number; row: DocumentRow; onClose: () => void }) {
  const { t } = useTranslation()
  const [remove, state] = useDeletePersonnelDocumentMutation()
  const [error, setError] = useState('')
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent>
        <DialogHeader><DialogTitle>{t('personnel.records.delete-document')}</DialogTitle></DialogHeader>
        <p className="text-sm">{t('personnel.records.delete-document-body', { title: row.title })}</p>
        {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>{t('personnel.constructor.cancel')}</Button>
          <Button type="button" disabled={state.isLoading} onClick={() => void remove({ organizationId, employeeId: row.employeeId, rowId: row.rowId, expectedRevision: row.employeeRevision }).unwrap().then(() => { toast.success(t('corporation.saved')); onClose() }).catch((caught) => setError(t(`personnel.errors.${personnelError(caught).code}`, { defaultValue: t('personnel.errors.generic') })))}>{t('personnel.records.delete')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
