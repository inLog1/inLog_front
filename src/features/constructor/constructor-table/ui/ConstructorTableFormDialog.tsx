import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useGetAdminPanelNodesQuery } from '../../../../entities/admin/model/adminSlice'
import type { AdminPanelGroup } from '../../../../entities/admin/model/types'
import {
  useCreateDirectoryDefinitionMutation,
  useCreateDirectoryRecordMutation,
  useGetDirectoriesQuery,
} from '../../../../entities/personnel'
import { directoryBelongsToSection } from '../../../../entities/personnel/model/directory-sections'
import type { CatalogAttributeType } from '../../../../entities/personnel/model/types'
import { runCreateAgain } from '../model/create-again'
import { Button } from '../../../../shared/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../../../shared/ui/dialog'
import { Input } from '../../../../shared/ui/input'
import { Label } from '../../../../shared/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../../shared/ui/select'
import { TagsInput } from '../../../../shared/ui/tags-input'
import { Textarea } from '../../../../shared/ui/textarea'
import type { ColumnConfig } from '../model/types'

export interface ColumnFormData {
  titleEn: string
  titleRu: string
  inputType: AdminPanelGroup['type']
  dropdownOptions?: string[]
  directoryId?: string | null
}

interface ConstructorTableFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSubmit: (data: ColumnFormData) => Promise<void> | void
  initialData?: ColumnConfig | null
  isEditing?: boolean
  organizationId?: number | null
}

type CatalogChoice = {
  id: string
  label: string
  type: AdminPanelGroup['type']
  directoryId: string | null
  origin: string
}

const FIELD_TYPES: AdminPanelGroup['type'][] = ['string', 'integer', 'decimal', 'date', 'file', 'dropdown']

function mapCatalogType(type: CatalogAttributeType, integer: boolean | undefined): AdminPanelGroup['type'] | null {
  if (type === 'text' || type === 'textarea' || type === 'phone' || type === 'email') return 'string'
  if (type === 'number') return integer ? 'integer' : 'decimal'
  if (type === 'date') return 'date'
  if (type === 'file' || type === 'photo') return 'file'
  return null
}

function RequiredMark() {
  const { t } = useTranslation()
  return (
    <>
      <span className="text-destructive" aria-hidden="true"> *</span>
      <span className="sr-only"> {t('db-constructor.required')}</span>
    </>
  )
}

function uniqueLines(raw: string): string[] {
  const seen = new Set<string>()
  const values: string[] = []
  for (const line of raw.split(/\r?\n/)) {
    const value = line.trim()
    if (!value || seen.has(value)) continue
    seen.add(value)
    values.push(value)
  }
  return values
}

