import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus } from 'lucide-react'
import {
  personnelError,
  useArchiveDirectoryRecordMutation,
  useDeleteDirectoryRecordMutation,
  useGetDirectoryQuery,
  useUpdateDirectoryDefinitionMutation,
} from '../../../entities/personnel'
import type { DirectoryRecord, DirectoryView } from '../../../entities/personnel/model/personnelApi'
import type { DirectoryField } from '../../../entities/personnel/model/types'
import { Button } from '../../../shared/ui/button'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../../shared/ui/alert-dialog'
import { canAddAttribute } from '../model/attribute-catalog'
import { AttributeEditorDialog } from './AttributeEditorDialog'
import { RecordDialog } from './directory-dialogs'

/** Use the same directory mutations/dialogs as the reference section, never local copies. */
export function DirectorySourceActions({ organizationId, directory, showValues, onAttributeCreated }: {
  organizationId: number
  directory: DirectoryView
  showValues: boolean
  onAttributeCreated: (field: DirectoryField) => void
}) {
  const { t } = useTranslation()
  const tr = (key: string) => t('samples.field-source.' + key)
  const detail = useGetDirectoryQuery({ organizationId, directoryId: directory.id }, { refetchOnMountOrArgChange: true })
  const [updateDefinition] = useUpdateDirectoryDefinitionMutation()
  const [archiveRecord] = useArchiveDirectoryRecordMutation()
  const [deleteRecord, removeState] = useDeleteDirectoryRecordMutation()
  const [editor, setEditor] = useState<'attribute' | 'record' | null>(null)
  const [editingRecord, setEditingRecord] = useState<DirectoryRecord | null>(null)
  const [pendingDelete, setPendingDelete] = useState<DirectoryRecord | null>(null)
  const [deleteError, setDeleteError] = useState('')
  const current = detail.currentData?.directory
  const records = detail.currentData?.records ?? []
  const ready = current && !current.archived && !detail.isError && !detail.isFetching
  const canAdd = ready && canAddAttribute(current, current.permissions)
  const canCreateRecord = ready && current.permissions.create
  const canUpdateRecord = ready && current.permissions.update
  const canArchiveRecord = ready && current.permissions.archive
  const canDeleteRecord = ready && current.permissions.delete

  const run = async (action: Promise<unknown>) => {
    setDeleteError('')
    try {
      await action
    } catch (caught) {
      const parsed = personnelError(caught)
      setDeleteError(t(`directories.errors.${parsed.code}`, { defaultValue: t('directories.errors.generic') }))
    }
  }

  return <div className="space-y-3">
    {(canAdd || showValues && canCreateRecord) && <div className="flex flex-wrap items-center gap-2">
      {canAdd && <Button type="button" size="sm" variant="outline" onClick={() => setEditor('attribute')}><Plus className="mr-1.5 h-4 w-4" />{tr('new-directory-attribute')}</Button>}
      {showValues && canCreateRecord && <Button type="button" size="sm" variant="outline" onClick={() => setEditor('record')}><Plus className="mr-1.5 h-4 w-4" />{tr('new-directory-value')}</Button>}
    </div>}
    {detail.isFetching ? <p role="status" className="text-xs text-muted-foreground">{tr('loading')}</p> : detail.isError ? <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">{tr('load-error')}<Button type="button" variant="link" size="sm" onClick={() => void detail.refetch()}>{t('samples.retry')}</Button></div> : showValues && current && <div className="space-y-2 rounded-md border border-border bg-muted/20 p-3">
      <p className="text-sm font-medium">{tr('directory-values')} ({records.length})</p>
      {records.length ? <ul className="max-h-56 space-y-2 overflow-y-auto text-sm">{records.map(record => <li key={record.id} className="flex flex-wrap items-center justify-between gap-2">
        <span className="break-words">{record.label}{record.archived ? ` · ${t('directories.archived')}` : ''}</span>
        <span className="flex flex-wrap gap-1">
          {canUpdateRecord ? <Button type="button" size="sm" variant="ghost" onClick={() => setEditingRecord(record)}>{t('directories.edit')}</Button> : null}
          {canArchiveRecord ? <Button type="button" size="sm" variant="ghost" onClick={() => void run(archiveRecord({ directoryId: current.id, recordId: record.id, body: { organizationId, expectedRevision: record.revision, archived: !record.archived } }).unwrap())}>{record.archived ? t('directories.restore') : t('directories.archive')}</Button> : null}
          {canDeleteRecord ? <Button type="button" size="sm" variant="ghost" className="text-destructive" onClick={() => { setDeleteError(''); setPendingDelete(record) }}>{t('directories.delete')}</Button> : null}
        </span>
      </li>)}</ul> : <p className="text-sm text-muted-foreground">{tr('directory-values-empty')}{!canCreateRecord ? ' ' + tr('value-no-permission') : ''}</p>}
      {deleteError ? <p role="alert" className="text-xs text-destructive">{deleteError}</p> : null}
    </div>}
    {(canAdd || showValues && canCreateRecord) && <p className="text-xs text-muted-foreground">{tr('directory-write-scope')}</p>}
    {editor === 'attribute' && current && <AttributeEditorDialog
      organizationId={organizationId}
      directories={[current]}
      directory={current}
      field={null}
      initialDirectoryId={current.id}
      fixedDirectory
      contextDescription={tr('directory-write-scope')}
      onClose={() => setEditor(null)}
      onSubmit={async (target, fields) => {
        const added = fields.find(field => field.id.startsWith('new:'))
        const saved = await updateDefinition({ directoryId: target.id, body: {
          organizationId,
          expectedRevision: target.revision,
          title: target.title,
          description: target.description,
          archived: target.archived,
          fields,
        } }).unwrap()
        const created = added?.bundleId && saved.fields.find(field => field.bundleId === added.bundleId && !target.fields.some(old => old.id === field.id))
        if (created) onAttributeCreated(created)
      }}
    />}
    {(editor === 'record' || editingRecord) && current && <RecordDialog
      open
      organizationId={organizationId}
      directory={current}
      records={records}
      record={editingRecord}
      description={tr('directory-write-scope')}
      onClose={() => { setEditor(null); setEditingRecord(null) }}
    />}
    <AlertDialog open={pendingDelete != null} onOpenChange={open => { if (!open) { setPendingDelete(null); setDeleteError('') } }}>
      <AlertDialogContent className="z-[80]">
        <AlertDialogHeader>
          <AlertDialogTitle>{t('directories.delete-record-title')}</AlertDialogTitle>
          <AlertDialogDescription>{t('directories.delete-record-body', { name: pendingDelete?.label ?? '' })}</AlertDialogDescription>
        </AlertDialogHeader>
        {deleteError ? <p className="text-sm text-destructive" role="alert">{deleteError}</p> : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={removeState.isLoading}>{t('directories.cancel')}</AlertDialogCancel>
          <Button type="button" variant="destructive" disabled={removeState.isLoading} onClick={() => {
            if (!pendingDelete || !current) return
            void run(deleteRecord({ organizationId, directoryId: current.id, recordId: pendingDelete.id, expectedRevision: pendingDelete.revision }).unwrap().then(() => setPendingDelete(null)))
          }}>{t('directories.delete')}</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>
}
