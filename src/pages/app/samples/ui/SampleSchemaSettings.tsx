import { useState } from 'react'
import { closestCenter, DndContext, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { GripVertical } from 'lucide-react'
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
import { constructorFillEnabled } from '../../../../entities/sample'
import { sampleCustomSchemaSections, sampleSchemaGroups, AUTO_FIELDS } from '../model/sample-schema'
import { addRegistryGroup, removeRegistryField, removeRegistryGroup, renameRegistryGroup, reorderGroupFields, reorderRegistryGroups } from '../model/registry-settings-order'
import { registrationSteps, type RegistrationStep, type SampleRegistryConfig, type SampleRegistryField } from '../model/registry-config'
import { SampleSelect } from './SampleSelect'
import { RegistryFieldTypeLabel } from './RegistryFieldTypeLabel'
import { RegistryFieldActionsMenu } from './RegistryFieldActionsMenu'
import { RegistryGroupDeleteDialog } from './RegistryGroupDeleteDialog'
import { RegistrySettingsDeleteButton, SortableSettingsGroup, SortableSettingsRow } from './RegistrySettingsTable'
import { settingsCardFieldHeadClass, settingsCardGroupHeadClass, settingsCardTableClass, settingsCardTypeHeadClass, settingsCheckboxCellClass, settingsCheckboxHeadClass, settingsCompactHeadLabelClass, settingsCustomFieldHeadClass, settingsCustomGroupHeadClass, settingsCustomTypeHeadClass, settingsDeleteCellClass, settingsDeleteHeadClass, settingsDragHeadClass, settingsFieldCellClass, settingsRequiredHeadClass, settingsSelectCellClass, settingsSelectClass, settingsTableContainerClass, settingsTableWrapClass, settingsTypeCellClass, useRegistrySettingsSensors } from './use-registry-settings-sensors'

export function SampleSchemaSettings({ config, onChange, onEditSource }: { config: SampleRegistryConfig; onChange: (next: SampleRegistryConfig) => void; onEditSource: (field: SampleRegistryField) => void }) {
  const { t } = useTranslation()
  const groups = sampleSchemaGroups(config, true)
  const customSections = sampleCustomSchemaSections(config, true)
  const steps = registrationSteps(config)
  const [search, setSearch] = useState('')
  const [newGroup, setNewGroup] = useState('')
  const [pendingDelete, setPendingDelete] = useState<SampleRegistryField | null>(null)
  const [pendingGroupDelete, setPendingGroupDelete] = useState<RegistrationStep | null>(null)
  const [transferTo, setTransferTo] = useState('')
  const sensors = useRegistrySettingsSensors()
  const searching = Boolean(search.trim())
  const matches = (field: SampleRegistryField) => `${field.label} ${field.sourceLabel ?? ''}`.toLocaleLowerCase('ru').includes(search.trim().toLocaleLowerCase('ru'))
  const customFieldsMatch = customSections.some(section => section.subsections.some(subsection => subsection.fields.some(matches)))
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
    <div className="flex flex-wrap items-center gap-3"><Input aria-label={t('samples.settings.card-search')} placeholder={t('samples.settings.card-search-placeholder')} className="h-9 sm:max-w-sm" value={search} onChange={event => setSearch(event.target.value)} /><p className="text-xs text-muted-foreground">{t('samples.settings.card-hint')}</p></div>
    {searching && !groups.some(group => group.fields.some(matches)) && !customFieldsMatch && <p role="status" className="py-4 text-sm text-muted-foreground">{t('samples.settings.card-empty-search')}</p>}
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={dragGroups}>
      <SortableContext items={groups.map(group => group.stepId)} strategy={verticalListSortingStrategy}>
        {groups.map(group => {
          const visibleFields = group.fields.filter(matches)
          if (searching && !visibleFields.length) return null
          const step = steps.find(item => item.id === group.stepId)
          return <SortableSettingsGroup key={group.stepId} id={group.stepId} dragLabel={t('samples.settings.drag-group', { name: group.label })} disabled={searching}>
            {({ attributes, listeners }) => <div className="space-y-2" aria-label={t('samples.settings.group-fields', { name: group.label })}>
              <div className="flex flex-wrap items-center gap-2 rounded-md bg-muted/60 px-2 py-1.5">
                <Button type="button" variant="ghost" size="icon" className="h-8 w-8 touch-none cursor-grab" disabled={searching} aria-label={t('samples.settings.drag-group', { name: group.label })} {...attributes} {...listeners}>
                  <GripVertical className="h-4 w-4" />
                </Button>
                <Input className="h-9 min-w-40 flex-1" aria-label={t('samples.settings.group-name', { name: group.label })} value={step?.label ?? group.label} onChange={event => onChange(renameRegistryGroup(config, group.stepId, event.target.value))} onBlur={() => { if (!(step?.label ?? group.label).trim()) onChange(renameRegistryGroup(config, group.stepId, group.label)) }} />
                <span className="text-sm text-muted-foreground">{visibleFields.length}</span>
                <RegistrySettingsDeleteButton
                  label={t('samples.settings.group-delete-label', { name: group.label })}
                  disabled={steps.length < 2}
                  disabledReason={t('samples.settings.last-group')}
                  onClick={() => {
                    if (!step) return
                    setPendingGroupDelete(step)
                    setTransferTo(steps.find(item => item.id !== step.id)?.id.slice('sample-'.length) ?? '')
                  }}
                />
              </div>
              {visibleFields.length ? <div className={settingsTableWrapClass}>
                <Table className={settingsCardTableClass} wrapperClassName={settingsTableContainerClass}>
                  <TableHeader>
                    <TableRow>
                      <TableHead className={settingsDragHeadClass}><span className="sr-only">{t('samples.settings.drag')}</span></TableHead>
                      <TableHead className={settingsCardFieldHeadClass}>{t('samples.settings.field')}</TableHead>
                      <TableHead className={settingsCardTypeHeadClass}>{t('samples.settings.type')}</TableHead>
                      <TableHead className={settingsCardGroupHeadClass}>{t('samples.settings.group')}</TableHead>
                      <TableHead className={`${settingsRequiredHeadClass} ${settingsCheckboxHeadClass}`}><span className={settingsCompactHeadLabelClass}>{t('samples.settings.required-column')}</span></TableHead>
                      <TableHead className={settingsDeleteHeadClass}><span className={settingsCompactHeadLabelClass}>{t('samples.settings.action')}</span></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={event => dragFields(group.id, event)}>
                      <SortableContext items={visibleFields.map(field => field.id)} strategy={verticalListSortingStrategy}>
                        {visibleFields.map(field => <SortableSettingsRow key={field.id} id={field.id} dragLabel={t('samples.settings.drag-field', { name: field.label })} disabled={searching}>
                          <TableCell className={settingsFieldCellClass}>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium" title={field.label}>{field.label}</p>
                              {field.constructorRead && <p className="break-words text-xs text-muted-foreground">{field.sourceLabel}{constructorFillEnabled(field) ? ' · ' + t('samples.field-source.constructor-mode-fill') : ' · ' + t('samples.field-source.read-only')}</p>}
                            </div>
                          </TableCell>
                          <TableCell className={settingsTypeCellClass}><RegistryFieldTypeLabel field={field} /></TableCell>
                          <TableCell className={settingsSelectCellClass}>
                            <SampleSelect className={settingsSelectClass} aria-label={t('samples.settings.field-group', { name: field.label })} value={field.section} options={groups.map(item => ({ value: item.id, label: item.label }))} onChange={section => update(field.id, { section })} />
                          </TableCell>
                          <TableCell className={settingsCheckboxCellClass}>
                            <div className="flex justify-center">
                              <Checkbox aria-label={t('samples.settings.required-field', { name: field.label })} disabled={AUTO_FIELDS.includes(field.id) || Boolean(field.constructorRead)} checked={!field.constructorRead && !AUTO_FIELDS.includes(field.id) && (field.requiredOverride ?? Boolean(field.required))} onCheckedChange={checked => update(field.id, { requiredOverride: checked === true })} />
                            </div>
                          </TableCell>
                          <TableCell className={settingsDeleteCellClass}>
                            <RegistryFieldActionsMenu fieldName={field.label} onEdit={() => onEditSource(field)} onDelete={() => setPendingDelete(field)} />
                          </TableCell>
                        </SortableSettingsRow>)}
                      </SortableContext>
                    </DndContext>
                  </TableBody>
                </Table>
              </div> : <p className="px-3 text-sm text-muted-foreground">{t('samples.settings.group-empty')}</p>}
            </div>}
          </SortableSettingsGroup>
        })}
      </SortableContext>
    </DndContext>
    <div className="flex gap-2"><Input aria-label={t('samples.settings.new-group-card')} placeholder={t('samples.settings.new-group')} value={newGroup} onChange={event => setNewGroup(event.target.value)} onKeyDown={event => { if (event.key !== 'Enter' || event.nativeEvent.isComposing) return; event.preventDefault(); if (!newGroup.trim()) return; onChange(addRegistryGroup(config, newGroup)); setNewGroup('') }} /><Button type="button" variant="outline" disabled={!newGroup.trim()} onClick={() => { onChange(addRegistryGroup(config, newGroup)); setNewGroup('') }}>{t('samples.settings.add-group')}</Button></div>
    {customSections.map(section => {
      const subsections = section.subsections.map(subsection => ({ ...subsection, fields: subsection.fields.filter(matches) })).filter(subsection => !searching || subsection.fields.length)
      if (searching && !subsections.length) return null
      return <section key={section.id} className="space-y-3" aria-label={section.label}>
        <div className="space-y-1">
          <h3 className="text-sm font-semibold">{section.label}</h3>
          <p className="text-sm text-muted-foreground">{t('samples.settings.card-custom-lead')}</p>
        </div>
        {subsections.map(subsection => <div key={subsection.id} className="space-y-2" aria-label={t('samples.settings.subsection-fields', { name: subsection.label })}>
          <div className="flex flex-wrap items-center gap-2 rounded-md bg-muted/60 px-2 py-1.5">
            <h4 className="min-w-40 flex-1 text-sm font-medium">{subsection.label}</h4>
            <span className="text-sm text-muted-foreground">{subsection.fields.length}</span>
          </div>
          {subsection.fields.length ? <div className={settingsTableWrapClass}>
            <Table className={settingsCardTableClass} wrapperClassName={settingsTableContainerClass}>
              <TableHeader>
                <TableRow>
                  <TableHead className={settingsDragHeadClass}><span className="sr-only">{t('samples.settings.drag')}</span></TableHead>
                  <TableHead className={settingsCustomFieldHeadClass}>{t('samples.settings.field')}</TableHead>
                  <TableHead className={settingsCustomTypeHeadClass}>{t('samples.settings.type')}</TableHead>
                  <TableHead className={settingsCustomGroupHeadClass}>{t('samples.settings.subsection')}</TableHead>
                  <TableHead className={settingsDeleteHeadClass}><span className={settingsCompactHeadLabelClass}>{t('samples.settings.action')}</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={event => dragFields(subsection.id, event)}>
                  <SortableContext items={subsection.fields.map(field => field.id)} strategy={verticalListSortingStrategy}>
                    {subsection.fields.map(field => <SortableSettingsRow key={field.id} id={field.id} dragLabel={t('samples.settings.drag-field', { name: field.label })} disabled={searching}>
                      <TableCell className={settingsFieldCellClass}>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium" title={field.label}>{field.label}</p>
                          {field.constructorRead && <p className="break-words text-xs text-muted-foreground">{field.sourceLabel}{constructorFillEnabled(field) ? ' · ' + t('samples.field-source.constructor-mode-fill') : ' · ' + t('samples.field-source.read-only')}</p>}
                        </div>
                      </TableCell>
                      <TableCell className={settingsTypeCellClass}><RegistryFieldTypeLabel field={field} /></TableCell>
                      <TableCell className={settingsSelectCellClass}>
                        <SampleSelect className={settingsSelectClass} aria-label={t('samples.settings.field-subsection', { name: field.label })} value={field.section} options={section.subsections.map(item => ({ value: item.id, label: item.label }))} onChange={nextSection => update(field.id, { section: nextSection })} />
                      </TableCell>
                      <TableCell className={settingsDeleteCellClass}>
                        <RegistryFieldActionsMenu fieldName={field.label} onEdit={() => onEditSource(field)} onDelete={() => setPendingDelete(field)} />
                      </TableCell>
                    </SortableSettingsRow>)}
                  </SortableContext>
                </DndContext>
              </TableBody>
            </Table>
          </div> : <p className="px-3 text-sm text-muted-foreground">{t('samples.settings.subsection-empty')}</p>}
        </div>)}
        {!section.subsections.length ? <p className="text-sm text-muted-foreground">{t('samples.settings.section-empty')}</p> : null}
      </section>
    })}
    <AlertDialog open={pendingDelete != null} onOpenChange={open => { if (!open) setPendingDelete(null) }}>
      <AlertDialogContent className="z-[70]">
        <AlertDialogHeader>
          <AlertDialogTitle>{t('samples.settings.delete-field')}</AlertDialogTitle>
          <AlertDialogDescription>{t('samples.settings.delete-field-lead', { name: pendingDelete?.label ?? '' })}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('samples.settings.cancel')}</AlertDialogCancel>
          <Button type="button" variant="destructive" onClick={() => { if (!pendingDelete) return; onChange(removeRegistryField(config, pendingDelete.id)); setPendingDelete(null) }}>{t('samples.settings.delete')}</Button>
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
