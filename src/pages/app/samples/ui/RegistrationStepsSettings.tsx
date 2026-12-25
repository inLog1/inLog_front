import { useState } from 'react'
import { closestCenter, DndContext, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { Button } from '../../../../shared/ui/button'
import { Input } from '../../../../shared/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../../../shared/ui/table'
import { registrationSteps, type RegistrationStep, type SampleRegistryConfig } from '../model/registry-config'
import { addRegistryGroup, removeRegistryGroup, renameRegistryGroup, reorderRegistryGroups } from '../model/registry-settings-order'
import { RegistryGroupDeleteDialog } from './RegistryGroupDeleteDialog'
import { RegistrySettingsDeleteButton, SortableSettingsRow } from './RegistrySettingsTable'
import { settingsDeleteCellClass, settingsDeleteHeadClass, useRegistrySettingsSensors } from './use-registry-settings-sensors'

export function RegistrationStepsSettings({ config, onChange }: { config: SampleRegistryConfig; onChange: (config: SampleRegistryConfig) => void }) {
  const steps = registrationSteps(config)
  const [newGroup, setNewGroup] = useState('')
  const [pendingDelete, setPendingDelete] = useState<RegistrationStep | null>(null)
  const [transferTo, setTransferTo] = useState('')
  const sensors = useRegistrySettingsSensors()
  function dragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return
    onChange(reorderRegistryGroups(config, String(active.id), String(over.id)))
  }
  function confirmDelete() {
    if (!pendingDelete) return
    const next = removeRegistryGroup(config, pendingDelete.id, transferTo)
    if (!next) return
    onChange(next)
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
              {steps.map((step, index) => <SortableSettingsRow key={step.id} id={step.id} dragLabel={`Перетащить этап ${step.label}`}>
                  <TableCell>
                    <Input aria-label={`Название этапа ${index + 1}`} value={step.label} onChange={event => onChange(renameRegistryGroup(config, step.id, event.target.value))} />
                  </TableCell>
                  <TableCell className={settingsDeleteCellClass}>
                    <RegistrySettingsDeleteButton
                      label={`группу ${step.label}`}
                      disabled={steps.length < 2}
                      disabledReason="Нельзя удалить последнюю группу"
                      onClick={() => {
                        setPendingDelete(step)
                        setTransferTo(steps.find(item => item.id !== step.id)?.id.slice('sample-'.length) ?? '')
                      }}
                    />
                  </TableCell>
                </SortableSettingsRow>)}
            </SortableContext>
          </DndContext>
        </TableBody>
      </Table>
    </div>
    <div className="flex gap-2"><Input aria-label="Название новой группы" placeholder="Название новой группы" value={newGroup} onChange={event => setNewGroup(event.target.value)} /><Button type="button" variant="outline" disabled={!newGroup.trim()} onClick={() => { onChange(addRegistryGroup(config, newGroup)); setNewGroup('') }}>Добавить группу</Button></div>
    <RegistryGroupDeleteDialog
      config={config}
      pendingDelete={pendingDelete}
      transferTo={transferTo}
      onTransferToChange={setTransferTo}
      onOpenChange={open => { if (!open) setPendingDelete(null) }}
      onConfirm={confirmDelete}
    />
  </div>
}
