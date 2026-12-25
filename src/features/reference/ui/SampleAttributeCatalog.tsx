import { GroupSourceAttributes } from './GroupSourceAttributes'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApplySampleRegistryStructureMutation, useGetSampleRegistryConfigQuery } from '../../../entities/sample/model/sampleApi'
import { projectSampleRegistrySchema, sampleFieldOrigin } from '../../../entities/sample/model/section-schema'
import type { SampleRegistryField } from '../../../entities/sample/model/registry-config'
import { personnelError } from '../../../entities/personnel'
import { Button } from '../../../shared/ui/button'
import { PageState } from '../../../shared/ui/page'
import { Input } from '../../../shared/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../../shared/ui/table'
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '../../../shared/ui/alert-dialog'
import { AttributeSettingsDialog } from './AttributeSettingsDialog'
import { AttributeConstraintCell } from './AttributeConstraintCell'
import { useCatalogSourceEditor } from '../model/use-catalog-source-editor'
import { sampleFieldType } from '../../../entities/sample/model/catalog-fields'

export function SampleAttributeCatalog({ organizationId, groupId, canUpdate, query }: { organizationId: number; groupId: string | null; canUpdate: boolean; query: string }) {
  const { t } = useTranslation()
  const result = useGetSampleRegistryConfigQuery(organizationId, { refetchOnMountOrArgChange: true })
  const [apply, saving] = useApplySampleRegistryStructureMutation()
  const [editing, setEditing] = useState<SampleRegistryField | null>(null)
  const [pendingDelete, setPendingDelete] = useState<SampleRegistryField | null>(null)
  const [error, setError] = useState('')
  const [localQuery, setLocalQuery] = useState(query)
  const source = useCatalogSourceEditor(organizationId, editing?.attributeId, editing?.directoryId)
  const config = result.currentData
  if (result.isLoading) return <PageState kind="loading" description={t('directories.loading')} />
  if (result.isError || !config) return <PageState kind="error" description={t('directories.samples.unavailable')} />
  const schema = projectSampleRegistrySchema(config)
  const needle = localQuery.trim().toLowerCase()
  const rows = schema.attributes.filter((field) => (!groupId || field.groupId === groupId) && (!needle || field.label.toLowerCase().includes(needle)))
  const execute = async (operation: Parameters<typeof apply>[0]['operation']) => {
    try { await apply({ organizationId, expectedRevision: config.revision ?? 0, operation }).unwrap() } catch (caught) {
      throw new Error(personnelError(caught).code === 'mock_writer_held' ? t('personnel.catalog-other-tab') : t('directories.samples.save-error'))
    }
  }
  return <div className="space-y-3">
    <h3 className="flex h-8 items-center text-sm font-semibold">{schema.groups.find((group) => group.id === groupId)?.label ?? t('directories.sections.samples')}</h3>
    <Input value={localQuery} onChange={(event) => setLocalQuery(event.target.value)} aria-label={t('directories.catalog.search-attribute')} placeholder={t('directories.catalog.search-attribute')} />
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    {rows.length ? <Table><TableHeader><TableRow>
      <TableHead>{t('directories.catalog.columns.group')}</TableHead><TableHead>{t('directories.catalog.columns.name')}</TableHead><TableHead>{t('directories.catalog.columns.type')}</TableHead><TableHead>{t('directories.catalog.columns.required')}</TableHead><TableHead>{t('directories.catalog.columns.constraints')}</TableHead><TableHead>{t('directories.catalog.columns.status')}</TableHead><TableHead>{t('directories.catalog.columns.actions')}</TableHead>
    </TableRow></TableHeader><TableBody>{rows.map((row) => {
      const field = config.fields.find((item) => item.id === row.id)!
      return <TableRow key={field.id}><TableCell>{schema.groups.find((group) => group.id === row.groupId)?.label}</TableCell>
        <TableCell>{canUpdate ? <Button type="button" variant="link" className="h-auto justify-start p-0 text-left" onClick={() => setEditing(field)}>{field.label}</Button> : field.label}</TableCell>
        <TableCell>{t(`directories.catalog.types.${row.type === 'document' ? 'file' : row.type}`, { defaultValue: row.type })}</TableCell>
        <TableCell>{t(row.required ? 'directories.value-yes' : 'directories.value-no')}</TableCell>
        <TableCell><AttributeConstraintCell field={field} /></TableCell>
        <TableCell>{t(field.archived ? 'directories.catalog.state-archived' : field.visible ? 'directories.catalog.state-active' : 'personnel.constructor.hidden-title')} · {t(`directories.samples.origin-${sampleFieldOrigin(field)}`)}</TableCell>
        <TableCell>{canUpdate && !field.system ? <div className="flex gap-1">
          <Button type="button" size="sm" variant="ghost" disabled={saving.isLoading} onClick={() => { setError(''); void execute({ type: field.archived ? 'restore-field' : 'archive-field', fieldId: field.id }).catch((caught: Error) => setError(caught.message)) }}>{t(field.archived ? 'directories.samples.restore' : 'directories.samples.archive')}</Button>
          <Button type="button" size="sm" variant="ghost" disabled={saving.isLoading} onClick={() => setPendingDelete(field)}>{t('directories.catalog.delete')}</Button>
        </div> : null}</TableCell>
      </TableRow>
    })}</TableBody></Table> : <PageState kind="empty" description={t('directories.catalog.empty-attributes')} />}
    <GroupSourceAttributes organizationId={organizationId} groupIds={schema.groups.filter((group) => !groupId || group.id === groupId).map((group) => `samples:${group.stepId}`)} usedIds={config.fields.filter((field) => !groupId || field.section === groupId).flatMap((field) => field.attributeId ? [field.attributeId] : [])} query={localQuery} />
    {editing ? <AttributeSettingsDialog key={editing.id} initial={{ label: editing.label, required: editing.requiredOverride ?? Boolean(editing.required), visible: editing.visible, constraints: editing.constraints, groupId: editing.section }} groups={schema.groups.map((group) => ({ id: group.id, label: group.label }))}
      typeLabel={t(`directories.catalog.types.${editing.type === 'document' ? 'file' : editing.type}`, { defaultValue: editing.type })}
      constraintType={source.attribute?.type ?? (editing.type === 'select' || editing.type === 'constructor' ? undefined : editing.type === 'document' ? 'file' : editing.type)} lockedType={Boolean(editing.system || editing.constructorFieldId)}
      lockedRequired={editing.archived} lockedVisible={editing.archived} onClose={() => setEditing(null)}
      onSave={async (value) => {
        const linked = Boolean(editing.attributeId || editing.directoryId)
        let sourceSaved = false
        try {
          if (linked) { await source.save(value); sourceSaved = true }
          await execute({ type: 'update-field', fieldId: editing.id, patch: { label: value.label, section: value.groupId, ...(!linked && value.type ? { type: sampleFieldType(value.type) } : {}), required: value.required, requiredOverride: value.required, visible: value.visible, constraints: value.constraints, customLabel: !linked } })
        } catch (caught) {
          const message = caught instanceof Error ? caught.message : t(`directories.errors.${personnelError(caught).code}`, { defaultValue: t('directories.errors.generic') })
          throw new Error((sourceSaved ? `${t('directories.catalog.source-saved-card-failed')} ` : '') + message)
        }
      }} /> : null}
    <AlertDialog open={pendingDelete != null} onOpenChange={(open) => { if (!open && !saving.isLoading) setPendingDelete(null) }}><AlertDialogContent>
      <AlertDialogHeader><AlertDialogTitle>{t('directories.catalog.delete-title')}</AlertDialogTitle><AlertDialogDescription>{t('directories.samples.delete-field', { name: pendingDelete?.label })}</AlertDialogDescription></AlertDialogHeader>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      <AlertDialogFooter><AlertDialogCancel disabled={saving.isLoading}>{t('directories.cancel')}</AlertDialogCancel><Button type="button" variant="destructive" disabled={saving.isLoading} onClick={() => { if (pendingDelete) void execute({ type: 'delete-field', fieldId: pendingDelete.id }).then(() => setPendingDelete(null)).catch((caught: Error) => setError(caught.message)) }}>{t('directories.catalog.delete')}</Button></AlertDialogFooter>
    </AlertDialogContent></AlertDialog>
  </div>
}
