import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus } from 'lucide-react'
import { useGetDirectoryQuery, useUpdateDirectoryDefinitionMutation } from '../../../entities/personnel'
import type { DirectoryView } from '../../../entities/personnel/model/personnelApi'
import type { DirectoryField } from '../../../entities/personnel/model/types'
import { Button } from '../../../shared/ui/button'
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
  const [editor, setEditor] = useState<'attribute' | 'record' | null>(null)
  const current = detail.currentData?.directory
  const records = detail.currentData?.records ?? []
  const activeRecords = records.filter(record => !record.archived)
  const ready = current && !current.archived && !detail.isError && !detail.isFetching
  const canAdd = ready && canAddAttribute(current, current.permissions)
  const canCreateRecord = ready && current.permissions.create
  return <div className="space-y-3">
    {(canAdd || showValues && canCreateRecord) && <div className="flex flex-wrap items-center gap-2">
      {canAdd && <Button type="button" size="sm" variant="outline" onClick={() => setEditor('attribute')}><Plus className="mr-1.5 h-4 w-4" />{tr('new-directory-attribute')}</Button>}
      {showValues && canCreateRecord && <Button type="button" size="sm" variant="outline" onClick={() => setEditor('record')}><Plus className="mr-1.5 h-4 w-4" />{tr('new-directory-value')}</Button>}
    </div>}
    {detail.isFetching ? <p role="status" className="text-xs text-muted-foreground">{tr('loading')}</p> : detail.isError ? <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">{tr('load-error')}<Button type="button" variant="link" size="sm" onClick={() => void detail.refetch()}>{t('samples.retry')}</Button></div> : showValues && current && <div className="space-y-2 rounded-md border border-border bg-muted/20 p-3">
      <p className="text-sm font-medium">{tr('directory-values')} ({activeRecords.length})</p>
      {activeRecords.length ? <ul className="max-h-36 space-y-1 overflow-y-auto text-sm">{activeRecords.map(record => <li key={record.id} className="break-words">{record.label}</li>)}</ul> : <p className="text-sm text-muted-foreground">{tr('directory-values-empty')}{!canCreateRecord ? ' ' + tr('value-no-permission') : ''}</p>}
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
        // Use the server-assigned ID, matched by the editor's unique bundle, never a label.
        const created = added?.bundleId && saved.fields.find(field => field.bundleId === added.bundleId && !target.fields.some(old => old.id === field.id))
        if (created) onAttributeCreated(created)
      }}
    />}
    {editor === 'record' && current && <RecordDialog
      open
      organizationId={organizationId}
      directory={current}
      records={records}
      record={null}
      description={tr('directory-write-scope')}
      onClose={() => setEditor(null)}
    />}
  </div>
}
