import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import {
  useApplySampleRegistryStructureMutation,
  useGetSampleRegistryConfigQuery,
} from '../../../entities/sample/model/sampleApi'
import { sampleFieldType } from '../../../entities/sample/model/catalog-fields'
import { projectSampleRegistrySchema, sampleFieldOrigin, sampleGroupId } from '../../../entities/sample/model/section-schema'
import type { SampleRegistryField } from '../../../entities/sample/model/registry-config'
import type { SampleStructureOperation } from '../../../entities/sample/model/section-schema'
import { directoryBelongsToSection } from '../../../entities/personnel/model/directory-sections'
import { useGetDirectoriesQuery } from '../../../entities/personnel/model/personnelApi'
import type { CatalogAttributeType } from '../../../entities/personnel/model/types'
import { sampleFieldTypeLockReason, sampleFieldTypeLocked } from '../../../entities/sample/model/field-type-change'
import { sampleTypeDirectoryId } from '../../../entities/sample/model/catalog'
import { DirectorySourceActions } from './DirectorySourceActions'
import { Button } from '../../../shared/ui/button'
import { Checkbox } from '../../../shared/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../../shared/ui/dialog'
import { Input } from '../../../shared/ui/input'
import { PageState } from '../../../shared/ui/page'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../shared/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../../shared/ui/table'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../../shared/ui/alert-dialog'

type Editor =
  | { mode: 'create-field' }
  | { mode: 'edit-field'; fieldId: string }
  | { mode: 'create-group' }
  | { mode: 'rename-group'; groupId: string }

