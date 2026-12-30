import { useState } from 'react'
import { closestCenter, DndContext, type DragEndEvent } from '@dnd-kit/core'
import { arrayMove, SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '../../../../shared/ui/button'
import { Checkbox } from '../../../../shared/ui/checkbox'
import { Input } from '../../../../shared/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../../../shared/ui/table'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../../../shared/ui/alert-dialog'
import { orderedRegistryFields, registryColumnWidth } from '../model/registry-columns'
import { sampleCatalogLabel } from '../model/catalog-sync'
import { removeRegistryField } from '../model/registry-settings-order'
import type { SampleRegistryConfig, SampleRegistryField } from '../model/registry-config'
import { SampleFieldEditorDialog } from './SampleFieldEditorDialog'
import { addOrShowRegistryColumn } from '../model/sample-field-sources'
import { SortableSettingsRow } from './RegistrySettingsTable'
import { RegistryFieldActionsMenu } from './RegistryFieldActionsMenu'
import { RegistryFieldTypeLabel } from './RegistryFieldTypeLabel'
import { settingsCheckboxCellClass, settingsCheckboxColHeadClass, settingsCheckboxHeadClass, settingsCompactHeadLabelClass, settingsDeleteCellClass, settingsDeleteHeadClass, settingsDragHeadClass, settingsFieldCellClass, settingsRegistryFieldHeadClass, settingsRegistrySortHeadClass, settingsRegistryTableClass, settingsRegistryTypeHeadClass, settingsRegistryWidthHeadClass, settingsTableContainerClass, settingsTableWrapClass, settingsTypeCellClass, useRegistrySettingsSensors } from './use-registry-settings-sensors'

export function RegistryColumnSettings({ organizationId, config, onChange, onEditField, onDraftOpenChange }: { organizationId: number; config: SampleRegistryConfig; onChange: (config: SampleRegistryConfig) => void; onEditField?: (field: SampleRegistryField) => void; onDraftOpenChange?: (open: boolean) => void }) {
  const { t } = useTranslation()
  const columns = orderedRegistryFields(config.fields.filter(field => !field.archived), config.columnOrder)
  const [adding, setAdding] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<SampleRegistryField | null>(null)
  const sensors = useRegistrySettingsSensors()
  const update = (id: string, patch: Partial<SampleRegistryField>) => onChange({ ...config, fields: config.fields.map(field => field.id === id ? { ...field, ...patch } : field) })
  function move(from: number, to: number) {
    if (from < 0 || to < 0 || to >= columns.length) return
    if (Boolean(columns[from].pinned) !== Boolean(columns[to].pinned)) return
    const moved = arrayMove(columns, from, to)
    onChange({ ...config, columnOrder: moved.map(field => field.id) })
  }
  function dragEnd({ active, over }: DragEndEvent) {
    if (over && active.id !== over.id) move(columns.findIndex(field => field.id === active.id), columns.findIndex(field => field.id === over.id))
  }
  return <div className="space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h3 className="text-sm font-semibold">{t('samples.settings.columns-title')}</h3><p className="mt-1 text-sm text-muted-foreground">{t('samples.settings.columns-lead')}</p></div>
      <Button type="button" size="sm" variant="outline" aria-expanded={adding} onClick={() => { setAdding(true); onDraftOpenChange?.(true) }}><Plus className="mr-1.5 h-4 w-4" />{t('samples.settings.add-field')}</Button>
    </div>
    <SampleFieldEditorDialog open={adding} organizationId={organizationId} config={config} allowVisibility onOpenChange={open => { setAdding(open); onDraftOpenChange?.(open) }} onSave={field => onChange(addOrShowRegistryColumn(config, field))} />
    <div className={settingsTableWrapClass}>
      <Table className={settingsRegistryTableClass} wrapperClassName={settingsTableContainerClass}>
        <TableHeader>
          <TableRow>
            <TableHead className={settingsDragHeadClass}><span className="sr-only">{t('samples.settings.drag')}</span></TableHead>
            <TableHead className={settingsRegistryFieldHeadClass}>{t('samples.settings.field')}</TableHead>
            <TableHead className={settingsRegistryTypeHeadClass}>{t('samples.settings.type')}</TableHead>
            <TableHead className={`${settingsCheckboxColHeadClass} ${settingsCheckboxHeadClass}`}><span className={settingsCompactHeadLabelClass}>{t('samples.settings.visible')}</span></TableHead>
            <TableHead className={settingsRegistryWidthHeadClass}><span className={settingsCompactHeadLabelClass}>{t('samples.settings.width')}</span></TableHead>
            <TableHead className={`${settingsCheckboxColHeadClass} ${settingsCheckboxHeadClass}`}><span className={settingsCompactHeadLabelClass}>{t('samples.settings.filter')}</span></TableHead>
            <TableHead className={`${settingsRegistrySortHeadClass} ${settingsCheckboxHeadClass}`}><span className={settingsCompactHeadLabelClass}>{t('samples.settings.sort')}</span></TableHead>
            <TableHead className={settingsDeleteHeadClass}><span className={settingsCompactHeadLabelClass}>{t('samples.settings.action')}</span></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={dragEnd}>
            <SortableContext items={columns.map(field => field.id)} strategy={verticalListSortingStrategy}>
              {columns.map(field => <SortableSettingsRow key={field.id} id={field.id} dragLabel={t('samples.settings.drag-column', { name: field.label })}>
                <TableCell className={`${settingsFieldCellClass} ${field.visible ? '' : 'text-muted-foreground'}`} title={field.sourceLabel}>
                  <p className="truncate text-sm font-medium">{sampleCatalogLabel(field)}</p>
                </TableCell>
                <TableCell className={settingsTypeCellClass}><RegistryFieldTypeLabel field={field} /></TableCell>
                <TableCell className={settingsCheckboxCellClass}><div className="flex justify-center"><Checkbox aria-label={t('samples.settings.show-column', { name: field.label })} checked={field.visible} onCheckedChange={checked => update(field.id, { visible: checked === true })} /></div></TableCell>
                <TableCell className="min-w-0"><ColumnWidth key={`${field.id}-${field.width}`} field={field} onChange={patch => update(field.id, patch)} /></TableCell>
                <TableCell className={settingsCheckboxCellClass}><div className="flex justify-center"><Checkbox aria-label={t('samples.settings.filter-field', { name: field.label })} checked={field.filterable} onCheckedChange={checked => update(field.id, { filterable: checked === true })} /></div></TableCell>
                <TableCell className={settingsCheckboxCellClass}><div className="flex justify-center"><Checkbox aria-label={t('samples.settings.sort-field', { name: field.label })} checked={field.sortable} onCheckedChange={checked => update(field.id, { sortable: checked === true })} /></div></TableCell>
                <TableCell className={settingsDeleteCellClass}>
                  <RegistryFieldActionsMenu fieldName={field.label} onEdit={() => onEditField?.(field)} onDelete={() => setPendingDelete(field)} />
                </TableCell>
              </SortableSettingsRow>)}
            </SortableContext>
          </DndContext>
        </TableBody>
      </Table>
    </div>
    {!columns.some(field => field.visible) ? <p role="status" className="text-sm text-amber-700">{t('samples.settings.all-hidden')}</p> : null}
    <AlertDialog open={pendingDelete != null} onOpenChange={open => { if (!open) setPendingDelete(null) }}>
      <AlertDialogContent className="z-[70]">
        <AlertDialogHeader>
          <AlertDialogTitle>{t('samples.settings.delete-field')}</AlertDialogTitle>
          <AlertDialogDescription>{t('samples.settings.delete-field-registry-lead', { name: pendingDelete?.label ?? '' })}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('samples.settings.cancel')}</AlertDialogCancel>
          <Button type="button" variant="destructive" onClick={() => { if (!pendingDelete) return; onChange(removeRegistryField(config, pendingDelete.id)); setPendingDelete(null) }}>{t('samples.settings.delete')}</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>
}

function ColumnWidth({ field, onChange }: { field: SampleRegistryField; onChange: (patch: Partial<SampleRegistryField>) => void }) {
  const { t } = useTranslation()
  const [value, setValue] = useState(String(registryColumnWidth(field)))
  const commit = () => {
    const width = registryColumnWidth({ ...field, width: value ? Number(value) : undefined })
    setValue(String(width)); onChange({ width })
  }
  return <Input aria-label={t('samples.settings.column-width', { name: field.label })} type="number" min={64} max={600} step={8} className="h-8 w-full min-w-0 px-2" value={value} onChange={event => setValue(event.target.value)} onBlur={commit} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }} />
}
