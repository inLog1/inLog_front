import { useState } from 'react'
import { closestCenter, DndContext, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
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
import { customSampleSections, type SampleRegistryConfig, type SampleRegistryField } from '../model/registry-config'
import { addCustomRegistrySubsection, removeCustomRegistrySection, removeCustomRegistrySubsection, renameCustomRegistrySection, renameCustomRegistrySubsection } from '../model/registry-custom-sections'
import { removeRegistryField, reorderGroupFields } from '../model/registry-settings-order'
import { sampleCustomSchemaSections } from '../model/sample-schema'
import { SampleFieldEditorDialog } from './SampleFieldEditorDialog'
import { SampleSelect } from './SampleSelect'
import { RegistrySettingsDeleteButton, SortableSettingsRow } from './RegistrySettingsTable'
import { RegistryFieldActionsMenu } from './RegistryFieldActionsMenu'
import { RegistryFieldTypeLabel } from './RegistryFieldTypeLabel'
import { settingsCardTableClass, settingsCompactHeadLabelClass, settingsCustomFieldHeadClass, settingsCustomGroupHeadClass, settingsCustomTypeHeadClass, settingsDeleteCellClass, settingsDeleteHeadClass, settingsDragHeadClass, settingsFieldCellClass, settingsSelectCellClass, settingsSelectClass, settingsTableContainerClass, settingsTableWrapClass, settingsTypeCellClass, useRegistrySettingsSensors } from './use-registry-settings-sensors'

export function CustomRegistrySectionSettings({
  organizationId,
  config,
  sectionId,
  onChange,
  onDraftOpenChange,
  onRemoved,
}: {
  organizationId: number
  config: SampleRegistryConfig
  sectionId: string
  onChange: (config: SampleRegistryConfig) => void
  onDraftOpenChange: (open: boolean) => void
  onRemoved: () => void
}) {
  const { t } = useTranslation()
  const section = sampleCustomSchemaSections(config, true).find(item => item.id === sectionId)
  const stored = customSampleSections(config).find(item => item.id === sectionId)
  const [newSubsection, setNewSubsection] = useState('')
  const [addingFor, setAddingFor] = useState<string | null>(null)
  const [editing, setEditing] = useState<SampleRegistryField | null>(null)
  const [pendingField, setPendingField] = useState<SampleRegistryField | null>(null)
  const [pendingSubsection, setPendingSubsection] = useState<string | null>(null)
  const [pendingSection, setPendingSection] = useState(false)
  const sensors = useRegistrySettingsSensors()
  if (!section || !stored) return <p className="text-sm text-muted-foreground">{t('samples.settings.section-missing')}</p>

  const subsectionOptions = section.subsections.map(item => ({ value: item.id, label: item.label }))
  const update = (id: string, patch: Partial<SampleRegistryField>) => onChange({ ...config, fields: config.fields.map(field => field.id === id ? { ...field, ...patch } : field) })
  function dragFields(subsectionId: string, { active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return
    onChange({ ...config, fields: reorderGroupFields(config.fields, subsectionId, String(active.id), String(over.id)) })
  }
  function openAdd(subsectionId: string) {
    setAddingFor(subsectionId)
    onDraftOpenChange(true)
  }
  function closeAdd() {
    setAddingFor(null)
    onDraftOpenChange(false)
  }

  return <div className="space-y-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 flex-1 space-y-1">
        <h3 className="text-sm font-semibold">{t('samples.settings.custom-section')}</h3>
        <Input
          aria-label={t('samples.settings.section-name')}
          className="h-9 max-w-md"
          value={stored.label}
          onChange={event => onChange(renameCustomRegistrySection(config, section.id, event.target.value))}
          onBlur={() => { if (!stored.label.trim()) onChange(renameCustomRegistrySection(config, section.id, section.label)) }}
        />
        <p className="text-sm text-muted-foreground">{t('samples.settings.custom-section-lead')}</p>
      </div>
      <Button type="button" size="sm" variant="outline" onClick={() => setPendingSection(true)}>{t('samples.settings.delete-section')}</Button>
    </div>
    {section.subsections.map(subsection => (
      <section key={subsection.id} className="space-y-2" aria-label={t('samples.settings.subsection-fields', { name: subsection.label })}>
        <div className="flex flex-wrap items-center gap-2 rounded-md bg-muted/60 px-2 py-1.5">
          <Input
            className="h-9 min-w-40 flex-1"
            aria-label={t('samples.settings.subsection-name', { name: subsection.label })}
            value={subsection.label}
            onChange={event => onChange(renameCustomRegistrySubsection(config, subsection.id, event.target.value))}
            onBlur={() => { if (!subsection.label.trim()) onChange(renameCustomRegistrySubsection(config, subsection.id, t('samples.settings.new-subsection'))) }}
          />
          <span className="text-sm text-muted-foreground">{subsection.fields.length}</span>
          <Button type="button" size="sm" variant="outline" aria-expanded={addingFor === subsection.id} onClick={() => addingFor === subsection.id ? closeAdd() : openAdd(subsection.id)}>
            <Plus className="mr-1.5 h-4 w-4" />{t('samples.settings.add-field')}
          </Button>
          <RegistrySettingsDeleteButton label={t('samples.settings.subsection-delete-label', { name: subsection.label })} onClick={() => setPendingSubsection(subsection.id)} />
        </div>
        <SampleFieldEditorDialog open={addingFor === subsection.id} organizationId={organizationId} config={config} fixedSection={subsection.id} hideRequired onOpenChange={open => { if (!open) closeAdd() }} onSave={field => { onChange({ ...config, fields: [...config.fields, field], columnOrder: [...(config.columnOrder ?? config.fields.map(item => item.id)), field.id] }); closeAdd() }} />
        <SampleFieldEditorDialog open={Boolean(editing && editing.section === subsection.id)} organizationId={organizationId} config={config} existing={editing ?? undefined} fixedSection={subsection.id} hideRequired onOpenChange={open => { if (!open) { setEditing(null); onDraftOpenChange(false) } }} onSave={field => { onChange({ ...config, fields: config.fields.map(item => item.id === field.id ? field : item) }); setEditing(null); onDraftOpenChange(false) }} />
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
                  {subsection.fields.map(field => <SortableSettingsRow key={field.id} id={field.id} dragLabel={t('samples.settings.drag-field', { name: field.label })}>
                    <TableCell className={settingsFieldCellClass}>
                      <p className="truncate text-sm font-medium" title={field.label}>{field.label}</p>
                    </TableCell>
                    <TableCell className={settingsTypeCellClass}><RegistryFieldTypeLabel field={field} /></TableCell>
                    <TableCell className={settingsSelectCellClass}>
                      <SampleSelect className={settingsSelectClass} aria-label={t('samples.settings.field-subsection', { name: field.label })} value={field.section} options={subsectionOptions} onChange={nextSection => update(field.id, { section: nextSection })} />
                    </TableCell>
                    <TableCell className={settingsDeleteCellClass}>
                      <RegistryFieldActionsMenu fieldName={field.label} onEdit={() => { setEditing(field); onDraftOpenChange(true) }} onDelete={() => setPendingField(field)} />
                    </TableCell>
                  </SortableSettingsRow>)}
                </SortableContext>
              </DndContext>
            </TableBody>
          </Table>
        </div> : <p className="px-3 text-sm text-muted-foreground">{t('samples.settings.subsection-empty')}</p>}
      </section>
    ))}
    {!section.subsections.length ? <p className="text-sm text-muted-foreground">{t('samples.settings.section-empty')}</p> : null}
    <div className="flex gap-2">
      <Input aria-label={t('samples.settings.new-subsection-name')} placeholder={t('samples.settings.new-subsection-name')} value={newSubsection} onChange={event => setNewSubsection(event.target.value)} />
      <Button type="button" variant="outline" disabled={!newSubsection.trim()} onClick={() => { onChange(addCustomRegistrySubsection(config, section.id, newSubsection)); setNewSubsection('') }}>{t('samples.settings.add-subsection')}</Button>
    </div>
    <AlertDialog open={pendingField != null} onOpenChange={open => { if (!open) setPendingField(null) }}>
      <AlertDialogContent className="z-[70]">
        <AlertDialogHeader>
          <AlertDialogTitle>{t('samples.settings.delete-field')}</AlertDialogTitle>
          <AlertDialogDescription>{t('samples.settings.delete-field-lead', { name: pendingField?.label ?? '' })}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('samples.settings.cancel')}</AlertDialogCancel>
          <Button type="button" variant="destructive" onClick={() => { if (!pendingField) return; onChange(removeRegistryField(config, pendingField.id)); setPendingField(null) }}>{t('samples.settings.delete')}</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    <AlertDialog open={pendingSubsection != null} onOpenChange={open => { if (!open) setPendingSubsection(null) }}>
      <AlertDialogContent className="z-[70]">
        <AlertDialogHeader>
          <AlertDialogTitle>{t('samples.settings.delete-subsection')}</AlertDialogTitle>
          <AlertDialogDescription>{t('samples.settings.delete-subsection-lead')}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('samples.settings.cancel')}</AlertDialogCancel>
          <Button type="button" variant="destructive" onClick={() => { if (!pendingSubsection) return; onChange(removeCustomRegistrySubsection(config, pendingSubsection)); setPendingSubsection(null); closeAdd() }}>{t('samples.settings.delete')}</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    <AlertDialog open={pendingSection} onOpenChange={setPendingSection}>
      <AlertDialogContent className="z-[70]">
        <AlertDialogHeader>
          <AlertDialogTitle>{t('samples.settings.delete-section')}</AlertDialogTitle>
          <AlertDialogDescription>{t('samples.settings.delete-section-lead', { name: stored.label })}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('samples.settings.cancel')}</AlertDialogCancel>
          <Button type="button" variant="destructive" onClick={() => { onChange(removeCustomRegistrySection(config, section.id)); setPendingSection(false); closeAdd(); onRemoved() }}>{t('samples.settings.delete')}</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>
}
