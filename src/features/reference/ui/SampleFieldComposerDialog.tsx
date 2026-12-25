import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { personnelError, PersonnelFieldComposer, useGetDirectoriesQuery } from '../../../entities/personnel'
import type { PersonnelField } from '../../../entities/personnel/model/types'
import { sampleFieldType } from '../../../entities/sample/model/catalog-fields'
import { sampleSchemaGroupsFromConfig } from '../../../entities/sample/model/section-schema'
import { useApplySampleRegistryStructureMutation, useGetSampleRegistryConfigQuery } from '../../../entities/sample/model/sampleApi'
import { Button } from '../../../shared/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../../shared/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../shared/ui/select'

export function SampleFieldComposerDialog({ organizationId, groupId, onClose }: { organizationId: number; groupId: string | null; onClose: () => void }) {
  const { t } = useTranslation()
  const result = useGetSampleRegistryConfigQuery(organizationId)
  const directories = useGetDirectoriesQuery({ organizationId })
  const [apply, saving] = useApplySampleRegistryStructureMutation()
  const [newField, setNewField] = useState<PersonnelField | null>(null)
  const [selectedGroup, setSelectedGroup] = useState(groupId ?? '')
  const [error, setError] = useState('')
  const config = result.currentData
  const groups = config ? sampleSchemaGroupsFromConfig(config) : []
  const destination = selectedGroup || groups[0]?.id
  const add = async (field: PersonnelField) => {
    if (!config || !destination) return
    setNewField(field); setError('')
    try {
      const fresh = await directories.refetch().unwrap()
      const source = fresh.directories.find((directory) => field.type === 'directory' ? directory.key === field.directoryKey : directory.fields.some((item) => field.origin?.type === 'attribute' && item.id === field.origin.attributeId))
      if ((field.type === 'directory' || field.origin?.type === 'attribute') && !source) throw new Error(t('directories.samples.save-error'))
      await apply({ organizationId, expectedRevision: config.revision ?? 0, operation: { type: 'add-field', field: { id: field.id.replace('new:field:', 'custom-'), label: field.label, type: field.type === 'directory' ? 'select' : sampleFieldType(field.type), section: destination,
        source: field.type === 'directory' ? 'directory' : field.origin?.type === 'attribute' ? 'attribute' : 'card', visible: field.visible, required: field.required, filterable: true, sortable: true,
        ...(field.type === 'directory' && source ? { directoryId: source.id } : {}),
        ...(field.origin?.type === 'attribute' && source ? { attributeId: field.origin.attributeId, attributeDirectoryId: source.id } : {}),
      } } }).unwrap()
      onClose()
    } catch (caught) { setError(personnelError(caught).code === 'mock_writer_held' ? t('personnel.catalog-other-tab') : t('directories.samples.save-error')) }
  }
  return <Dialog open onOpenChange={(open) => { if (!open && !saving.isLoading) onClose() }}><DialogContent className="max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>{t('personnel.add-field')}</DialogTitle></DialogHeader>
    {!groupId ? <Select value={destination} onValueChange={setSelectedGroup}><SelectTrigger aria-label={t('personnel.group-name')}><SelectValue /></SelectTrigger><SelectContent>{groups.map((group) => <SelectItem key={group.id} value={group.id}>{group.label}</SelectItem>)}</SelectContent></Select> : null}
    {!newField ? <PersonnelFieldComposer sourceSection="samples" organizationId={organizationId} directories={directories.currentData?.directories ?? []} onCancel={onClose} onCreate={(field) => void add(field)} /> : <Button type="button" disabled={saving.isLoading} onClick={() => void add(newField)}>{t('directories.save')}</Button>}
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
  </DialogContent></Dialog>
}
