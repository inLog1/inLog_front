import { useState } from 'react'
import { closestCenter, DndContext, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { useTranslation } from 'react-i18next'
import { Button } from '../../../../shared/ui/button'
import { Input } from '../../../../shared/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../../../shared/ui/table'
import { registrationSteps, type RegistrationStep, type SampleRegistryConfig } from '../model/registry-config'
import { addRegistryGroup, removeRegistryGroup, renameRegistryGroup, reorderRegistryGroups } from '../model/registry-settings-order'
import { RegistryGroupDeleteDialog } from './RegistryGroupDeleteDialog'
import { RegistrySettingsDeleteButton, SortableSettingsRow } from './RegistrySettingsTable'
import { settingsDeleteCellClass, settingsDragHeadClass, settingsStepsDeleteHeadClass, settingsStepsTableClass, settingsTableContainerClass, settingsTableWrapClass, useRegistrySettingsSensors } from './use-registry-settings-sensors'

export function RegistrationStepsSettings({ config, onChange }: { config: SampleRegistryConfig; onChange: (config: SampleRegistryConfig) => void }) {
  const { t } = useTranslation()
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
    <div><h3 className="text-sm font-semibold">{t('samples.settings.registration')}</h3><p className="mt-1 text-sm text-muted-foreground">{t('samples.settings.registration-lead')}</p></div>
    <div className={settingsTableWrapClass}>
      <Table className={settingsStepsTableClass} wrapperClassName={settingsTableContainerClass}>
        <TableHeader>
          <TableRow>
            <TableHead className={settingsDragHeadClass}><span className="sr-only">{t('samples.settings.drag')}</span></TableHead>
            <TableHead>{t('samples.settings.stage')}</TableHead>
            <TableHead className={settingsStepsDeleteHeadClass}><span className="sr-only">{t('samples.settings.delete')}</span></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={dragEnd}>
            <SortableContext items={steps.map(step => step.id)} strategy={verticalListSortingStrategy}>
              {steps.map((step, index) => <SortableSettingsRow key={step.id} id={step.id} dragLabel={t('samples.settings.drag-stage', { name: step.label })}>
                  <TableCell className="min-w-0">
                    <Input className="min-w-0" aria-label={t('samples.settings.stage-name', { n: index + 1 })} value={step.label} onChange={event => onChange(renameRegistryGroup(config, step.id, event.target.value))} />
                  </TableCell>
                  <TableCell className={settingsDeleteCellClass}>
                    <RegistrySettingsDeleteButton
                      label={t('samples.settings.group-delete-label', { name: step.label })}
                      disabled={steps.length < 2}
                      disabledReason={t('samples.settings.last-group')}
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
    <div className="flex gap-2"><Input aria-label={t('samples.settings.new-group')} placeholder={t('samples.settings.new-group')} value={newGroup} onChange={event => setNewGroup(event.target.value)} onKeyDown={event => { if (event.key !== 'Enter' || event.nativeEvent.isComposing) return; event.preventDefault(); if (!newGroup.trim()) return; onChange(addRegistryGroup(config, newGroup)); setNewGroup('') }} /><Button type="button" variant="outline" disabled={!newGroup.trim()} onClick={() => { onChange(addRegistryGroup(config, newGroup)); setNewGroup('') }}>{t('samples.settings.add-group')}</Button></div>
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
