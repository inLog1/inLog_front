import { useHasOrganizationGrant } from '../../../../features/org-project-selector/model/useWorkspaceSection'
import { SamplePhotoPanel } from './SamplePhotoPanel'
import { SampleHistory } from './SampleHistory'
import { useGetAdminPanelNodesQuery, useGetAdminPanelGroupsQuery } from '../../../../entities/admin/model/adminSlice'
import { buildConstructorEntry } from '../model/constructor-entry'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { useCreateSampleMutation, type RegisterSampleInput } from '../../../../entities/sample'
import { cn } from '../../../../shared/lib/utils'
import { Button } from '../../../../shared/ui/button'
import { Card } from '../../../../shared/ui/card'
import { sampleFailureCode } from '../model/display'
import { initialSchemaValues, sampleSchemaGroups, schemaCustomValues, schemaRequiredSystemFields, validateSampleSchema, type SampleSchemaValues } from '../model/sample-schema'
import { useSampleFieldDocuments } from '../model/useSampleFieldDocuments'
import { useSampleSchema } from '../model/useSampleSchema'
import { remapOriginValues, type OriginDraftRecord } from '../model/origin-record'
import { ConstructorSampleOrigin } from './ConstructorSampleOrigin'
import { SampleRegistrySettings } from './SampleRegistrySettings'
import { SampleSchemaFields } from './SampleSchemaFields'

