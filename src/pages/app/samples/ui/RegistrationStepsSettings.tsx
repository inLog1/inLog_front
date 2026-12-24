import { useState } from 'react'
import { closestCenter, DndContext, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { Button } from '../../../../shared/ui/button'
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
import { isDefaultSampleGroup, sampleGroupId } from '../../../../entities/sample/model/section-schema'
import { registrationSteps, type RegistrationStep, type SampleRegistryConfig } from '../model/registry-config'
import { reorderRegistrationSteps } from '../model/registry-settings-order'
import { SampleSelect } from './SampleSelect'
import { RegistrySettingsDeleteButton, SortableSettingsRow } from './RegistrySettingsTable'
import { settingsDeleteCellClass, settingsDeleteHeadClass, useRegistrySettingsSensors } from './use-registry-settings-sensors'

export function RegistrationStepsSettings({ config, onChange }: { config: SampleRegistryConfig; onChange: (config: SampleRegistryConfig) => void }) {
  const steps = registrationSteps(config)
  const [newGroup, setNewGroup] = useState('')
  const [pendingDelete, setPendingDelete] = useState<RegistrationStep | null>(null)
  const [transferTo, setTransferTo] = useState('')
  const sensors = useRegistrySettingsSensors()
  const occupants = pendingDelete ? config.fields.filter(field => field.section === sampleGroupId(pendingDelete.id)) : []
  function dragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return
    onChange({ ...config, registrationSteps: reorderRegistrationSteps(steps, String(active.id), String(over.id)) })
  }
  function confirmDelete() {
    if (!pendingDelete) return
    const groupId = sampleGroupId(pendingDelete.id)
    if (occupants.length) {
      if (!transferTo || transferTo === groupId) return
      onChange({
        ...config,
        fields: config.fields.map(field => field.section === groupId ? { ...field, section: transferTo } : field),
        registrationSteps: steps.filter(item => item.id !== pendingDelete.id),
      })
    } else {
      onChange({ ...config, registrationSteps: steps.filter(item => item.id !== pendingDelete.id) })
    }
    setPendingDelete(null)
  }
  return <div className="space-y-4">
    <div><h3 className="text-sm font-semibold">Этапы регистрации проб</h3><p className="mt-1 text-sm text-muted-foreground">Названия и порядок этапов также определяют группы в карточке пробы. Поля перемещаются вместе с группой. Сохраните изменения после настройки.</p></div>
    <div className="overflow-x-auto rounded-lg border border-border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-10"><span className="sr-only">Перетаскивание</span></TableHead>
            <TableHead>Этап</TableHead>
            <TableHead className={settingsDeleteHeadClass}><span className="sr-only">Удалить</span></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={dragEnd}>
            <SortableContext items={steps.map(step => step.id)} strategy={verticalListSortingStrategy}>
              {steps.map((step, index) => {
                const system = isDefaultSampleGroup(step.id)
                return <SortableSettingsRow key={step.id} id={step.id} dragLabel={`Перетащить этап ${step.label}`}>
                  <TableCell>
                    <Input aria-label={`Название этапа ${index + 1}`} value={step.label} onChange={event => onChange({ ...config, registrationSteps: steps.map(item => item.id === step.id ? { ...item, label: event.target.value } : item) })} />
                  </TableCell>
                  <TableCell className={settingsDeleteCellClass}>
                    <RegistrySettingsDeleteButton
                      label={`группу ${step.label}`}
                      disabled={system}
                      disabledReason={`Штатную группу ${step.label} нельзя удалить`}
                      onClick={() => {
                        setPendingDelete(step)
                        setTransferTo(steps.find(item => item.id !== step.id)?.id.slice('sample-'.length) ?? '')
                      }}
                    />
                  </TableCell>
                </SortableSettingsRow>
              })}
            </SortableContext>
          </DndContext>
        </TableBody>
      </Table>
    </div>
    <div className="flex gap-2"><Input aria-label="Название новой группы" placeholder="Название новой группы" value={newGroup} onChange={event => setNewGroup(event.target.value)} /><Button type="button" variant="outline" disabled={!newGroup.trim()} onClick={() => { onChange({ ...config, registrationSteps: [...steps, { id: `sample-group-${crypto.randomUUID()}`, label: newGroup.trim() }] }); setNewGroup('') }}>Добавить группу</Button></div>
    <AlertDialog open={pendingDelete != null} onOpenChange={open => { if (!open) setPendingDelete(null) }}>
      <AlertDialogContent className="z-[70]">
        <AlertDialogHeader>
          <AlertDialogTitle>Удалить группу</AlertDialogTitle>
          <AlertDialogDescription>{occupants.length ? `В группе «${pendingDelete?.label}» есть поля. Перенесите их в другую группу и удалите этап.` : `Удалить пустую группу «${pendingDelete?.label}»?`}</AlertDialogDescription>
        </AlertDialogHeader>
        {occupants.length ? <label className="grid gap-1 text-sm">Перенести поля в<SampleSelect aria-label="Группа для переноса полей" value={transferTo} options={steps.filter(item => item.id !== pendingDelete?.id).map(item => ({ value: sampleGroupId(item.id), label: item.label }))} onChange={setTransferTo} /></label> : null}
        <AlertDialogFooter>
          <AlertDialogCancel>Отмена</AlertDialogCancel>
          <Button type="button" variant="destructive" disabled={occupants.length > 0 && !transferTo} onClick={confirmDelete}>Удалить</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>
}
