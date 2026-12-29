import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  personnelError,
  useCreateDirectoryDefinitionMutation,
  useCreateDirectoryRecordMutation,
  useGetDirectoryQuery,
  useUpdateDirectoryDefinitionMutation,
  useUpdateDirectoryRecordMutation,
} from '../../../entities/personnel'
import { directoryId } from '../../../entities/personnel/model/template'
import type { DirectoryDefinition } from '../../../entities/personnel/model/types'
import type { DirectoryRecord } from '../../../entities/personnel/model/personnelApi'
import { useUnsavedSource } from '../../../shared/session/unsaved-work'
import { Button } from '../../../shared/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../../shared/ui/dialog'
import { Input } from '../../../shared/ui/input'
import { Label } from '../../../shared/ui/label'
import type { DirectoryCatalogSection } from '../../../entities/personnel/model/types'
import { initialCatalogSections } from '../model/directory-metadata'
import { sameSectionSet } from '../model/directory-sections'
import { DirectoryRecordSelect } from '../../../shared/ui/directory-record-select'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../shared/ui/select'
import { DirectorySectionsField, DirectoryTypeField } from './directory-meta-fields'
import { focusFormField } from './focus-form-field'
import { FieldLabel } from './membership-choices'
import { directoryHasSystemChoice, systemDirectoryChoice } from '../model/system-directory-fields'

type Draft = {
  name: string
  code: string
  parentId: string
  departmentId: string
  values: Record<string, string>
}

const emptyDraft: Draft = { name: '', code: '', parentId: '', departmentId: '', values: {} }