export function SampleAttributeCatalog({
  organizationId,
  groupId,
  canUpdate,
  query,
}: {
  organizationId: number
  groupId: string | null
  canUpdate: boolean
  query: string
}) {
  const { t } = useTranslation()
  const configQuery = useGetSampleRegistryConfigQuery(organizationId, { refetchOnMountOrArgChange: true })
  const directoriesQuery = useGetDirectoriesQuery({ organizationId })
  const [apply, applyState] = useApplySampleRegistryStructureMutation()
  const [editor, setEditor] = useState<Editor | null>(null)
  const [pendingDelete, setPendingDelete] = useState<SampleRegistryField | null>(null)
  const [pendingGroupDelete, setPendingGroupDelete] = useState<string | null>(null)
  const [transferTo, setTransferTo] = useState('')
  const config = configQuery.currentData
  const schema = useMemo(() => config ? projectSampleRegistrySchema(config) : null, [config])
  const needle = query.trim().toLowerCase()
  const rows = (schema?.attributes ?? []).filter((item) => {
    if (groupId && item.groupId !== groupId) return false
    if (!needle) return true
    return item.label.toLowerCase().includes(needle) || item.id.toLowerCase().includes(needle)
  })

  const run = async (operation: SampleStructureOperation, success: string) => {
    if (!config) return false
    try {
      await apply({ organizationId, expectedRevision: config.revision ?? 0, operation }).unwrap()
      toast.success(success)
      return true
    } catch {
      toast.error(t('directories.samples.save-error'))
      void configQuery.refetch()
      return false
    }
  }

  if (configQuery.isLoading) return <PageState kind="loading" description={t('directories.loading')} />
  if (configQuery.isError || !config || !schema) {
    return <PageState kind="error" description={t('directories.samples.unavailable')} action={<Button type="button" variant="outline" onClick={() => void configQuery.refetch()}>{t('workspace.retry')}</Button>} />
  }

  const group = schema.groups.find((item) => item.id === groupId) ?? null
  const directories = (directoriesQuery.currentData?.directories ?? []).filter((item) => !item.archived && directoryBelongsToSection(item, 'samples'))

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold">{group?.label ?? t('directories.sections.samples')}</h3>
          <p className="mt-1 text-sm text-muted-foreground">{t('directories.samples.lead')}</p>
        </div>
        {canUpdate ? (
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => setEditor({ mode: 'create-group' })}>{t('directories.samples.add-group')}</Button>
            {group && !group.system ? <Button type="button" size="sm" variant="outline" onClick={() => setEditor({ mode: 'rename-group', groupId: group.id })}>{t('directories.samples.rename-group')}</Button> : null}
            {group && !group.system ? <Button type="button" size="sm" variant="outline" onClick={() => { setPendingGroupDelete(group.id); setTransferTo(schema.groups.find((item) => item.id !== group.id)?.id ?? '') }}>{t('directories.samples.delete-group')}</Button> : null}
            <Button type="button" size="sm" onClick={() => setEditor({ mode: 'create-field' })}>{t('directories.catalog.add')}</Button>
          </div>
        ) : null}
      </div>
      {rows.length === 0 ? <PageState kind="empty" description={t('directories.catalog.empty-attributes')} /> : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('directories.catalog.columns.group')}</TableHead>
              <TableHead>{t('directories.catalog.columns.name')}</TableHead>
              <TableHead>{t('directories.catalog.columns.type')}</TableHead>
              <TableHead>{t('directories.catalog.columns.required')}</TableHead>
              <TableHead>{t('directories.catalog.columns.status')}</TableHead>
              <TableHead className="w-12"><span className="sr-only">{t('directories.catalog.columns.actions')}</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => {
              const field = config.fields.find((item) => item.id === row.id)
              if (!field) return null
              const origin = sampleFieldOrigin(field)
              return (
                <TableRow key={row.id}>
                  <TableCell className="text-muted-foreground">{schema.groups.find((item) => item.id === row.groupId)?.label ?? row.groupId}</TableCell>
                  <TableCell className="font-medium">{row.label}{field.visible ? '' : ` · ${t('directories.samples.hidden-column')}`}</TableCell>
                  <TableCell>{t(`directories.catalog.types.${row.type === 'document' ? 'file' : row.type}`, { defaultValue: row.type })}</TableCell>
                  <TableCell>{row.required ? t('directories.value-yes') : t('directories.value-no')}</TableCell>
                  <TableCell>
                    <span className="flex flex-wrap gap-1">
                      <span className="inline-flex rounded-full bg-muted px-2 py-0.5 text-xs">{row.archived ? t('directories.catalog.state-archived') : t('directories.catalog.state-active')}</span>
                      <span className="inline-flex rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">{t(`directories.samples.origin-${origin}`)}</span>
                    </span>
                  </TableCell>
                  <TableCell className="text-right">
                    {canUpdate ? (
                      <div className="flex justify-end gap-1">
                        <Button type="button" size="sm" variant="ghost" onClick={() => setEditor({ mode: 'edit-field', fieldId: field.id })}>{t('directories.catalog.edit')}</Button>
                        {!field.system ? <Button type="button" size="sm" variant="ghost" onClick={() => void run(field.archived ? { type: 'restore-field', fieldId: field.id } : { type: 'archive-field', fieldId: field.id }, t('directories.catalog.saved'))}>{field.archived ? t('directories.samples.restore') : t('directories.samples.archive')}</Button> : null}
                        {!field.system ? <Button type="button" size="sm" variant="ghost" className="text-destructive" onClick={() => setPendingDelete(field)}>{t('directories.catalog.delete')}</Button> : null}
                      </div>
                    ) : null}
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      )}

      {editor ? (
        <SampleCatalogEditor
          editor={editor}
          organizationId={organizationId}
          configFields={config.fields}
          groups={schema.groups}
          directories={directories}
          busy={applyState.isLoading}
          onClose={() => setEditor(null)}
          onSubmit={async (operation, message) => {
            if (await run(operation, message)) setEditor(null)
          }}
        />
      ) : null}

      <AlertDialog open={pendingDelete != null} onOpenChange={(open) => { if (!open) setPendingDelete(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('directories.catalog.delete-title')}</AlertDialogTitle>
            <AlertDialogDescription>{t('directories.samples.delete-field', { name: pendingDelete?.label ?? '' })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('directories.cancel')}</AlertDialogCancel>
            <Button type="button" variant="destructive" disabled={applyState.isLoading} onClick={() => { if (!pendingDelete) return; void run({ type: 'delete-field', fieldId: pendingDelete.id }, t('directories.catalog.deleted')).then((ok) => { if (ok) setPendingDelete(null) }) }}>{t('directories.catalog.delete')}</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={pendingGroupDelete != null} onOpenChange={(open) => { if (!open) setPendingGroupDelete(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('directories.samples.delete-group')}</AlertDialogTitle>
            <AlertDialogDescription>{t('directories.samples.delete-group-lead')}</AlertDialogDescription>
          </AlertDialogHeader>
          {schema.attributes.some((item) => item.groupId === pendingGroupDelete) ? (
            <label className="grid gap-1 text-sm">
              {t('directories.samples.transfer-to')}
              <Select value={transferTo} onValueChange={setTransferTo}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {schema.groups.filter((item) => item.id !== pendingGroupDelete).map((item) => <SelectItem key={item.id} value={item.id}>{item.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </label>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel>{t('directories.cancel')}</AlertDialogCancel>
            <Button type="button" variant="destructive" disabled={applyState.isLoading} onClick={() => { if (!pendingGroupDelete) return; void run({ type: 'delete-group', groupId: pendingGroupDelete, transferTo: transferTo || undefined }, t('directories.catalog.saved')).then((ok) => { if (ok) setPendingGroupDelete(null) }) }}>{t('directories.samples.delete-group')}</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function SampleCatalogEditor({
  editor,
  organizationId,
  configFields,
  groups,
  directories,
  busy,
  onClose,
  onSubmit,
}: {
  editor: Editor
  organizationId: number
  configFields: SampleRegistryField[]
  groups: { id: string; label: string }[]
  directories: { id: string; title: string; archived: boolean; permissions: { read: boolean; create: boolean; update: boolean; archive: boolean; delete: boolean; structure: boolean }; fields: { id: string; label: string; type: CatalogAttributeType; required: boolean; archived: boolean }[] }[]
  busy: boolean
  onClose: () => void
  onSubmit: (operation: SampleStructureOperation, message: string) => Promise<void>
}) {
  const { t } = useTranslation()
  const existing = editor.mode === 'edit-field' ? configFields.find((field) => field.id === editor.fieldId) : undefined
  const [label, setLabel] = useState(editor.mode === 'rename-group' ? groups.find((item) => item.id === editor.groupId)?.label ?? '' : existing?.label ?? '')
  const [groupId, setGroupId] = useState(existing?.section ?? groups[0]?.id ?? 'receipt')
  const typeLocked = Boolean(existing && sampleFieldTypeLocked(existing))
  const lockReason = existing ? sampleFieldTypeLockReason(existing) : null
  const [type, setType] = useState<CatalogAttributeType | 'select'>(existing?.type === 'select' ? 'select' : existing?.type === 'document' ? 'file' : existing?.type === 'number' || existing?.type === 'date' || existing?.type === 'checkbox' || existing?.type === 'phone' || existing?.type === 'email' ? existing.type : 'text')
  const [directoryIdEdit, setDirectoryIdEdit] = useState(existing?.directoryId ?? '')
  const [required, setRequired] = useState(existing?.requiredOverride ?? Boolean(existing?.required))
  const [visible, setVisible] = useState(existing?.visible ?? true)
  const [source, setSource] = useState<'card' | 'attribute' | 'directory'>(existing?.attributeId ? 'attribute' : existing?.directoryId ? 'directory' : 'card')
  const [attributeId, setAttributeId] = useState(existing?.attributeId ?? '')
  const [directoryId, setDirectoryId] = useState(existing?.directoryId ?? '')
  const attributes = directories.flatMap((directory) => directory.fields.filter((field) => !field.archived).map((field) => ({ directory, field })))
  const attribute = attributes.find((item) => item.field.id === attributeId)
  const directory = directories.find((item) => item.id === directoryId)

  const save = async () => {
    if (editor.mode === 'create-group' || editor.mode === 'rename-group') {
      if (!label.trim()) return
      if (editor.mode === 'create-group') await onSubmit({ type: 'add-group', label: label.trim() }, t('directories.catalog.saved'))
      else await onSubmit({ type: 'rename-group', groupId: editor.groupId, label: label.trim() }, t('directories.catalog.saved'))
      return
    }
    if (editor.mode === 'edit-field' && existing) {
      if (!typeLocked && type === 'select' && !directoryIdEdit) return
      await onSubmit({
        type: 'update-field',
        fieldId: existing.id,
        patch: {
          label: label.trim() || existing.label,
          section: sampleGroupId(groupId),
          required: existing.constructorRead ? false : required,
          requiredOverride: existing.constructorRead ? false : required,
          visible,
          customLabel: true,
          ...(!typeLocked && type !== 'select' ? { type: sampleFieldType(type as CatalogAttributeType), source: 'card' as const, directoryId: undefined, attributeId: undefined, attributeDirectoryId: undefined } : {}),
          ...(!typeLocked && type === 'select' && directoryIdEdit ? { type: 'select' as const, source: 'directory' as const, directoryId: directoryIdEdit, sourceName: directories.find(item => item.id === directoryIdEdit)?.title, sourceLabel: directories.find(item => item.id === directoryIdEdit)?.title } : {}),
        },
      }, t('directories.catalog.saved'))
      return
    }
    const title = label.trim() || attribute?.field.label || directory?.title || ''
    if (!title) return
    const field: SampleRegistryField = {
      id: `custom-${crypto.randomUUID()}`,
      label: title,
      type: source === 'directory' || type === 'select' ? 'select' : source === 'attribute' && attribute ? sampleFieldType(attribute.field.type) : sampleFieldType(type as CatalogAttributeType),
      section: sampleGroupId(groupId),
      source: type === 'select' ? 'directory' : source,
      visible,
      filterable: true,
      sortable: true,
      required,
      requiredOverride: required,
      archived: false,
      ...(source === 'attribute' && attribute ? { attributeId: attribute.field.id, attributeDirectoryId: attribute.directory.id, sourceLabel: `${attribute.directory.title} → ${attribute.field.label}`, sourceName: attribute.field.label, sourceState: 'active' as const, constraints: undefined } : {}),
      ...((source === 'directory' || type === 'select') && (directory || directories.find(item => item.id === directoryIdEdit)) ? { directoryId: (directory ?? directories.find(item => item.id === directoryIdEdit))!.id, sourceLabel: `Справочник: ${(directory ?? directories.find(item => item.id === directoryIdEdit))!.title}`, sourceName: (directory ?? directories.find(item => item.id === directoryIdEdit))!.title, sourceState: 'active' as const } : {}),
    }
    await onSubmit({ type: 'add-field', field }, t('directories.catalog.created'))
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent>
        <DialogHeader className="border-b border-border pb-3">
          <DialogTitle>{editor.mode === 'create-group' ? t('directories.samples.add-group') : editor.mode === 'rename-group' ? t('directories.samples.rename-group') : editor.mode === 'edit-field' ? t('directories.catalog.edit') : t('directories.catalog.add')}</DialogTitle>
          <DialogDescription>{t('directories.samples.editor-lead')}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <label className="grid gap-1 text-sm" data-field="label">{editor.mode === 'create-group' || editor.mode === 'rename-group' ? t('directories.samples.group-name') : t('directories.catalog.columns.name')}<Input value={label} onChange={(event) => setLabel(event.target.value)} /></label>
          {editor.mode === 'create-field' || editor.mode === 'edit-field' ? (
            <>
              <label className="grid gap-1 text-sm">{t('directories.catalog.columns.group')}
                <Select value={groupId} onValueChange={setGroupId}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{groups.map((item) => <SelectItem key={item.id} value={item.id}>{item.label}</SelectItem>)}</SelectContent>
                </Select>
              </label>
              {editor.mode === 'create-field' ? (
                <>
                  <label className="grid gap-1 text-sm">{t('directories.samples.source')}
                    <Select value={source} onValueChange={(value) => setSource(value as typeof source)}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="card">{t('directories.samples.source-card')}</SelectItem>
                        <SelectItem value="attribute">{t('directories.samples.source-attribute')}</SelectItem>
                        <SelectItem value="directory">{t('directories.samples.source-directory')}</SelectItem>
                      </SelectContent>
                    </Select>
                  </label>
                  {source === 'card' && type !== 'select' ? (
                    <label className="grid gap-1 text-sm">{t('directories.catalog.columns.type')}
                      <Select value={type} onValueChange={(value) => setType(value as CatalogAttributeType)}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {(['text', 'number', 'date', 'checkbox', 'file', 'phone', 'email', 'select'] as const).map((item) => <SelectItem key={item} value={item}>{t(`directories.catalog.types.${item}`, { defaultValue: item === 'select' ? t('samples.field-source.type-select') : item })}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </label>
                  ) : source === 'card' && type === 'select' ? (
                    <label className="grid gap-1 text-sm">{t('directories.samples.source-directory')}
                      <Select value={directoryIdEdit} onValueChange={setDirectoryIdEdit}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>{directories.map((item) => <SelectItem key={item.id} value={item.id}>{item.title}</SelectItem>)}</SelectContent>
                      </Select>
                    </label>
                  ) : source === 'attribute' ? (
                    <label className="grid gap-1 text-sm">{t('directories.samples.source-attribute')}
                      <Select value={attributeId} onValueChange={setAttributeId}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>{attributes.map((item) => <SelectItem key={item.field.id} value={item.field.id}>{`${item.directory.title} → ${item.field.label}`}</SelectItem>)}</SelectContent>
                      </Select>
                    </label>
                  ) : (
                    <label className="grid gap-1 text-sm">{t('directories.samples.source-directory')}
                      <Select value={directoryId} onValueChange={setDirectoryId}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>{directories.map((item) => <SelectItem key={item.id} value={item.id}>{item.title}</SelectItem>)}</SelectContent>
                      </Select>
                    </label>
                  )}
                </>
              ) : typeLocked ? <p className="text-xs text-muted-foreground">{lockReason ? t(`samples.field-source.type-lock-${lockReason}`) : t('directories.catalog.field-type-locked')}</p> : (
                <>
                  <label className="grid gap-1 text-sm">{t('directories.catalog.columns.type')}
                    <Select value={type} onValueChange={(value) => setType(value as CatalogAttributeType | 'select')}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {(['text', 'number', 'date', 'checkbox', 'file', 'phone', 'email', 'select'] as const).map((item) => <SelectItem key={item} value={item}>{t(`directories.catalog.types.${item}`, { defaultValue: item === 'select' ? t('samples.field-source.type-select') : item })}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </label>
                  {type === 'select' ? (
                    <label className="grid gap-1 text-sm">{t('directories.samples.source-directory')}
                      <Select value={directoryIdEdit} onValueChange={setDirectoryIdEdit}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>{directories.map((item) => <SelectItem key={item.id} value={item.id}>{item.title}</SelectItem>)}</SelectContent>
                      </Select>
                    </label>
                  ) : null}
                </>
              )}
              {(() => {
                const managedId = directoryIdEdit || directoryId || existing?.directoryId || (existing?.id === 'sampleType' ? sampleTypeDirectoryId(organizationId) : '')
                const managed = directories.find(item => item.id === managedId)
                return managed ? <DirectorySourceActions organizationId={organizationId} directory={managed as never} showValues onAttributeCreated={() => undefined} /> : null
              })()}
              <label className="flex items-center gap-2 text-sm"><Checkbox disabled={Boolean(existing?.constructorRead)} checked={!existing?.constructorRead && required} onCheckedChange={(checked) => setRequired(checked === true)} />{t('directories.catalog.columns.required')}</label>
              <label className="flex items-center gap-2 text-sm"><Checkbox checked={visible} onCheckedChange={(checked) => setVisible(checked === true)} />{t('directories.samples.show-column')}</label>
            </>
          ) : null}
        </div>
        <DialogFooter className="border-t border-border pt-3">
          <Button type="button" variant="outline" onClick={onClose}>{t('directories.cancel')}</Button>
          <Button type="button" disabled={busy} onClick={() => void save()}>{t('directories.save')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