const ConstructorTableFormDialog = ({
  open,
  onOpenChange,
  onSubmit,
  initialData,
  isEditing = false,
  organizationId = null,
}: ConstructorTableFormDialogProps) => {
  const { t } = useTranslation()
  const [titleRu, setTitleRu] = useState('')
  const [titleEn, setTitleEn] = useState('')
  const [inputType, setInputType] = useState<AdminPanelGroup['type']>('string')
  const [dropdownOptions, setDropdownOptions] = useState<string[]>([])
  const [directoryId, setDirectoryId] = useState<string>('')
  const [origin, setOrigin] = useState<'new' | 'catalog'>('new')
  const [catalogId, setCatalogId] = useState('')
  const [step, setStep] = useState<'field' | 'directory'>('field')
  const [directoryTitle, setDirectoryTitle] = useState('')
  const [directoryValues, setDirectoryValues] = useState('')
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const titleRef = useRef<HTMLInputElement>(null)
  const submitLock = useRef(false)
  const directories = useGetDirectoriesQuery(
    { organizationId: organizationId ?? 0 },
    { skip: organizationId == null || !open },
  )
  const nodes = useGetAdminPanelNodesQuery(
    { organizationId: organizationId ?? 0 },
    { skip: organizationId == null || !open },
  )
  const [createDirectory] = useCreateDirectoryDefinitionMutation()
  const [createRecord] = useCreateDirectoryRecordMutation()

  const constructorDirectories = useMemo(() => {
    return (directories.data?.directories ?? []).filter((item) =>
      directoryBelongsToSection(item, 'constructor') && !item.archived,
    )
  }, [directories.data])

  const catalog = useMemo<CatalogChoice[]>(() => {
    const fromDirectories = (directories.data?.directories ?? []).flatMap((directory) =>
      directory.fields.flatMap((field) => {
        const type = mapCatalogType(field.type, field.constraints?.integer)
        if (!type || field.archived) return []
        return [{
          id: `directory:${directory.id}:${field.id}`,
          label: field.label,
          type,
          directoryId: null,
          origin: directory.title,
        }]
      }),
    )
    const fromConstructor = (nodes.data ?? []).flatMap((node) => {
      const tabs = node.pre_made_structure_elements ?? []
      const tabFields = tabs.flatMap((tab) => (tab.structure_element_fields ?? []).map((field) => ({
        field,
        origin: `${node.name_ru} / ${tab.name_ru}`,
      })))
      const nodeFields = (node.structure_element_fields ?? []).map((field) => ({ field, origin: node.name_ru }))
      return [...nodeFields, ...tabFields].map(({ field, origin: fieldOrigin }) => ({
        id: `constructor:${field.id}`,
        label: field.name_ru || field.name_en,
        type: FIELD_TYPES.find((item) => item === field.type) ?? 'string',
        directoryId: field.directory_id ?? null,
        origin: fieldOrigin,
      }))
    })
    return [...fromDirectories, ...fromConstructor]
  }, [directories.data, nodes.data])

  useEffect(() => {
    if (!open) return
    setStep('field')
    setMessage(null)
    setPending(false)
    setOrigin('new')
    setCatalogId('')
    setDirectoryTitle('')
    setDirectoryValues('')
    if (isEditing && initialData) {
      setTitleEn(initialData.title.en)
      setTitleRu(initialData.title.ru)
      setInputType(initialData.inputType)
      setDropdownOptions(initialData.dropdownOptions ?? [])
      setDirectoryId(initialData.directoryId ?? '')
      return
    }
    setTitleEn('')
    setTitleRu('')
    setInputType('string')
    setDropdownOptions([])
    setDirectoryId('')
  }, [open, isEditing, initialData])

  const applyCatalog = (id: string) => {
    setCatalogId(id)
    const choice = catalog.find((item) => item.id === id)
    if (!choice) return
    setTitleRu(choice.label)
    setTitleEn(choice.label)
    setInputType(choice.type)
    if (choice.directoryId) setDirectoryId(choice.directoryId)
  }

  const saveDirectory = async () => {
    if (organizationId == null || pending) return
    const title = directoryTitle.trim()
    if (!title) {
      setMessage(t('db-constructor.save-failed'))
      return
    }
    setPending(true)
    setMessage(null)
    const values = uniqueLines(directoryValues)
    try {
      const created = await createDirectory({
        organizationId,
        title,
        sections: ['constructor'],
      }).unwrap()
      const titleField = created.fields.find((field) => field.key === 'title') ?? created.fields[0]
      const failed: string[] = []
      if (titleField) {
        for (const value of values) {
          try {
            await createRecord({
              directoryId: created.id,
              body: { organizationId, values: { [titleField.id]: value } },
            }).unwrap()
          } catch {
            failed.push(value)
          }
        }
      }
      setDirectoryId(created.id)
      setInputType('dropdown')
      setDirectoryValues(failed.join('\n'))
      setStep('field')
      setMessage(failed.length > 0 ? t('db-constructor.directory-partial') : null)
    } catch {
      setMessage(t('db-constructor.save-failed'))
    } finally {
      setPending(false)
    }
  }

  const resetCreateForm = () => {
    setTitleEn('')
    setTitleRu('')
    setInputType('string')
    setDropdownOptions([])
    setDirectoryId('')
    setOrigin('new')
    setCatalogId('')
    setMessage(null)
    requestAnimationFrame(() => titleRef.current?.focus())
  }

  const handleSubmit = async (again: boolean) => {
    if (submitLock.current) return
    const valid = Boolean(titleRu.trim() && titleEn.trim())
      && !(inputType === 'dropdown' && !directoryId && dropdownOptions.length === 0)
    if (!valid) {
      setMessage(t('db-constructor.save-failed'))
      return
    }
    submitLock.current = true
    setPending(true)
    setMessage(null)
    const outcome = await runCreateAgain({
      pending: false,
      valid: true,
      again: again && !isEditing,
      submit: () => onSubmit({
        titleEn: titleEn.trim(),
        titleRu: titleRu.trim(),
        inputType,
        dropdownOptions: inputType === 'dropdown' && !directoryId ? dropdownOptions : undefined,
        directoryId: inputType === 'dropdown' && directoryId ? directoryId : null,
      }),
    })
    if (outcome === 'failed') setMessage(t('db-constructor.save-failed'))
    else if (outcome === 'again') resetCreateForm()
    else if (outcome === 'closed') onOpenChange(false)
    submitLock.current = false
    setPending(false)
  }

  const canCreateDirectory = directories.data?.permissions.structure === true && directories.data.permissions.create === true

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!pending) onOpenChange(next) }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {step === 'directory'
              ? t('db-constructor.create-directory')
              : isEditing ? t('buttons.edit-column') : t('buttons.add-column')}
          </DialogTitle>
        </DialogHeader>

        {step === 'directory' ? (
          <div className="grid gap-4 py-4">
            <div className="grid gap-2" data-field="directory-title">
              <Label htmlFor="directory-title">{t('db-constructor.directory')}<RequiredMark /></Label>
              <Input id="directory-title" value={directoryTitle} onChange={(event) => setDirectoryTitle(event.target.value)} />
            </div>
            <div className="grid gap-2" data-field="directory-values">
              <Label htmlFor="directory-values">{t('db-constructor.directory-values')}</Label>
              <Textarea
                id="directory-values"
                value={directoryValues}
                onChange={(event) => setDirectoryValues(event.target.value)}
                placeholder={t('db-constructor.directory-values-hint')}
              />
            </div>
          </div>
        ) : (
          <div className="grid gap-4 py-4">
            {!isEditing && (
              <div className="flex gap-2">
                <Button type="button" variant={origin === 'new' ? 'default' : 'outline'} onClick={() => setOrigin('new')}>
                  {t('db-constructor.new-field')}
                </Button>
                <Button type="button" variant={origin === 'catalog' ? 'default' : 'outline'} onClick={() => setOrigin('catalog')}>
                  {t('db-constructor.from-catalog')}
                </Button>
              </div>
            )}
            {origin === 'catalog' && !isEditing && (
              <div className="grid gap-2" data-field="catalog-attribute">
                <Label>{t('db-constructor.catalog-attribute')}</Label>
                <Select value={catalogId} onValueChange={applyCatalog}>
                  <SelectTrigger>
                    <SelectValue placeholder={t('db-constructor.select-attribute')} />
                  </SelectTrigger>
                  <SelectContent>
                    {catalog.map((item) => (
                      <SelectItem key={item.id} value={item.id}>{item.origin}: {item.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="grid gap-2" data-field="title-ru">
              <Label htmlFor="titleRu">{t('fields.name-in-russian')}<RequiredMark /></Label>
              <Input id="titleRu" ref={titleRef} value={titleRu} onChange={(event) => setTitleRu(event.target.value)} autoComplete="off" />
            </div>
            <div className="grid gap-2" data-field="title-en">
              <Label htmlFor="titleEn">{t('fields.name-in-english')}<RequiredMark /></Label>
              <Input id="titleEn" value={titleEn} onChange={(event) => setTitleEn(event.target.value)} autoComplete="off" />
            </div>
            <div className="grid gap-2" data-field="input-type">
              <Label>{t('fields.column-type')}<RequiredMark /></Label>
              <Select value={inputType} onValueChange={(value: AdminPanelGroup['type']) => setInputType(value)}>
                <SelectTrigger id="inputType">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FIELD_TYPES.map((type) => (
                    <SelectItem key={type} value={type}>{t(`fields.${type === 'string' ? 'text' : type === 'integer' ? 'integer' : type === 'decimal' ? 'decimal' : type === 'date' ? 'date' : type === 'file' ? 'file' : 'dropdown'}`)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {inputType === 'dropdown' && organizationId != null && (
              <div className="grid gap-2" data-field="directory">
                <Label>{t('db-constructor.directory')}</Label>
                <Select value={directoryId} onValueChange={setDirectoryId}>
                  <SelectTrigger>
                    <SelectValue placeholder={t('db-constructor.select-directory')} />
                  </SelectTrigger>
                  <SelectContent>
                    {constructorDirectories.map((directory) => (
                      <SelectItem key={directory.id} value={directory.id}>{directory.title}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {canCreateDirectory && (
                  <Button type="button" variant="outline" onClick={() => { setMessage(null); setStep('directory') }}>
                    {t('db-constructor.create-directory')}
                  </Button>
                )}
              </div>
            )}
            {inputType === 'dropdown' && !directoryId && (
              <div className="grid gap-2">
                <Label>{t('fields.dropdown-options')}</Label>
                <TagsInput value={dropdownOptions} onChange={setDropdownOptions} placeholder={t('fields.enter-dropdown-options')} />
              </div>
            )}
          </div>
        )}

        {message && <p className="text-sm text-destructive" role="alert">{message}</p>}

        <DialogFooter>
          {step === 'directory' ? (
            <>
              <Button type="button" variant="outline" disabled={pending} onClick={() => setStep('field')}>
                {t('db-constructor.back-to-field')}
              </Button>
              <Button type="button" disabled={pending} onClick={() => { void saveDirectory() }}>
                {t('db-constructor.save-directory')}
              </Button>
            </>
          ) : (
            <>
              <Button type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
                {t('buttons.cancel')}
              </Button>
              {!isEditing && (
                <Button type="button" variant="outline" disabled={pending} onClick={() => { void handleSubmit(true) }}>
                  {t('db-constructor.save-and-add')}
                </Button>
              )}
              <Button type="button" disabled={pending} onClick={() => { void handleSubmit(false) }}>
                {isEditing ? t('buttons.save') : t('buttons.add')}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default ConstructorTableFormDialog