export function CreateDirectoryDialog({
  organizationId,
  open,
  onOpenChange,
  onCreated,
  fixedSection,
}: {
  organizationId: number
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated?: (directoryId: string) => void
  fixedSection?: DirectoryCatalogSection
}) {
  const { t } = useTranslation()
  const formRef = useRef<HTMLFormElement>(null)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [sections, setSections] = useState<DirectoryCatalogSection[]>([fixedSection ?? 'other'])
  const [error, setError] = useState('')
  const [createDefinition, createState] = useCreateDirectoryDefinitionMutation()
  const dirty = open && (title.trim() !== '' || description.trim() !== '' || !sameSectionSet(sections, [fixedSection ?? 'other']))
  useUnsavedSource('directory-create', dirty)

  const reset = () => {
    setTitle('')
    setDescription('')
    setSections([fixedSection ?? 'other'])
    setError('')
  }

  const save = async () => {
    setError('')
    const trimmed = title.trim()
    if (!trimmed) {
      setError(t('directories.errors.invalid_value'))
      focusFormField(formRef.current, 'title')
      return
    }
    if (sections.length === 0) {
      setError(t('directories.definition-sections-required'))
      focusFormField(formRef.current, 'sections')
      return
    }
    try {
      const created = await createDefinition({
        organizationId,
        title: trimmed,
        description: description.trim(),
        sections,
      }).unwrap()
      reset()
      onOpenChange(false)
      onCreated?.(created.id)
    } catch (caught) {
      setError(t(`directories.errors.${personnelError(caught).code}`, { defaultValue: t('directories.errors.generic') }))
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset()
        onOpenChange(next)
      }}
    >
      <DialogContent>
        <form
          ref={formRef}
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            void save()
          }}
        >
          <DialogHeader>
            <DialogTitle>{t('directories.create-title')}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1.5" data-field="title">
              <FieldLabel htmlFor="directory-create-title" required>{t('directories.definition-title')}</FieldLabel>
              <Input id="directory-create-title" value={title} onChange={(event) => setTitle(event.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <FieldLabel>{t('directories.definition-description')}</FieldLabel>
              <Input value={description} onChange={(event) => setDescription(event.target.value)} />
            </div>
            {fixedSection ? <p className="text-sm text-muted-foreground">{fixedSection === 'samples' ? t('samples.field-source.create-directory-scope') : t('directories.sections.' + fixedSection)}</p> : <DirectorySectionsField
              id="sections"
              required
              value={sections}
              onChange={setSections}
            />}
            {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{t('directories.cancel')}</Button>
            <Button type="submit" disabled={createState.isLoading}>{t('directories.create')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function draftFromRecord(record: DirectoryRecord | null): Draft {
  return record ? {
    name: record.name ?? '',
    code: record.code ?? '',
    parentId: record.parentId ?? '',
    departmentId: record.departmentId ?? '',
    values: { ...(record.values ?? {}) },
  } : emptyDraft
}

export function RecordDialog({
  open,
  organizationId,
  directory,
  records,
  record,
  description,
  onClose,
  onCreated,
}: {
  open: boolean
  organizationId: number
  directory: DirectoryDefinition
  records: DirectoryRecord[]
  record: DirectoryRecord | null
  description?: string
  onClose: () => void
  onCreated?: (record: DirectoryRecord) => void
}) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState<Draft>(() => draftFromRecord(record))
  const [error, setError] = useState('')
  const [createRecord, createState] = useCreateDirectoryRecordMutation()
  const [updateRecord, updateState] = useUpdateDirectoryRecordMutation()
  const pending = createState.isLoading || updateState.isLoading
  const dirty = JSON.stringify(draft) !== JSON.stringify(record ? {
    name: record.name ?? '',
    code: record.code ?? '',
    parentId: record.parentId ?? '',
    departmentId: record.departmentId ?? '',
    values: record.values ?? {},
  } : emptyDraft)
  useUnsavedSource(`directory-record:${record?.id ?? 'new'}`, open && dirty)
  useEffect(() => {
    if (!open) return
    setDraft(draftFromRecord(record))
    setError('')
  }, [open, record])
  const registry = directory.source.type === 'registry' ? directory.source.registry : null
  const extensionFields = directory.fields.filter((field) => field.key === 'custom' && !field.archived)
  const departmentList = useGetDirectoryQuery(
    { organizationId, directoryId: directoryId(organizationId, 'departments') },
    { skip: registry !== 'workplaces' },
  )
  const parents = useMemo(() => {
    const source = registry === 'workplaces' ? departmentList.data?.records ?? [] : records
    return source.filter((item) => item.id !== record?.id && !item.archived)
  }, [departmentList.data?.records, record?.id, records, registry])

  const save = async () => {
    if (pending) return
    setError('')
    const extensionValues = Object.fromEntries(extensionFields.map((field) => [field.id, draft.values[field.id] ?? '']))
    const body = registry === 'departments'
      ? { organizationId, name: draft.name, code: draft.code, parentId: draft.parentId || null, values: extensionValues }
      : registry === 'workplaces'
        ? { organizationId, name: draft.name, departmentId: draft.departmentId || null, values: extensionValues }
        : { organizationId, values: draft.values }
    try {
      if (record) {
        await updateRecord({
          directoryId: directory.id,
          recordId: record.id,
          body: { ...body, expectedRevision: record.revision },
        }).unwrap()
      } else {
        const created = await createRecord({ directoryId: directory.id, body }).unwrap()
        onCreated?.(created)
      }
      onClose()
    } catch (caught) {
      const parsed = personnelError(caught)
      const reasons = parsed.reasons.length > 0 ? ` (${parsed.reasons.join(', ')})` : ''
      setError(`${t(`directories.errors.${parsed.code}`, { defaultValue: t('directories.errors.generic') })}${reasons}`)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next && !pending) onClose() }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{record ? t('directories.edit-record') : t('directories.new-record')}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <div className="grid gap-3">
          {registry ? (
            <>
              <label className="grid gap-1 text-sm">
                {t('directories.name')}
                <Input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
              </label>
              {registry === 'departments' ? (
                <>
                  <label className="grid gap-1 text-sm">
                    {t('directories.code')}
                    <Input value={draft.code} onChange={(event) => setDraft({ ...draft, code: event.target.value })} />
                  </label>
                  <DirectoryRecordSelect
                    label={t('directories.parent')}
                    emptyLabel={t('directories.no-parent')}
                    value={draft.parentId}
                    items={parents.map((item) => ({ id: item.id, label: item.label }))}
                    onChange={(parentId) => setDraft({ ...draft, parentId })}
                  />
                </>
              ) : (
                <DirectoryRecordSelect
                  label={t('directories.department')}
                  emptyLabel={t('directories.no-department')}
                  value={draft.departmentId}
                  items={parents.map((item) => ({ id: item.id, label: item.label }))}
                  onChange={(departmentId) => setDraft({ ...draft, departmentId })}
                />
              )}
              {extensionFields.length > 0 ? (
                <div className="grid gap-3 border-t border-border pt-3">
                  <p className="text-sm font-medium">{t('directories.extra-attributes')}</p>
                  {extensionFields.map((field) => (
                    <label key={field.id} className="grid gap-1 text-sm">
                      {field.label}{field.required ? ' *' : ''}
                      <Input
                        value={draft.values[field.id] ?? ''}
                        onChange={(event) => setDraft({ ...draft, values: { ...draft.values, [field.id]: event.target.value } })}
                      />
                    </label>
                  ))}
                </div>
              ) : null}
            </>
          ) : directory.fields.filter((field) => !field.archived).map((field) => {
            const choice = systemDirectoryChoice(organizationId, field.id)
            const current = draft.values[field.id] ?? ''
            const options = choice
              ? [...choice.options, ...(current && !(choice.options as readonly string[]).includes(current) ? [current] : [])]
              : []
            return (
              <div key={field.id} className="grid gap-1.5" data-field={field.id}>
                <FieldLabel htmlFor={`directory-record-${field.id}`} required={field.required}>{field.label}</FieldLabel>
                {choice ? (
                  <>
                    <Select
                      value={current || undefined}
                      onValueChange={(value) => setDraft({ ...draft, values: { ...draft.values, [field.id]: value } })}
                    >
                      <SelectTrigger id={`directory-record-${field.id}`} aria-required={field.required || undefined}>
                        <SelectValue placeholder={t('directories.choice-placeholder')} />
                      </SelectTrigger>
                      <SelectContent>
                        {options.map((option) => (
                          <SelectItem key={option} value={option}>{option}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">{t(choice.hintKey)}</p>
                  </>
                ) : (
                  <>
                    <Input
                      id={`directory-record-${field.id}`}
                      value={current}
                      onChange={(event) => setDraft({ ...draft, values: { ...draft.values, [field.id]: event.target.value } })}
                    />
                    {directoryHasSystemChoice(organizationId, directory.fields.map((item) => item.id)) && field.key === 'title' ? (
                      <p className="text-xs text-muted-foreground">{t('directories.record-title-hint')}</p>
                    ) : null}
                  </>
                )}
              </div>
            )
          })}
          {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
        </div>
        <DialogFooter className="gap-2 sm:gap-0">
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>{t('directories.cancel')}</Button>
          <Button type="button" disabled={pending} onClick={() => void save()}>{t('directories.save')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function StructureDialog({
  open,
  organizationId,
  directory,
  onClose,
}: {
  open: boolean
  organizationId: number
  directory: DirectoryDefinition
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [title, setTitle] = useState(directory.title)
  const [description, setDescription] = useState(directory.description)
  const [sections, setSections] = useState<DirectoryCatalogSection[]>(() => initialCatalogSections(directory))
  const [archived, setArchived] = useState(directory.archived)
  const [fields, setFields] = useState(directory.fields.map((field) => ({
    id: field.id,
    label: field.label,
    required: field.required,
    archived: field.archived,
    type: field.type,
  })))
  const [error, setError] = useState('')
  const [saveDefinition, saveState] = useUpdateDirectoryDefinitionMutation()
  const dirty = title !== directory.title
    || description !== directory.description
    || archived !== directory.archived
    || !sameSectionSet(sections, initialCatalogSections(directory))
  useUnsavedSource(`directory-structure:${directory.id}`, dirty)
  const manual = directory.source.type === 'manual'

  const save = async () => {
    setError('')
    if (sections.length === 0) {
      setError(t('directories.definition-sections-required'))
      return
    }
    try {
      await saveDefinition({
        directoryId: directory.id,
        body: {
          organizationId,
          expectedRevision: directory.revision,
          title,
          description,
          archived,
          fields,
          sections,
        },
      }).unwrap()
      onClose()
    } catch (caught) {
      setError(t(`directories.errors.${personnelError(caught).code}`, { defaultValue: t('directories.errors.generic') }))
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose() }}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('directories.structure-title')}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <Label>{t('directories.definition-title')}</Label>
          <Input value={title} onChange={(event) => setTitle(event.target.value)} />
          <Label>{t('directories.definition-description')}</Label>
          <Input value={description} onChange={(event) => setDescription(event.target.value)} />
          <DirectorySectionsField
            id={`directory-structure-section-${directory.id}`}
            value={sections}
            onChange={setSections}
            required
          />
          <DirectoryTypeField mode="edit" definition={directory} />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={archived} onChange={(event) => setArchived(event.target.checked)} />
            {t('directories.archive-definition')}
          </label>
          {fields.map((field, index) => (
            <label key={field.id} className="grid gap-1 text-sm">
              {t('directories.field-label')}
              <Input
                value={field.label}
                onChange={(event) => setFields(fields.map((item, itemIndex) => itemIndex === index ? { ...item, label: event.target.value } : item))}
              />
            </label>
          ))}
          {manual ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => setFields([...fields, { id: `new:${fields.length}`, label: '', required: false, archived: false, type: 'text' }])}
            >
              {t('directories.add-field')}
            </Button>
          ) : null}
          {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
        </div>
        <DialogFooter className="gap-2 sm:gap-0">
          <Button type="button" variant="outline" onClick={onClose}>{t('directories.cancel')}</Button>
          <Button type="button" disabled={saveState.isLoading} onClick={() => void save()}>{t('directories.save')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
