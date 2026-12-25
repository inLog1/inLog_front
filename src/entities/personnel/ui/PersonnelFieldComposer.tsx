import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical } from 'lucide-react'
import { useCreateDirectoryDefinitionMutation, useCreateDirectoryRecordMutation, useGetPersonnelConfigQuery, useUpdateDirectoryDefinitionMutation } from '../model/personnelApi'
import { attributeSourceGroups, type SourceAttributeGroup } from '../model/source-catalog'
import { inheritAccess } from '../model/access'
import { AttributeFieldConstraints } from './AttributeFieldConstraints'
import type { DirectoryAttributeConstraints } from '../model/types'
import { directoryBelongsToSection } from '../model/directory-sections'
import { DIRECTORY_CATALOG_SECTIONS, PERSONNEL_FIELD_TYPES, type DirectoryCatalogSection, type DirectoryDefinition, type PersonnelField, type PersonnelFieldOrigin, type PersonnelFieldType } from '../model/types'
import { Button } from '../../../shared/ui/button'
import { Input } from '../../../shared/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../shared/ui/select'

function RequiredMark() {
  const { t } = useTranslation()
  return <><span className="ml-1 text-destructive" aria-hidden="true">*</span><span className="sr-only"> {t('validation.required')}</span></>
}

export function PersonnelFieldComposer({
  organizationId,
  sourceSection = 'personnel',
  directories,
  additionalGroups = [],
  onCancel,
  onCreate,
}: {
  organizationId: number
  sourceSection?: DirectoryCatalogSection
  directories: DirectoryDefinition[]
  additionalGroups?: SourceAttributeGroup[]
  onCancel: () => void
  onCreate: (field: PersonnelField) => void
}) {
  const { t } = useTranslation()
  const [label, setLabel] = useState(t('personnel.custom-field'))
  const [type, setType] = useState<PersonnelFieldType>('text')
  const [directoryKey, setDirectoryKey] = useState('')
  const [attributeId, setAttributeId] = useState('')
  const [mode, setMode] = useState<'existing' | 'new'>('existing')
  const [groupId, setGroupId] = useState('')
  const [addingGroup, setAddingGroup] = useState(false)
  const [groupName, setGroupName] = useState('')
  const [newGroup, setNewGroup] = useState<DirectoryDefinition | null>(null)
  const [section, setSection] = useState<DirectoryCatalogSection>(sourceSection)
  const [existingGroupId, setExistingGroupId] = useState('')
  const [sourceQuery, setSourceQuery] = useState('')
  const personnel = useGetPersonnelConfigQuery({ organizationId }, { refetchOnMountOrArgChange: true, skip: sourceSection !== 'personnel' })
  const [values, setValues] = useState<Array<{ id: string; text: string }>>(() => [{ id: crypto.randomUUID(), text: '' }])
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [constraints, setConstraints] = useState<DirectoryAttributeConstraints>({})
  const [createdDirectory, setCreatedDirectory] = useState<DirectoryDefinition | null>(null)
  const [createDirectory] = useCreateDirectoryDefinitionMutation()
  const [createRecord] = useCreateDirectoryRecordMutation()
  const [updateDirectory] = useUpdateDirectoryDefinitionMutation()
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }))
  const groupDefinitions = newGroup && !directories.some((item) => item.id === newGroup.id) ? [...directories, newGroup] : directories
  const manual = groupDefinitions.filter((item) => !item.archived).sort((a, b) => Number(directoryBelongsToSection(b, sourceSection)) - Number(directoryBelongsToSection(a, sourceSection)))
  const catalogGroups = attributeSourceGroups(manual, personnel.currentData?.config, additionalGroups).filter((group) => group.sections.includes(section))
  const needle = sourceQuery.trim().toLocaleLowerCase()
  const existingGroup = catalogGroups.find((item) => item.id === existingGroupId) ?? catalogGroups[0]
  const attributes = (needle ? catalogGroups : existingGroup ? [existingGroup] : []).flatMap((group) => group.attributes.filter((field) => field.type === type && (!needle || field.label.toLocaleLowerCase().includes(needle))).map((field) => ({ ...field, groupId: group.id, groupLabel: group.label, value: JSON.stringify([group.id, field.id]) })))
  const availableDirectories = manual.filter((directory) => directoryBelongsToSection(directory, section) && (!needle || directory.title.toLocaleLowerCase().includes(needle)))
  const selectedAttribute = attributes.find((attribute) => attribute.value === attributeId)
  const selectedDirectory = availableDirectories.find((directory) => directory.key === directoryKey)
  const make = (origin: PersonnelFieldOrigin, next: Partial<PersonnelField> = {}): PersonnelField => ({
    id: `new:field:${crypto.randomUUID()}`,
    key: 'custom',
    label,
    tabId: '',
    blockId: null,
    group: 'custom',
    type,
    directoryKey: null,
    required: false,
    visible: true,
    system: false,
    archived: false,
    order: 0,
    sourceOwned: false,
    access: inheritAccess(),
    origin,
    ...next,
  })
  const selectedGroup = catalogGroups.find((item) => item.id === groupId) ?? catalogGroups[0]
  const reorderValues = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    setValues((current) => {
      const from = current.findIndex((item) => item.id === active.id)
      const to = current.findIndex((item) => item.id === over.id)
      return from < 0 || to < 0 ? current : arrayMove(current, from, to)
    })
  }
  const createGroup = async () => {
    if (!groupName.trim() || pending) return
    setPending(true)
    setError('')
    try {
      const group = await createDirectory({ organizationId, title: groupName.trim(), sections: ['other'], attributeSections: [section], fields: [] }).unwrap()
      setNewGroup(group)
      setGroupId(group.id)
      setAddingGroup(false)
      setGroupName('')
    } catch {
      setError(t('personnel.constructor.group-create-error'))
    } finally {
      setPending(false)
    }
  }
  const createSource = async () => {
    if (!label.trim() || pending) return
    if ((type === 'number' && ((constraints.min != null && constraints.max != null && constraints.min > constraints.max) || (constraints.step != null && constraints.step <= 0))) || (type === 'date' && constraints.minDate && constraints.maxDate && constraints.minDate > constraints.maxDate)) { setError(t('directories.errors.invalid_value')); return }
    setPending(true)
    setError('')
    try {
      if (type === 'directory') {
        const directory = createdDirectory ?? await createDirectory({ organizationId, title: label.trim(), sections: [section] }).unwrap()
        setCreatedDirectory(directory)
        const titleField = directory.fields.find((item) => item.key === 'title')
        if (!titleField) throw new Error('missing title field')
        const lines = values.map((item) => ({ ...item, text: item.text.trim() })).filter((item) => item.text)
        for (let index = 0; index < lines.length; index++) {
          try {
            await createRecord({ directoryId: directory.id, body: { organizationId, values: { [titleField.id]: lines[index].text } } }).unwrap()
            setValues(lines.slice(index + 1))
          } catch (caught) {
            setValues(lines.slice(index))
            throw caught
          }
        }
        onCreate(make({ type: 'directory' }, { label: directory.title, type: 'directory', directoryKey: directory.key }))
      } else {
        if (!selectedGroup) throw new Error('missing group')
        const owner = manual.find((item) => item.id === selectedGroup.id || item.attributeGroupId === selectedGroup.id)
        const previousIds = new Set(owner?.fields.map((item) => item.id) ?? [])
        const write = { id: `new:${crypto.randomUUID()}`, label: label.trim(), type, required: false, archived: false, constraints }
        const updated = owner ? await updateDirectory({ directoryId: owner.id, body: {
          organizationId, expectedRevision: owner.revision, title: owner.title, description: owner.description, archived: owner.archived,
          fields: [...owner.fields.map((item) => ({ id: item.id, label: item.label, required: item.required, archived: item.archived, type: item.type, constraints: item.constraints, bundleId: item.bundleId })), write],
        } }).unwrap() : await createDirectory({ organizationId, title: selectedGroup.label, sections: ['other'], attributeSections: [section], attributeGroupId: selectedGroup.id, fields: [write] }).unwrap()
        const field = updated.fields.find((item) => !previousIds.has(item.id))
        if (!field) throw new Error('missing attribute')
        onCreate(make({ type: 'attribute', attributeId: field.id }, { label: field.label, type: field.type, constraints: field.constraints }))
      }
    } catch {
      setError(t('personnel.constructor.source-create-error'))
    } finally {
      setPending(false)
    }
  }
  return (
    <div className="grid gap-3 p-4">
      <h2 className="text-sm font-semibold">{t('personnel.constructor.add-field')}</h2>
      <div className="flex gap-2">
        <Button type="button" variant={mode === 'existing' ? 'default' : 'outline'} onClick={() => setMode('existing')}>{t('personnel.constructor.source-existing')}</Button>
        <Button type="button" variant={mode === 'new' ? 'default' : 'outline'} onClick={() => setMode('new')}>{t('personnel.constructor.source-new')}</Button>
      </div>
      {mode === 'new' ? (
      <label className="grid gap-1 text-sm">
        <span>{t('personnel.field-label')}<RequiredMark /></span>
        <Input aria-label={t('personnel.field-label')} value={label} disabled={createdDirectory != null} maxLength={120} onChange={(event) => setLabel(event.target.value)} />
      </label>
      ) : null}
      <label className="grid gap-1 text-sm">
        {type !== 'directory' ? t('personnel.constructor.choose-data-type') : t('personnel.field-type')}
        <Select value={type} disabled={createdDirectory != null || pending} onValueChange={(value) => { setType(value as PersonnelFieldType); setConstraints({}); setAttributeId(''); setDirectoryKey(''); setSourceQuery(''); setAddingGroup(false); setError('') }}><SelectTrigger aria-label={type !== 'directory' ? t('personnel.constructor.choose-data-type') : t('personnel.field-type')}><SelectValue /></SelectTrigger><SelectContent>{PERSONNEL_FIELD_TYPES.map((item) => <SelectItem key={item} value={item}>{t(`personnel.types.${item}`)}</SelectItem>)}</SelectContent></Select>
      </label>
      {mode === 'new' ? <>
        {type !== 'directory' ? <AttributeFieldConstraints key={type} type={type} constraints={constraints} disabled={pending} onChange={setConstraints} /> : null}
        <label className="grid gap-1 text-sm">{t('personnel.constructor.source-section')}<Select value={section} disabled={pending || createdDirectory != null} onValueChange={(value) => { setSection(value as DirectoryCatalogSection); setGroupId('') }}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{DIRECTORY_CATALOG_SECTIONS.map((item) => <SelectItem key={item} value={item}>{t(`directories.sections.${item}`)}</SelectItem>)}</SelectContent></Select></label>
        {type === 'directory' ? <div className="grid gap-2">
          <p className="text-sm font-medium">{t('personnel.constructor.source-values')}</p>
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={reorderValues}>
            <SortableContext items={values.map((item) => item.id)} strategy={verticalListSortingStrategy}>
              {values.map((value, index) => <SortableListValue key={value.id} value={value} index={index} pending={pending}
                onChange={(text) => setValues((current) => current.map((item) => item.id === value.id ? { ...item, text } : item))}
                onRemove={() => setValues((current) => current.filter((item) => item.id !== value.id))} />)}
            </SortableContext>
          </DndContext>
          <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => setValues((current) => [...current, { id: crypto.randomUUID(), text: '' }])}>{t('personnel.constructor.source-value-add')}</Button>
        </div> : <>
          <label className="grid gap-1 text-sm">{t('personnel.constructor.attribute-group')}
            <Select value={selectedGroup?.id ?? ''} onValueChange={setGroupId}><SelectTrigger><SelectValue placeholder={t('personnel.choose')} /></SelectTrigger><SelectContent>
              {catalogGroups.map((item) => <SelectItem key={item.id} value={item.id}>{item.label}</SelectItem>)}
            </SelectContent></Select>
          </label>
          {addingGroup ? <div className="grid gap-2">
            <label className="grid gap-1 text-sm">{t('personnel.constructor.group-name')}
              <Input value={groupName} onChange={(event) => setGroupName(event.target.value)} maxLength={200} disabled={pending} />
            </label>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" disabled={pending || !groupName.trim()} onClick={() => void createGroup()}>{t('personnel.constructor.group-create')}</Button>
              <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => { setAddingGroup(false); setError('') }}>{t('personnel.constructor.cancel')}</Button>
            </div>
          </div> : <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => setAddingGroup(true)}>{t('personnel.constructor.group-add')}</Button>}
        </>}
        {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
        <Button type="button" disabled={pending || addingGroup || !label.trim() || (type !== 'directory' && !selectedGroup)} onClick={() => void createSource()}>{t('personnel.constructor.source-create')}</Button>
      </> : <>
      <label className="grid gap-1 text-sm">{t('personnel.constructor.source-section')}
        <Select value={section} onValueChange={(value) => { setSection(value as DirectoryCatalogSection); setDirectoryKey(''); setAttributeId(''); setExistingGroupId(''); setSourceQuery('') }}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>
          {DIRECTORY_CATALOG_SECTIONS.map((item) => <SelectItem key={item} value={item}>{t(`directories.sections.${item}`)}</SelectItem>)}
        </SelectContent></Select>
      </label>
      {type === 'directory' ? <>
      <Input value={sourceQuery} aria-label={t('personnel.constructor.search-directory')} placeholder={t('personnel.constructor.search-directory')} onChange={(event) => { setSourceQuery(event.target.value); setDirectoryKey('') }} />
      <label className="grid gap-1 text-sm">
        {t('personnel.directory')}
        <Select value={selectedDirectory?.key ?? ''} onValueChange={setDirectoryKey}><SelectTrigger aria-label={t('personnel.directory')}><SelectValue placeholder={t('personnel.choose')} /></SelectTrigger><SelectContent>{availableDirectories.map((directory) => <SelectItem key={directory.id} value={directory.key}>{directory.title}</SelectItem>)}</SelectContent></Select>
      </label>
      {!availableDirectories.length ? <p className="text-sm text-muted-foreground">{t('personnel.constructor.source-no-results')}</p> : null}
      <Button
        type="button"
        variant="outline"
        disabled={!selectedDirectory}
        onClick={() => { if (selectedDirectory) onCreate(make({ type: 'directory' }, { type: 'directory', directoryKey: selectedDirectory.key, label: selectedDirectory.title })) }}
      >
        {t('personnel.add-field')}
      </Button>
      </> : <>
      <label className="grid gap-1 text-sm">{t('personnel.constructor.attribute-group')}
        <Select value={existingGroup?.id ?? ''} onValueChange={(value) => { setExistingGroupId(value); setAttributeId(''); setSourceQuery('') }}><SelectTrigger><SelectValue placeholder={t('personnel.choose')} /></SelectTrigger><SelectContent>
          {catalogGroups.map((item) => <SelectItem key={item.id} value={item.id}>{item.label}</SelectItem>)}
        </SelectContent></Select>
      </label>
      <Input value={sourceQuery} aria-label={t('personnel.constructor.search-attribute')} placeholder={t('personnel.constructor.search-attribute')} onChange={(event) => { setSourceQuery(event.target.value); setAttributeId('') }} />
      <label className="grid gap-1 text-sm">
        {t('personnel.constructor.attribute')}
        <Select value={selectedAttribute?.value ?? ''} onValueChange={(value) => { setAttributeId(value); const attribute = attributes.find((item) => item.value === value); if (attribute) setExistingGroupId(attribute.groupId) }}><SelectTrigger aria-label={t('personnel.constructor.attribute')}><SelectValue placeholder={t('personnel.choose')} /></SelectTrigger><SelectContent>{attributes.map((attribute) => <SelectItem key={attribute.value} value={attribute.value}>{attribute.label}{needle ? ` · ${attribute.groupLabel}` : ''}</SelectItem>)}</SelectContent></Select>
      </label>
      {!attributes.length ? <p className="text-sm text-muted-foreground">{t('personnel.constructor.source-no-results')}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={!selectedAttribute} onClick={() => {
          const attribute = selectedAttribute
          if (!attribute) return
          onCreate(make({ type: 'attribute', attributeId: attribute.sourceId }, { label: attribute.label, type: attribute.type, required: attribute.required, constraints: attribute.constraints }))
        }}
        >
          {t('personnel.constructor.origin-attribute')}
        </Button>
      </div>
      </>}
      </>}
      <Button type="button" variant="ghost" onClick={onCancel}>{t('personnel.constructor.cancel')}</Button>
    </div>
  )
}

function SortableListValue({ value, index, pending, onChange, onRemove }: {
  value: { id: string; text: string }
  index: number
  pending: boolean
  onChange: (text: string) => void
  onRemove: () => void
}) {
  const { t } = useTranslation()
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: value.id, disabled: pending })
  const name = t('personnel.constructor.source-value-number', { number: index + 1 })
  return <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className="flex items-center gap-2">
    <Button type="button" variant="ghost" size="icon" disabled={pending} className="shrink-0 cursor-grab touch-none" aria-label={t('personnel.constructor.source-value-drag', { number: index + 1 })} {...attributes} {...listeners}>
      <GripVertical className="h-4 w-4" />
    </Button>
    <Input value={value.text} disabled={pending} aria-label={name} placeholder={name} onChange={(event) => onChange(event.target.value)} />
    <Button type="button" variant="outline" size="sm" disabled={pending} aria-label={t('personnel.constructor.source-value-remove', { number: index + 1 })} onClick={onRemove}>{t('personnel.constructor.source-value-delete')}</Button>
  </div>
}