export function RegistrationForm({ organizationId, suspended, onDirty, onBack, onCancel, onFinish }: { organizationId: number; suspended: boolean; onDirty: (dirty: boolean) => void; onBack: () => void; onCancel: () => void; onFinish: () => void }) {
  const { t } = useTranslation()
  const config = useSampleSchema(organizationId)
  const canConfigure = useHasOrganizationGrant('constructor.schema', 'update', organizationId)
  const entryNodes = useGetAdminPanelNodesQuery({ organizationId }, { skip: !config.constructorRegistration })
  const entryFields = useGetAdminPanelGroupsQuery({ organizationId }, { skip: !config.constructorRegistration })
  const [values, setValues] = useState<SampleSchemaValues>(initialSchemaValues)
  const [draftHistory, setDraftHistory] = useState<Array<{ id: string; at: string; text: string }>>([])
  const [originDrafts, setOriginDrafts] = useState<OriginDraftRecord[]>([])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const saving = useRef(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [registeredCount, setRegisteredCount] = useState(0)
  const [createSample] = useCreateSampleMutation()
  const documents = useSampleFieldDocuments(organizationId, config.fields)
  const groups = sampleSchemaGroups(config)
  const [activeGroupId, setActiveGroupId] = useState(groups[0]?.id ?? 'origin')
  const bodyRef = useRef<HTMLDivElement>(null)
  const pendingFocus = useRef<string | null>(null)
  const effectiveValues = documents.values(values)
  const automaticEntryFields = new Set(config.constructorRegistration ? ['sampleType', ...config.fields.filter(field => field.sourceLabel?.endsWith('→ Вид пробы')).map(field => field.id)] : [])
  const dirty = originDrafts.length > 0 || documents.changed || Object.entries(values).some(([key, value]) => !automaticEntryFields.has(key) && value !== (initialSchemaValues()[key] ?? ''))
  const activeGroup = groups.some(group => group.id === activeGroupId) ? activeGroupId : (groups[0]?.id ?? 'origin')
  useEffect(() => { setErrors({}); if (config.constructorRegistration) setValues(current => ({ ...current, sampleType: 'Другое' })) }, [config])
  useEffect(() => onDirty(dirty), [dirty, onDirty])
  useEffect(() => {
    const fieldId = pendingFocus.current
    if (!fieldId) return
    pendingFocus.current = null
    const frame = requestAnimationFrame(() => {
      const root = bodyRef.current
      const target = root?.querySelector<HTMLElement>(`[data-field="${CSS.escape(fieldId)}"]`)
      target?.scrollIntoView({ block: 'center' })
      const control = document.getElementById('sample-schema-' + fieldId)
      control?.focus()
      pendingFocus.current = null
    })
    return () => cancelAnimationFrame(frame)
  }, [activeGroup, errors])
  const locked = busy || suspended
  function edit(id: string, value: string) {
    setValues(current => ({ ...current, [id]: value })); setErrors({})
    if (automaticEntryFields.has(id) || value === (values[id] ?? '')) return
    const label = config.fields.find(field => field.id === id)?.label ?? id
    const text = id === 'photo' ? value ? 'Добавлено фото пробы' : 'Удалено фото пробы' : (value ? 'Изменено поле «' : 'Очищено поле «') + label + '»'
    setDraftHistory(current => [...current.filter(event => event.id !== id), { id, at: new Date().toISOString(), text }].slice(-30))
  }
  const documentSignature = JSON.stringify(Object.fromEntries(Object.entries(documents.draft.files).map(([id, files]) => [id, files.map(file => file.name)])))
  const lastDocumentSignature = useRef(documentSignature)
  useEffect(() => {
    if (lastDocumentSignature.current === documentSignature) return
    lastDocumentSignature.current = documentSignature
    const count = Object.values(documents.draft.files).flat().length
    setDraftHistory(current => [...current.filter(event => event.id !== 'documents'), { id: 'documents', at: new Date().toISOString(), text: count ? 'Добавлены документы: ' + count : 'Документы удалены из черновика' }].slice(-30))
  }, [documentSignature])
  function focusIssue(fieldId: string) {
    const group = groups.find(item => item.fields.some(field => field.id === fieldId) || (fieldId === 'photo' && item.id === 'receipt'))
    pendingFocus.current = fieldId
    if (group) setActiveGroupId(group.id)
    else {
      pendingFocus.current = null
      document.getElementById('sample-schema-' + fieldId)?.focus()
    }
  }
  async function save(mode: 'finish' | 'continue') {
    if (saving.current || suspended || documents.loading || documents.error) return
    if (!config.constructorRegistration && values['constructor-draft-signature'] && values['constructor-draft-signature'] !== JSON.stringify(originDrafts)) { toast.error('Связанные записи изменены. Нажмите «Использовать выбранные поля», чтобы обновить данные пробы.'); return }
    const current = config
    const issues = validateSampleSchema(current, effectiveValues)
    setErrors(issues)
    if (Object.keys(issues).length) { focusIssue(Object.keys(issues)[0]); return }
    saving.current = true; setBusy(true)
    try {
      const inlineOrigin = current.constructorRegistration ? buildConstructorEntry(current, entryNodes.data ?? [], entryFields.data ?? [], values) : undefined
      const body: RegisterSampleInput = {
        ...(inlineOrigin ? { constructorOrigin: inlineOrigin } : {}),
        ...(!inlineOrigin && values['constructor-root-node'] ? { constructorOrigin: { nodeId: Number(values['constructor-root-node']), recordId: Number(values['constructor-root-record']), draftRecords: originDrafts, values: Object.fromEntries(Object.entries(values).filter(([key]) => key.startsWith('constructor-value-')).map(([key, value]) => [key.slice('constructor-value-'.length), value])) } } : {}),
        ...(values.photo ? { photo: values.photo } : {}),
        organizationId, sampleType: values.sampleType ?? '', field: values.field ?? '', well: values.well ?? '',
        formation: values.formation ?? '', interval: values.interval ?? '', collectedAt: values.collectedAt ?? '',
        receivedAt: values.receivedAt ?? '', location: values.location ?? '', stage: values.stage || 'Поступила',
        inspection: values.inspection || 'Не проведён', inspectionNote: values.inspectionNote ?? '',
        material: values.material ?? '', container: values.container ?? '', quantity: values.quantity ?? '',
        supplier: values.supplier ?? '', document: values.document ?? '', conditions: values.conditions ?? '', externalCode: values.externalCode ?? '',
        customValues: schemaCustomValues(current, values),
        requiredFields: schemaRequiredSystemFields(current, values),
      }
      const result = await createSample({ ...body, documentFields: documents.uploads }).unwrap()
      if (!result.sample?.id) throw new Error('missing sample')
      const draftMetadata = Object.fromEntries((body.constructorOrigin?.draftRecords ?? []).filter(draft => !draft.tabId).map(draft => ['constructor-record-' + draft.nodeId, String(draft.id)]))
      const persistedValues = { ...remapOriginValues({ ...effectiveValues, ...draftMetadata }, result.constructorRecordIds ?? {}), 'constructor-draft-signature': '[]' }
      setOriginDrafts([])
      toast.success(t('samples.registration.saved'))
      if (mode === 'finish') onFinish()
      else {
        lastDocumentSignature.current = '{}'
        documents.reset()
        setDraftHistory([])
        setRegisteredCount(count => count + 1)
        const next = Object.fromEntries(Object.entries(persistedValues).filter(([key]) => current.fields.some(field => field.system && field.id === key) || key.startsWith('constructor-') || key.startsWith('custom-constructor-')))
        setValues({ ...next, externalCode: '', container: '', quantity: '', conditions: '', photo: '' })
        setActiveGroupId(groups[0]?.id ?? 'origin')
      }
    } catch (error) {
      const field = error && typeof error === 'object' && 'data' in error && error.data && typeof error.data === 'object' && 'field' in error.data ? String(error.data.field) : ''
      const label = current.fields.find(item => item.id === field)?.label
      const code = sampleFailureCode(error)
      if (field) {
        setErrors({ [field]: label ? 'Проверьте поле «' + label + '»' : 'Проверьте значение' })
        focusIssue(field)
      }
      toast.error(code === 'duplicate_sample' ? 'Такая проба уже зарегистрирована' : code === 'forbidden' ? 'Недостаточно прав для регистрации' : label ? 'Не удалось сохранить поле «' + label + '»' : 'Не удалось зарегистрировать пробу. Повторите попытку.')
    } finally { saving.current = false; setBusy(false) }
  }
  const headerTitle = values.sampleType?.trim() || t('samples.registration.card-placeholder')
  const headerPlace = [values.field, values.well].map(item => item?.trim()).filter(Boolean).join(' / ')
  return <form noValidate aria-busy={busy} onSubmit={(event: FormEvent) => { event.preventDefault(); void save('finish') }} className="flex min-h-0 min-w-0 flex-1 flex-col">
    <div className="shrink-0 space-y-3 border-b border-border px-6 py-4">
      <SamplePhotoPanel
        variant="header"
        value={values.photo ?? ''}
        editable={!locked}
        onChange={value => edit('photo', value)}
        title={headerTitle}
        subtitle={headerPlace || t('samples.registration.card-place-placeholder')}
        hint={t('samples.registration.id-hint')}
        addLabel={t('samples.registration.photo-add')}
        replaceLabel={t('samples.registration.photo-replace')}
        removeLabel={t('samples.registration.photo-remove')}
        emptyLabel={t('samples.registration.photo-empty')}
        photoLabel={t('samples.registration.photo')}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{t('samples.registration.required-hint')}</p>
        <Button type="button" variant="outline" disabled={locked || !canConfigure} onClick={() => setSettingsOpen(true)}>{t('samples.registration.configure')}</Button>
      </div>
      {registeredCount ? <p role="status" className="text-sm">{t('samples.registration.saved-count', { total: registeredCount })}</p> : null}
    </div>
    <div className="flex shrink-0 gap-5 overflow-x-auto border-b border-border px-6" role="tablist" aria-label={t('samples.registration.nav-label')}>
      {groups.map(group => (
        <button
          key={group.id}
          type="button"
          role="tab"
          aria-selected={group.id === activeGroup}
          className={cn(
            'shrink-0 border-b-2 py-3 text-sm whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            group.id === activeGroup ? 'border-primary font-medium text-primary' : 'border-transparent text-muted-foreground hover:text-foreground',
          )}
          onClick={() => setActiveGroupId(group.id)}
        >
          {group.label}
        </button>
      ))}
    </div>
    <div ref={bodyRef} className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">
      {config.constructorEnabled && !config.constructorRegistration ? <Card className="p-4"><details><summary className="cursor-pointer text-sm font-medium">{t('samples.registration.constructor-pick')}</summary><div className="mt-4"><ConstructorSampleOrigin key={registeredCount} organizationId={organizationId} disabled={locked} drafts={originDrafts} onDrafts={setOriginDrafts} onApply={(custom, origin) => {
        setValues(previous => ({ ...Object.fromEntries(Object.entries(previous).filter(([key]) => !key.startsWith('custom-constructor-') && !key.startsWith('constructor-'))), ...custom, 'constructor-draft-signature': JSON.stringify(originDrafts), ...origin, sampleType: 'Другое' })); setErrors({}); toast.success('Связанные данные подключены')
      }} /></div></details></Card> : null}
      <SampleSchemaFields config={config} values={values} errors={errors} documents={documents} organizationId={organizationId} editable={!locked} registration omitPhoto hideGroupTitles activeGroupId={activeGroup} onChange={edit} />
      <Card className="overflow-hidden shadow-sm"><SampleHistory events={draftHistory} loading={false} failed={false} compact draft /></Card>
    </div>
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border px-6 py-4">
      <Button type="button" variant="ghost" disabled={busy} onClick={onBack}>{t('samples.registration.back-choice')}</Button>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>{registeredCount ? t('samples.registration.finish') : t('samples.registration.cancel')}</Button>
        <Button type="button" variant="outline" disabled={locked} onClick={() => void save('continue')}>{t('samples.registration.submit-another')}</Button>
        <Button type="submit" disabled={locked}>{busy ? t('samples.registration.saving') : t('samples.registration.submit')}</Button>
      </div>
    </div>
    <SampleRegistrySettings organizationId={organizationId} open={settingsOpen} onOpenChange={setSettingsOpen} />
  </form>
}
