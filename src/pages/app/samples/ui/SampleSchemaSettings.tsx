import { useState } from 'react'
import { closestCenter, DndContext, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { GripVertical } from 'lucide-react'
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
import { sampleSchemaGroups, AUTO_FIELDS } from '../model/sample-schema'
import { addRegistryGroup, removeRegistryField, removeRegistryGroup, renameRegistryGroup, reorderGroupFields, reorderRegistryGroups } from '../model/registry-settings-order'
import { registrationSteps, type RegistrationStep, type SampleRegistryConfig, type SampleRegistryField } from '../model/registry-config'
import { SampleSelect } from './SampleSelect'
import { RegistryGroupDeleteDialog } from './RegistryGroupDeleteDialog'
import { RegistrySettingsDeleteButton, SortableSettingsGroup, SortableSettingsRow } from './RegistrySettingsTable'
import { settingsCheckboxCellClass, settingsCheckboxHeadClass, settingsDeleteCellClass, settingsDeleteHeadClass, useRegistrySettingsSensors } from './use-registry-settings-sensors'

export function SampleSchemaSettings({ config, onChange, onEditSource }: { config: SampleRegistryConfig; onChange: (next: SampleRegistryConfig) => void; onEditSource: (field: SampleRegistryField) => void }) {
  const groups = sampleSchemaGroups(config, true)
  const steps = registrationSteps(config)
  const [search, setSearch] = useState('')
  const [newGroup, setNewGroup] = useState('')
  const [pendingDelete, setPendingDelete] = useState<SampleRegistryField | null>(null)
  const [pendingGroupDelete, setPendingGroupDelete] = useState<RegistrationStep | null>(null)
  const [transferTo, setTransferTo] = useState('')
  const sensors = useRegistrySettingsSensors()
  const searching = Boolean(search.trim())
  const matches = (field: SampleRegistryField) => `${field.label} ${field.sourceLabel ?? ''}`.toLocaleLowerCase('ru').includes(search.trim().toLocaleLowerCase('ru'))
  const update = (id: string, patch: Partial<SampleRegistryField>) => onChange({ ...config, fields: config.fields.map(field => field.id === id ? { ...field, ...patch } : field) })
  function dragFields(section: string, { active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return
    onChange({ ...config, columnOrder: config.columnOrder ?? config.fields.map(field => field.id), fields: reorderGroupFields(config.fields, section, String(active.id), String(over.id)) })
  }
  function dragGroups({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return
    onChange(reorderRegistryGroups(config, String(active.id), String(over.id)))
  }
  function confirmGroupDelete() {
    if (!pendingGroupDelete) return
    const next = removeRegistryGroup(config, pendingGroupDelete.id, transferTo)
    if (!next) return
    onChange(next)
    setPendingGroupDelete(null)
  }
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center gap-3"><Input aria-label="Поиск полей карточки" placeholder="Найти поле по названию или источнику" className="h-9 sm:max-w-sm" value={search} onChange={event => setSearch(event.target.value)} /><p className="text-xs text-muted-foreground">Группы карточки совпадают с этапами регистрации. Порядок групп и полей меняется перетаскиванием.</p></div>
    {searching && !groups.some(group => group.fields.some(matches)) && <p role="status" className="py-4 text-sm text-muted-foreground">Поля не найдены. Измените запрос.</p>}
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={dragGroups}>
      <SortableContext items={groups.map(group => group.stepId)} strategy={verticalListSortingStrategy}>
        {groups.map(group => {
          const visibleFields = group.fields.filter(matches)
          if (searching && !visibleFields.length) return null
          const step = steps.find(item => item.id === group.stepId)
          return <SortableSettingsGroup key={group.stepId} id={group.stepId} dragLabel={`Перетащить группу ${group.label}`} disabled={searching}>
            {({ attributes, listeners }) => <div className="space-y-2" aria-label={`Поля группы ${group.label}`}>
              <div className="flex flex-wrap items-center gap-2 rounded-md bg-muted/60 px-2 py-1.5">
                <Button type="button" variant="ghost" size="icon" className="h-8 w-8 touch-none cursor-grab" disabled={searching} aria-label={`Перетащить группу ${group.label}`} {...attributes} {...listeners}>
                  <GripVertical className="h-4 w-4" />
                </Button>
                <Input className="h-9 min-w-40 flex-1" aria-label={`Название группы ${group.label}`} value={step?.label ?? group.label} onChange={event => onChange(renameRegistryGroup(config, group.stepId, event.target.value))} onBlur={() => { if (!(step?.label ?? group.label).trim()) onChange(renameRegistryGroup(config, group.stepId, group.label)) }} />
                <span className="text-sm text-muted-foreground">{visibleFields.length}</span>
                <RegistrySettingsDeleteButton
                  label={`группу ${group.label}`}
                  disabled={steps.length < 2}
                  disabledReason="Нельзя удалить последнюю группу"
                  onClick={() => {
                    if (!step) return
                    setPendingGroupDelete(step)
                    setTransferTo(steps.find(item => item.id !== step.id)?.id.slice('sample-'.length) ?? '')
                  }}
                />
              </div>
              {visibleFields.length ? <div className="overflow-x-auto rounded-lg border border-border">
                <Table className="w-full table-fixed [&_th]:px-1.5 [&_td]:px-1.5">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-10"><span className="sr-only">Перетаскивание</span></TableHead>
                      <TableHead>Поле</TableHead>
                      <TableHead className="w-44">Группа</TableHead>
                      <TableHead className={`w-28 ${settingsCheckboxHeadClass}`}>Обязательно</TableHead>
                      <TableHead className={settingsDeleteHeadClass}><span className="sr-only">Удалить</span></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={event => dragFields(group.id, event)}>
                      <SortableContext items={visibleFields.map(field => field.id)} strategy={verticalListSortingStrategy}>
                        {visibleFields.map(field => <SortableSettingsRow key={field.id} id={field.id} dragLabel={`Перетащить поле ${field.label}`} disabled={searching}>
                          <TableCell>
                            <div className="space-y-1">
                              <Input className="h-9" aria-label={`Название поля ${field.label}`} value={field.label} onChange={event => update(field.id, { label: event.target.value, customLabel: true })} onBlur={() => { if (!field.label.trim()) update(field.id, { label: field.sourceName || field.id }) }} />
                              <p className="break-words text-xs text-muted-foreground">{field.sourceLabel || (field.system ? 'Системное поле' : field.attributeId || field.directoryId || field.constructorFieldId ? 'Внешний источник' : 'Поле карточки')}{field.archived ? ' · архив' : ''}{field.visible ? '' : ' · колонка скрыта'}</p>
                              {!field.system && !field.constructorFieldId ? <Button type="button" size="sm" variant="link" className="h-auto p-0" onClick={() => onEditSource(field)}>Настроить источник и тип</Button> : null}
                              {!field.system ? field.archived ? <Button type="button" size="sm" variant="outline" onClick={() => update(field.id, { archived: false })}>Восстановить</Button> : <Button type="button" size="sm" variant="outline" onClick={() => update(field.id, { archived: true, visible: false })}>Архивировать</Button> : null}
                              {field.id === 'code' ? <p className="text-xs text-muted-foreground">Формируется автоматически; значение нельзя менять вручную.</p> : field.id === 'photo' ? <p className="text-xs text-muted-foreground">Фото можно добавить при регистрации или позже. Сохранение без фото разрешено.</p> : ['location', 'receivedAt'].includes(field.id) ? <p className="text-xs text-muted-foreground">Обязательность применяется после поступления; при запланированном отборе поле можно оставить пустым.</p> : field.id === 'inspectionNote' ? <p className="text-xs text-muted-foreground">При ограничениях и несоответствии замечание обязательно независимо от этой настройки.</p> : null}
                            </div>
                          </TableCell>
                          <TableCell>
                            <SampleSelect aria-label={`Группа поля ${field.label}`} value={field.section} options={groups.map(item => ({ value: item.id, label: item.label }))} onChange={section => update(field.id, { section })} />
                          </TableCell>
                          <TableCell className={settingsCheckboxCellClass}>
                            <div className="flex justify-center">
                              <Checkbox aria-label={`Обязательное поле ${field.label}`} disabled={AUTO_FIELDS.includes(field.id)} checked={!AUTO_FIELDS.includes(field.id) && (field.requiredOverride ?? Boolean(field.required))} onCheckedChange={checked => update(field.id, { requiredOverride: checked === true })} />
                            </div>
                          </TableCell>
                          <TableCell className={settingsDeleteCellClass}>
                            <RegistrySettingsDeleteButton label={`поле ${field.label}`} onClick={() => setPendingDelete(field)} />
                          </TableCell>
                        </SortableSettingsRow>)}
                      </SortableContext>
                    </DndContext>
                  </TableBody>
                </Table>
              </div> : <p className="px-3 text-sm text-muted-foreground">В группе пока нет полей.</p>}
            </div>}
          </SortableSettingsGroup>
        })}
      </SortableContext>
    </DndContext>
    <div className="flex gap-2"><Input aria-label="Название новой группы карточки" placeholder="Название новой группы" value={newGroup} onChange={event => setNewGroup(event.target.value)} /><Button type="button" variant="outline" disabled={!newGroup.trim()} onClick={() => { onChange(addRegistryGroup(config, newGroup)); setNewGroup('') }}>Добавить группу</Button></div>
    <AlertDialog open={pendingDelete != null} onOpenChange={open => { if (!open) setPendingDelete(null) }}>
      <AlertDialogContent className="z-[70]">
        <AlertDialogHeader>
          <AlertDialogTitle>Удалить поле</AlertDialogTitle>
          <AlertDialogDescription>Удалить неиспользуемое поле «{pendingDelete?.label}»? Источник справочника не удаляется.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Отмена</AlertDialogCancel>
          <Button type="button" variant="destructive" onClick={() => { if (!pendingDelete) return; onChange(removeRegistryField(config, pendingDelete.id)); setPendingDelete(null) }}>Удалить</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    <RegistryGroupDeleteDialog
      config={config}
      pendingDelete={pendingGroupDelete}
      transferTo={transferTo}
      onTransferToChange={setTransferTo}
      onOpenChange={open => { if (!open) setPendingGroupDelete(null) }}
      onConfirm={confirmGroupDelete}
    />
  </div>
}
