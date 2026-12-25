import { useState } from 'react'
import { closestCenter, DndContext, type DragEndEvent } from '@dnd-kit/core'
import { arrayMove, SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { Pin, Plus } from 'lucide-react'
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
import { SampleFieldSourceForm } from './SampleFieldSourceForm'
import { RegistrySettingsDeleteButton, SortableSettingsRow } from './RegistrySettingsTable'
import { settingsCheckboxCellClass, settingsCheckboxHeadClass, settingsDeleteCellClass, settingsDeleteHeadClass, useRegistrySettingsSensors } from './use-registry-settings-sensors'

export function RegistryColumnSettings({ organizationId, config, onChange }: { organizationId: number; config: SampleRegistryConfig; onChange: (config: SampleRegistryConfig) => void }) {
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
      <div><h3 className="text-sm font-semibold">Колонки реестра</h3><p className="mt-1 text-sm text-muted-foreground">Перетаскивайте колонки за ручку. Закреплённые колонки располагаются слева. Скрытие колонки не удаляет поле. Новое поле получает тот же идентификатор в карточке, регистрации и каталоге.</p></div>
      <Button type="button" size="sm" variant="outline" aria-expanded={adding} onClick={() => setAdding(value => !value)}><Plus className="mr-1.5 h-4 w-4" />Добавить поле</Button>
    </div>
    {adding ? <SampleFieldSourceForm config={config} organizationId={organizationId} allowVisibility onCancel={() => setAdding(false)} onSave={field => { onChange({ ...config, fields: [...config.fields, field], columnOrder: [...(config.columnOrder ?? config.fields.map(item => item.id)), field.id] }); setAdding(false) }} /> : null}
    <div className="overflow-x-auto rounded-lg border border-border">
      <Table className="w-full [&_th]:px-1.5 [&_td]:px-1.5">
        <TableHeader>
          <TableRow>
            <TableHead className="w-10"><span className="sr-only">Перетаскивание</span></TableHead>
            <TableHead>Поле</TableHead>
            <TableHead className={`w-14 ${settingsCheckboxHeadClass}`}>Видно</TableHead>
            <TableHead className="w-20">Ширина</TableHead>
            <TableHead className="w-16">Закрепить</TableHead>
            <TableHead className={`w-16 ${settingsCheckboxHeadClass}`}>Фильтр</TableHead>
            <TableHead className={`w-20 ${settingsCheckboxHeadClass}`}>Сортировка</TableHead>
            <TableHead className={settingsDeleteHeadClass}><span className="sr-only">Удалить</span></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={dragEnd}>
            <SortableContext items={columns.map(field => field.id)} strategy={verticalListSortingStrategy}>
              {columns.map(field => <SortableSettingsRow key={field.id} id={field.id} dragLabel={`Перетащить колонку ${field.label}`}>
                <TableCell className={`min-w-32 ${field.visible ? '' : 'text-muted-foreground'}`} title={field.sourceLabel}>{sampleCatalogLabel(field)}</TableCell>
                <TableCell className={settingsCheckboxCellClass}><div className="flex justify-center"><Checkbox aria-label={`Показывать колонку ${field.label}`} checked={field.visible} onCheckedChange={checked => update(field.id, { visible: checked === true })} /></div></TableCell>
                <TableCell><ColumnWidth key={`${field.id}-${field.width}`} field={field} onChange={patch => update(field.id, patch)} /></TableCell>
                <TableCell><Button type="button" variant={field.pinned ? 'secondary' : 'ghost'} size="icon" className="h-8 w-8" aria-label={`Закрепить колонку ${field.label}`} aria-pressed={Boolean(field.pinned)} onClick={() => update(field.id, { pinned: !field.pinned })}><Pin className="h-4 w-4" /></Button></TableCell>
                <TableCell className={settingsCheckboxCellClass}><div className="flex justify-center"><Checkbox aria-label={`Фильтр по полю ${field.label}`} checked={field.filterable} onCheckedChange={checked => update(field.id, { filterable: checked === true })} /></div></TableCell>
                <TableCell className={settingsCheckboxCellClass}><div className="flex justify-center"><Checkbox aria-label={`Сортировка по полю ${field.label}`} checked={field.sortable} onCheckedChange={checked => update(field.id, { sortable: checked === true })} /></div></TableCell>
                <TableCell className={settingsDeleteCellClass}>
                  <RegistrySettingsDeleteButton label={`поле ${field.label}`} onClick={() => setPendingDelete(field)} />
                </TableCell>
              </SortableSettingsRow>)}
            </SortableContext>
          </DndContext>
        </TableBody>
      </Table>
    </div>
    {!columns.some(field => field.visible) ? <p role="status" className="text-sm text-amber-700">Все колонки скрыты. Включите хотя бы одну, чтобы увидеть таблицу и выгрузить данные.</p> : null}
    <AlertDialog open={pendingDelete != null} onOpenChange={open => { if (!open) setPendingDelete(null) }}>
      <AlertDialogContent className="z-[70]">
        <AlertDialogHeader>
          <AlertDialogTitle>Удалить поле</AlertDialogTitle>
          <AlertDialogDescription>Удалить неиспользуемое поле «{pendingDelete?.label}»? Источник справочника не удаляется. Поле исчезнет из карточки, регистрации и таблицы.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Отмена</AlertDialogCancel>
          <Button type="button" variant="destructive" onClick={() => { if (!pendingDelete) return; onChange(removeRegistryField(config, pendingDelete.id)); setPendingDelete(null) }}>Удалить</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>
}

function ColumnWidth({ field, onChange }: { field: SampleRegistryField; onChange: (patch: Partial<SampleRegistryField>) => void }) {
  const [value, setValue] = useState(String(registryColumnWidth(field)))
  const commit = () => {
    const width = registryColumnWidth({ ...field, width: value ? Number(value) : undefined })
    setValue(String(width)); onChange({ width })
  }
  return <Input aria-label={`Ширина колонки ${field.label}`} type="number" min={64} max={600} step={8} className="h-8 w-16 px-2" value={value} onChange={event => setValue(event.target.value)} onBlur={commit} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }} />
}
