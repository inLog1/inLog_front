import { SamplePhotoPanel } from './SamplePhotoPanel'
import { SampleHistory } from './SampleHistory'
import { adminApi, useGetAdminPanelNodesQuery, useGetAdminPanelGroupsQuery } from '../../../../entities/admin/model/adminSlice'
import { buildConstructorEntry } from '../model/constructor-entry'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { useDispatch } from 'react-redux'
import type { AppDispatch } from '../../../../app/store/store'
import { useGetSessionAccessQuery } from '../../../../entities/access'
import { buildConstructorFillOrigin, constructorFillConflictsWithRegistration, constructorFillEditRegistryField, constructorFillEnabled, constructorFillFields, constructorFillInheritedState, constructorFillMissing, constructorFillRegistryValues, constructorFillRootNodeId, constructorFillRootProblem, constructorFillSlots, constructorFillWritable, emptyConstructorFillState, sampleTypeOf, starterSampleInspectionRole, starterSampleStageRole, useCreateSampleMutation, useCreateSubsampleMutation, useGetSampleQuery, useGetSamplesQuery, type ConstructorFillState, type RegisterSampleInput, type RegisterSubsampleInput } from '../../../../entities/sample'
import type { ConstructorSyncRecord } from '../../../../entities/sample/model/constructor-sync'
import { useHasOrganizationGrant } from '../../../../features/org-project-selector/model/useWorkspaceSection'
import { Button } from '../../../../shared/ui/button'
import { Card } from '../../../../shared/ui/card'
import { Input } from '../../../../shared/ui/input'
import { Label } from '../../../../shared/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../../../shared/ui/tabs'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../../../shared/ui/alert-dialog'
import { sampleFailureCode } from '../model/display'
import { inheritedRegistrationFields, registrationApiKey, registrationFailure, registrationParentKey, resolveRegistrationParentById, type ParentProblem } from '../model/registration'
import { clearedRegistrationValues } from '../model/registration-clear'
import { useSampleDirectoryLabels } from '../model/useSampleDirectoryLabels'
import { initialSchemaValues, sampleCustomSchemaSections, sampleSchemaGroups, schemaCustomValues, schemaRequiredSystemFields, validateSampleSchema, type SampleSchemaValues } from '../model/sample-schema'
import { useSampleFieldDocuments } from '../model/useSampleFieldDocuments'
import { useSampleSchema } from '../model/useSampleSchema'
import { remapOriginValues, type OriginDraftRecord } from '../model/origin-record'
import { ConstructorSampleOrigin } from './ConstructorSampleOrigin'
import { ConstructorFillOrigin } from './ConstructorFillOrigin'
import { SampleSchemaFields } from './SampleSchemaFields'

function sameConvertedListValue(key: string, value: string, initial: string) {
  if (key === 'stage') return (starterSampleStageRole(value) ?? value) === (starterSampleStageRole(initial) ?? initial)
  if (key === 'inspection') return (starterSampleInspectionRole(value) ?? value) === (starterSampleInspectionRole(initial) ?? initial)
  return false
}

export function RegistrationForm({ organizationId, parentId, suspended, onDirty, onBack, onCancel, onFinish, onOpenSettings }: { organizationId: number; parentId?: string | null; suspended: boolean; onDirty: (dirty: boolean) => void; onBack: () => void; onCancel: () => void; onFinish: () => void; onOpenSettings?: () => void }) {
  const { t } = useTranslation()
  const config = useSampleSchema(organizationId)
  useSampleDirectoryLabels(organizationId, config.fields)
  const subsampleMode = Boolean(parentId?.trim())
  const parentQuery = useGetSampleQuery({ organizationId, sampleId: parentId ?? '' }, { skip: !subsampleMode, refetchOnMountOrArgChange: true })
  const parentBound = Boolean(parentQuery.currentData?.sample?.constructorBinding)
  const fillConflict = constructorFillConflictsWithRegistration(config) && (!subsampleMode || parentBound)
  const fillEnabled = constructorFillFields(config).length > 0 && !config.constructorRegistration && (!subsampleMode || parentBound)
  const entryNodes = useGetAdminPanelNodesQuery({ organizationId }, { skip: !config.constructorRegistration && !fillEnabled })
  const entryFields = useGetAdminPanelGroupsQuery({ organizationId }, { skip: !config.constructorRegistration && !fillEnabled })
  const dispatch = useDispatch<AppDispatch>()
  const fillSchema = useMemo(() => ({ nodes: entryNodes.data ?? [], fields: entryFields.data ?? [] }), [entryNodes.data, entryFields.data])
  const fillSchemaReady = Boolean(entryNodes.data && entryFields.data)
  const fillRootProblem = fillEnabled && fillSchemaReady ? constructorFillRootProblem(config, fillSchema) : undefined
  const fillRootId = fillEnabled ? constructorFillRootNodeId(config, fillSchemaReady ? fillSchema : undefined) : undefined
  const fillSlots = useMemo(() => fillEnabled ? constructorFillSlots(fillSchema, config) : [], [fillEnabled, fillSchema, config])
  const canCreateFill = useHasOrganizationGrant('constructor.records', 'create', organizationId)
  const mockMode = import.meta.env.VITE_API_MODE === 'mock'
  const access = useGetSessionAccessQuery(undefined, { skip: !mockMode })
  const grantsReady = !mockMode || access.isError || (access.isSuccess && access.data?.accessState === 'ready')
  const [fillRecords, setFillRecords] = useState<Record<number, ConstructorSyncRecord[]>>({})
  const tabs = useMemo(() => [
    ...sampleSchemaGroups(config).map(group => ({ id: group.stepId, label: group.label })),
    ...sampleCustomSchemaSections(config).map(section => ({ id: section.id, label: section.label })),
  ], [config])
  const formConfig = subsampleMode && !parentBound ? { ...config, constructorRegistration: undefined, fields: config.fields.filter(field => !field.constructorRead && !field.constructorFieldId) } : config
  const originTab = sampleSchemaGroups(formConfig).find(group => group.id === 'origin')?.stepId ?? tabs[0]?.id ?? ''
  const [activeTab, setActiveTab] = useState(tabs[0]?.id ?? '')
  const [fillState, setFillState] = useState<ConstructorFillState>({})
  const [values, setValues] = useState<SampleSchemaValues>(initialSchemaValues)
  const [draftHistory, setDraftHistory] = useState<Array<{ id: string; at: string; text: string }>>([])
  const [originDrafts, setOriginDrafts] = useState<OriginDraftRecord[]>([])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [attempted, setAttempted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [clearOpen, setClearOpen] = useState(false)
  const [draftEpoch, setDraftEpoch] = useState(0)
  const saving = useRef(false)
  const fillBaseline = useRef('')
  const [registeredCount, setRegisteredCount] = useState(0)
  const [createSample] = useCreateSampleMutation()
  const [createSubsample] = useCreateSubsampleMutation()
  const documents = useSampleFieldDocuments(organizationId, config.fields)
  const parentListQuery = useGetSamplesQuery({ organizationId, includeDeleted: true }, { skip: !subsampleMode })
  const parentRecord = parentQuery.currentData?.sample
  const parentResolution = subsampleMode
    ? parentQuery.isError
      ? { status: 'missing' as const }
      : parentRecord
        ? resolveRegistrationParentById(parentListQuery.currentData?.samples ?? [parentRecord], organizationId, parentRecord.id)
        : { status: 'none' as const }
    : { status: 'none' as const }
  const parent = parentResolution.status === 'ready' ? parentResolution.parent : null
  const parentProblem: ParentProblem | 'loading' | null = !subsampleMode
    ? null
    : parentQuery.isError
      ? 'missing'
      : parentResolution.status === 'ready'
        ? (sampleTypeOf(parentResolution.parent) === 'Не указан' ? 'untyped' : null)
        : parentResolution.status === 'none'
          ? 'loading'
          : parentResolution.status
  const inherited = parent ? inheritedRegistrationFields(parent) : null
  const appliedParent = useRef<string | null>(null)
  const fillValues = useMemo(() => fillEnabled ? constructorFillRegistryValues(fillSlots, fillState, fillRecords) : {}, [fillEnabled, fillSlots, fillState, fillRecords])
  const effectiveValues = documents.values({ ...values, ...fillValues })
  const automaticEntryFields = new Set(!subsampleMode && config.constructorRegistration ? ['sampleType', ...config.fields.filter(field => !field.constructorRead && field.sourceLabel?.endsWith('→ Вид пробы')).map(field => field.id)] : [])
  const inheritedFill = subsampleMode && parentBound && parent?.constructorBinding && fillSlots.length && Object.keys(fillRecords).length
    ? constructorFillInheritedState(fillSlots, parent.constructorBinding, fillRecords)
    : undefined
  const inheritedFillProblem = Boolean(subsampleMode && parentBound && fillEnabled && fillSchemaReady && Object.keys(fillRecords).length > 0 && !inheritedFill)
  const baseline = inherited ? { ...initialSchemaValues(), ...inherited } : initialSchemaValues()
  const dirty = originDrafts.length > 0 || documents.changed || (fillBaseline.current !== '' && JSON.stringify(fillState) !== fillBaseline.current) || Object.entries(values).some(([key, value]) => !automaticEntryFields.has(key) && value !== (baseline[key] ?? '') && !sameConvertedListValue(key, value, baseline[key] ?? ''))
  const visibleTab = tabs.some(tab => tab.id === activeTab) ? activeTab : (tabs[0]?.id ?? '')
  useEffect(() => { setErrors({}); if (!subsampleMode && config.constructorRegistration) setValues(current => ({ ...current, sampleType: 'Другое' })) }, [config, subsampleMode])
  useEffect(() => {
    if (!parent || !inherited || appliedParent.current === parent.id) return
    appliedParent.current = parent.id
    setValues(current => ({ ...current, ...inherited }))
  }, [inherited, parent])
  useEffect(() => {
    if (!fillSlots.length || !grantsReady) return
    if (subsampleMode && parentBound) {
      if (!inheritedFill) return
      setFillState(current => {
        if (Object.keys(current).length) return current
        fillBaseline.current = JSON.stringify(inheritedFill)
        return inheritedFill
      })
      return
    }
    setFillState(current => {
      if (Object.keys(current).length) return current
      const empty = emptyConstructorFillState(fillSlots, { canCreate: canCreateFill })
      fillBaseline.current = JSON.stringify(empty)
      return empty
    })
  }, [canCreateFill, fillSlots, grantsReady, inheritedFill, parentBound, subsampleMode])
  useEffect(() => {
    if (!fillEnabled || !entryNodes.data || !fillSlots.length) return
    let active = true
    const nodeIds = [...new Set(fillSlots.map(slot => slot.nodeId))]
    const requests = nodeIds.map(nodeId => dispatch(adminApi.endpoints.listConstructorRecordOptions.initiate({ organizationId, nodeId }, { forceRefetch: true })))
    void Promise.all(requests.map(async (request, index) => [nodeIds[index], await request.unwrap()] as const))
      .then(entries => { if (active) setFillRecords(Object.fromEntries(entries)) })
      .catch(() => { if (active) setFillRecords({}) })
    return () => { active = false; requests.forEach(request => request.unsubscribe()) }
  }, [dispatch, entryNodes.data, fillEnabled, fillSlots, organizationId])
  useEffect(() => onDirty(dirty), [dirty, onDirty])
  const locked = busy || suspended
  function resetDraft() {
    documents.reset()
    setOriginDrafts([])
    setErrors({})
    setAttempted(false)
    setDraftHistory([])
    lastDocumentSignature.current = '{}'
    const next = clearedRegistrationValues(inherited)
    setValues(!subsampleMode && config.constructorRegistration ? { ...next, sampleType: 'Другое' } : next)
    if (fillSlots.length) {
      const empty = subsampleMode && inheritedFill ? inheritedFill : emptyConstructorFillState(fillSlots, { canCreate: canCreateFill })
      fillBaseline.current = JSON.stringify(empty)
      setFillState(empty)
    } else {
      setFillState({})
      fillBaseline.current = ''
    }
    if (tabs[0]) setActiveTab(tabs[0].id)
    setDraftEpoch(value => value + 1)
    setClearOpen(false)
  }
  function requestClear() {
    if (locked) return
    if (dirty) setClearOpen(true)
    else resetDraft()
  }
  function edit(id: string, value: string) {
    if (inherited && id in inherited && value !== inherited[id as keyof typeof inherited] && !(id === 'sampleType' && value.startsWith('@directory:'))) return
    const field = config.fields.find(item => item.id === id)
    if (field && constructorFillEnabled(field) && fillEnabled) {
      if (!canCreateFill || !constructorFillWritable(fillSlots, fillState, field)) return
      setFillState(current => constructorFillEditRegistryField(fillSlots, current, field, value, fillRecords))
      setErrors({})
    } else {
      setValues(current => ({ ...current, [id]: value })); setErrors({})
    }
    const previous = (field && constructorFillEnabled(field) ? fillValues[id] : values[id]) ?? ''
    if (automaticEntryFields.has(id) || value === previous || sameConvertedListValue(id, value, previous)) return
    const label = config.fields.find(field => field.id === id)?.label ?? (id === 'subsampleInterval' ? t('samples.registration.fields.subsample-interval') : id)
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
  function tabForField(fieldId: string) {
    const field = config.fields.find(item => item.id === fieldId)
    if (!field) return originTab
    const group = sampleSchemaGroups(config).find(item => item.fields.some(entry => entry.id === field.id) || item.id === field.section)
    if (group) return group.stepId
    const section = sampleCustomSchemaSections(config).find(item => item.subsections.some(subsection => subsection.id === field.section || subsection.fields.some(entry => entry.id === field.id)))
    return section?.id ?? originTab
  }
  function revealField(fieldId: string) {
    const tab = tabForField(fieldId)
    if (tab) setActiveTab(tab)
    const focus = (attempt = 0) => {
      const target = document.querySelector<HTMLElement>(`[data-field="${CSS.escape(fieldId)}"]`)
      const input = document.getElementById('sample-schema-' + fieldId)
      if (target && input) {
        target.scrollIntoView({ block: 'nearest' })
        input.focus()
        return
      }
      if (attempt < 12) window.setTimeout(() => focus(attempt + 1), 30)
    }
    window.setTimeout(() => focus(), 0)
  }
  async function save(mode: 'finish' | 'continue') {
    if (saving.current || suspended || documents.loading || documents.error) return
    if (subsampleMode && (!parent || parentProblem)) return
    setAttempted(true)
    if (!subsampleMode && !config.constructorRegistration && values['constructor-draft-signature'] && values['constructor-draft-signature'] !== JSON.stringify(originDrafts)) { toast.error('Связанные записи изменены. Нажмите «Использовать выбранные поля», чтобы обновить данные пробы.'); return }
    const current = config
    const issues = validateSampleSchema(current, effectiveValues)
    setErrors(issues)
    if (Object.keys(issues).length) { revealField(Object.keys(issues)[0]); return }
    if (fillConflict) { toast.error(t('samples.constructor-fill.conflict')); return }
    if (subsampleMode && parentBound && !canCreateFill) { toast.error(t('samples.constructor-fill.no-create-subsample')); return }
    if (inheritedFillProblem) { toast.error(t('samples.constructor-fill.inherited-missing')); return }
    if (fillEnabled && fillRootProblem) { toast.error(t('samples.constructor-fill.root-' + fillRootProblem)); return }
    if (fillEnabled && !constructorFillRootNodeId(current, fillSchemaReady ? fillSchema : undefined)) { toast.error(t('samples.constructor-fill.root-unresolved')); return }
    if (fillEnabled) {
      const missing = constructorFillMissing(fillSchema, fillSlots, fillState)
      if (missing) {
        toast.error(t('samples.constructor-fill.incomplete'))
        const slot = fillSlots.find(item => item.key === missing)
        const choice = fillState[missing]
        const fieldId = choice?.mode === 'create' ? slot?.attributes.find(item => !(choice.values[String(item.fieldId)] ?? '').trim())?.registryFieldId : undefined
        if (fieldId) revealField(fieldId)
        else {
          setActiveTab(originTab)
          const focusSlot = (attempt = 0) => {
            const target = document.getElementById('constructor-fill-' + missing)
            const control = target?.querySelector<HTMLElement>('button, [role="combobox"], input')
            if (target && control) {
              target.scrollIntoView({ block: 'nearest' })
              control.focus()
              return
            }
            if (attempt < 12) window.setTimeout(() => focusSlot(attempt + 1), 30)
          }
          window.setTimeout(() => focusSlot(), 0)
        }
        return
      }
    }
    saving.current = true; setBusy(true)
    try {
      const fillOrigin = fillEnabled ? buildConstructorFillOrigin(fillSchema, current, fillState) : undefined
      const inlineOrigin = !fillOrigin && !subsampleMode && current.constructorRegistration ? buildConstructorEntry(current, entryNodes.data ?? [], entryFields.data ?? [], values) : undefined
      const shared = {
        ...(values.photo ? { photo: values.photo } : {}),
        organizationId,
        receivedAt: values.receivedAt ?? '', location: values.location ?? '', stage: values.stage || 'Поступила',
        inspection: values.inspection || 'Не проведён', inspectionNote: values.inspectionNote ?? '',
        material: values.material ?? '', container: values.container ?? '', quantity: values.quantity ?? '',
        supplier: values.supplier ?? '', document: values.document ?? '', conditions: values.conditions ?? '', externalCode: values.externalCode ?? '',
        customValues: schemaCustomValues(current, values),
        requiredFields: schemaRequiredSystemFields(current, values),
      }
      const body: RegisterSampleInput = {
        ...shared,
        ...(fillOrigin ? { constructorOrigin: fillOrigin } : {}),
        ...(inlineOrigin ? { constructorOrigin: inlineOrigin } : {}),
        ...(!fillOrigin && !inlineOrigin && values['constructor-root-node'] ? { constructorOrigin: { nodeId: Number(values['constructor-root-node']), recordId: Number(values['constructor-root-record']), draftRecords: originDrafts, values: Object.fromEntries(Object.entries(values).filter(([key]) => key.startsWith('constructor-value-')).map(([key, value]) => [key.slice('constructor-value-'.length), value])) } } : {}),
        sampleType: values.sampleType ?? '', field: values.field ?? '', well: values.well ?? '',
        formation: values.formation ?? '', interval: values.interval ?? '', collectedAt: values.collectedAt ?? '',
      }
      const subsampleBody: RegisterSubsampleInput | null = parent ? {
        ...shared,
        parentId: parent.id,
        subsampleInterval: values.subsampleInterval ?? '',
        ...(fillOrigin ? { constructorOrigin: fillOrigin } : {}),
      } : null
      const result = subsampleMode && subsampleBody
        ? await createSubsample({ ...subsampleBody, documentFields: documents.uploads }).unwrap()
        : await createSample({ ...body, documentFields: documents.uploads }).unwrap()
      if (!result.sample?.id) throw new Error('missing sample')
      if (body.constructorOrigin || subsampleBody?.constructorOrigin || (subsampleMode && parentBound)) dispatch(adminApi.util.invalidateTags(['ConstructorRecords']))
      const draftMetadata = Object.fromEntries((body.constructorOrigin?.draftRecords ?? []).filter(draft => !draft.tabId).map(draft => ['constructor-record-' + draft.nodeId, String(draft.id)]))
      const persistedValues = { ...remapOriginValues({ ...effectiveValues, ...draftMetadata }, result.constructorRecordIds ?? {}), 'constructor-draft-signature': '[]' }
      setOriginDrafts([])
      toast.success(t(subsampleMode ? 'samples.registration.saved-subsample' : 'samples.registration.saved'))
      if (mode === 'finish') onFinish()
      else {
        lastDocumentSignature.current = '{}'
        documents.reset()
        setDraftHistory([])
        setRegisteredCount(count => count + 1)
        const next = Object.fromEntries(Object.entries(persistedValues).filter(([key]) => current.fields.some(field => field.system && field.id === key) || key.startsWith('constructor-') || key.startsWith('custom-constructor-')))
        setValues({ ...next, ...(inherited ?? {}), externalCode: '', container: '', quantity: '', conditions: '', photo: '', subsampleInterval: '' })
        if (fillSlots.length) {
          const empty = subsampleMode && inheritedFill ? inheritedFill : emptyConstructorFillState(fillSlots, { canCreate: canCreateFill })
          const remapped = result.constructorRecordIds ?? {}
          const kept = Object.fromEntries(fillSlots.map(slot => {
            if (slot.depth === 0) return [slot.key, empty[slot.key]]
            const previous = fillState[slot.key]
            const persisted = previous?.recordId != null ? (previous.recordId < 0 ? remapped[String(previous.recordId)] : previous.recordId) : undefined
            return [slot.key, persisted ? { mode: 'existing' as const, recordId: persisted, values: {} } : empty[slot.key]]
          }))
          fillBaseline.current = JSON.stringify(kept)
          setFillState(kept)
        }
        if (tabs[0]) setActiveTab(tabs[0].id)
      }
    } catch (error) {
      const failure = registrationFailure(error)
      const field = failure.field ?? (error && typeof error === 'object' && 'data' in error && error.data && typeof error.data === 'object' && 'field' in error.data ? String(error.data.field) : '')
      const label = current.fields.find(item => item.id === field)?.label ?? (field === 'subsampleInterval' ? t('samples.registration.fields.subsample-interval') : '')
      const code = sampleFailureCode(error) ?? failure.code
      const detail = error && typeof error === 'object' && 'data' in error && error.data && typeof error.data === 'object' && 'detail' in error.data && typeof error.data.detail === 'string' ? error.data.detail : ''
      if (field) { setErrors({ [field]: label ? 'Проверьте поле «' + label + '»' : 'Проверьте значение' }); revealField(field) }
      toast.error(code === 'duplicate_sample' ? 'Такая проба уже зарегистрирована' : code === 'forbidden' ? 'Недостаточно прав для регистрации' : code === 'invalid_parent' ? t(registrationApiKey('invalid_parent')) : label ? 'Не удалось сохранить поле «' + label + '»' : detail || t(registrationApiKey(code)))
    } finally { saving.current = false; setBusy(false) }
  }
  const showOriginTools = visibleTab === originTab && (!subsampleMode || parentBound)
  const fillBlocked = fillConflict || Boolean(fillRootProblem) || (fillEnabled && fillSchemaReady && !fillRootId) || inheritedFillProblem || (subsampleMode && parentBound && !canCreateFill)
  const parentBlocked = Boolean(subsampleMode && parentProblem)
  if (subsampleMode && parentProblem === 'loading') {
    return <div className="px-6 py-5"><p role="status" className="text-sm text-muted-foreground">{t('samples.registration.parent-loading')}</p></div>
  }
  if (subsampleMode && parentProblem && parentProblem !== 'loading') {
    return <div className="flex min-h-0 flex-1 flex-col">
      <div className="px-6 py-5">
        <p role="alert" className="text-sm text-destructive">{t(registrationParentKey(parentProblem))}</p>
        <p className="mt-2 text-sm text-muted-foreground">{t('samples.registration.parent-blocked')}</p>
      </div>
      <div className="mt-auto flex shrink-0 justify-end border-t border-border px-6 py-4">
        <Button type="button" variant="outline" onClick={onCancel}>{t('samples.registration.cancel')}</Button>
      </div>
    </div>
  }
  return <form noValidate aria-busy={busy} onSubmit={(event: FormEvent) => { event.preventDefault(); void save('finish') }} className="flex min-h-0 min-w-0 flex-1 flex-col">
    <div className="shrink-0 border-b border-border px-6 py-3">
      <p className="text-sm text-muted-foreground">{subsampleMode && parent ? t('samples.registration.subsample-id', { code: parent.code }) : t('samples.registration.id-hint')}</p>
      {subsampleMode && parent ? <p className="mt-1 text-sm">{t('samples.registration.parent-code', { code: parent.code })}</p> : null}
      {subsampleMode ? <p className="mt-1 text-sm text-muted-foreground">{t('samples.registration.inherited-origin')}</p> : null}
      {subsampleMode && parentBound ? <p className="mt-1 text-sm text-muted-foreground">{t('samples.registration.constructor-subsample-bound')}</p> : null}
      {subsampleMode && !parentBound && (config.constructorEnabled || constructorFillFields(config).length > 0) ? <p className="mt-1 text-sm text-muted-foreground">{t('samples.registration.constructor-subsample')}</p> : null}
      {inheritedFillProblem ? <p role="alert" className="mt-1 text-sm text-destructive">{t('samples.constructor-fill.inherited-missing')}</p> : null}
      {subsampleMode && parentBound && !canCreateFill ? <p role="alert" className="mt-1 text-sm text-destructive">{t('samples.constructor-fill.no-create-subsample')}</p> : null}
    </div>
    <div className="shrink-0 border-b border-border px-6 py-4">
      <div className="rounded-xl border border-border bg-muted/30 p-3 sm:p-4">
        <SamplePhotoPanel compact value={values.photo ?? ''} editable={!locked} onChange={value => edit('photo', value)} />
      </div>
    </div>
    <Tabs value={visibleTab} onValueChange={setActiveTab} className="flex min-h-0 flex-1 flex-col">
      <TabsList aria-label={t('samples.registration.nav-label')} className="h-auto w-full shrink-0 justify-start gap-5 overflow-x-auto rounded-none border-b border-border bg-transparent p-0 px-6">
        {tabs.map(tab => (
          <TabsTrigger
            key={tab.id}
            value={tab.id}
            className="shrink-0 rounded-none border-b-2 border-transparent bg-transparent px-1 py-3 shadow-none data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none"
          >
            {tab.label}
          </TabsTrigger>
        ))}
      </TabsList>
      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
        {registeredCount ? <p role="status" className="mb-4 text-sm">{t('samples.registration.saved-count', { total: registeredCount })}</p> : null}
        {fillConflict ? <p role="alert" className="mb-4 text-sm text-destructive">{t('samples.constructor-fill.conflict')}</p> : null}
        {fillRootProblem ? <p role="alert" className="mb-4 text-sm text-destructive">{t('samples.constructor-fill.root-' + fillRootProblem)}</p> : null}
        {fillEnabled && fillSchemaReady && !fillRootId && !fillRootProblem ? <p role="alert" className="mb-4 text-sm text-destructive">{t('samples.constructor-fill.root-unresolved')}</p> : null}
        {(fillConflict || fillRootProblem || (fillEnabled && fillSchemaReady && !fillRootId)) && onOpenSettings ? <p className="mb-4"><Button type="button" variant="outline" size="sm" onClick={onOpenSettings}>{t('samples.constructor-fill.setup-open')}</Button></p> : null}
        {showOriginTools && fillEnabled ? <div className="mb-4"><ConstructorFillOrigin organizationId={organizationId} config={config} disabled={locked} state={fillState} activeTab={visibleTab} showMissing={attempted} lockInherited={subsampleMode} onChange={setFillState} onRevealField={revealField} /></div> : null}
        {showOriginTools && !subsampleMode && config.constructorEnabled && !config.constructorRegistration && !fillEnabled ? <Card className="mb-4 p-4"><details><summary className="cursor-pointer text-sm font-medium">Выбрать связанные данные из конструктора БД</summary><div className="mt-4"><ConstructorSampleOrigin key={`${registeredCount}:${draftEpoch}`} organizationId={organizationId} disabled={locked} drafts={originDrafts} onDrafts={setOriginDrafts} onApply={(custom, origin) => {
          setValues(previous => ({ ...Object.fromEntries(Object.entries(previous).filter(([key]) => !key.startsWith('custom-constructor-') && !key.startsWith('constructor-'))), ...custom, 'constructor-draft-signature': JSON.stringify(originDrafts), ...origin, sampleType: 'Другое' })); setErrors({}); toast.success('Связанные данные подключены')
        }} /></div></details></Card> : null}
        {tabs.map(tab => (
          <TabsContent key={tab.id} value={tab.id} className="mt-0">
            <SampleSchemaFields config={formConfig} values={{ ...values, ...fillValues }} errors={errors} documents={documents} organizationId={organizationId} editable={!locked} fillEditable={!locked && canCreateFill} fillSlots={fillSlots} fillState={fillState} registration omitPhoto inherited={subsampleMode} tabs activeTab={tab.id} onChange={edit} />
            {subsampleMode && tab.id === originTab ? <div className="mt-4 min-w-0 space-y-1.5" data-field="subsampleInterval">
              <Label htmlFor="sample-schema-subsampleInterval">{t('samples.registration.fields.subsample-interval')}</Label>
              <Input id="sample-schema-subsampleInterval" value={values.subsampleInterval ?? ''} disabled={locked} className="bg-card" placeholder={t('samples.registration.placeholders.subsample')} onChange={event => edit('subsampleInterval', event.target.value)} />
              <p className="text-xs text-muted-foreground">{t('samples.registration.fields.subsample-hint')}</p>
            </div> : null}
          </TabsContent>
        ))}
        <Card className="mt-5 overflow-hidden shadow-sm"><SampleHistory events={draftHistory} loading={false} failed={false} compact draft /></Card>
      </div>
    </Tabs>
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border px-6 py-4">
      {subsampleMode ? <span /> : <Button type="button" variant="ghost" disabled={busy} onClick={onBack}>{t('samples.registration.back-choice')}</Button>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={locked} onClick={requestClear}>{t('samples.registration.clear')}</Button>
        <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>{registeredCount ? t('samples.registration.finish') : t('samples.registration.cancel')}</Button>
        <Button type="button" variant="outline" disabled={locked || fillBlocked || parentBlocked} onClick={() => void save('continue')}>{t('samples.registration.submit-another')}</Button>
        <Button type="submit" disabled={locked || fillBlocked || parentBlocked}>{busy ? t('samples.registration.saving') : t('samples.registration.submit')}</Button>
      </div>
    </div>
    <AlertDialog open={clearOpen} onOpenChange={setClearOpen}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('samples.registration.clear-title')}</AlertDialogTitle>
          <AlertDialogDescription>{t('samples.registration.clear-body')}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button type="button" variant="outline" onClick={() => setClearOpen(false)}>{t('samples.registration.clear-stay')}</Button>
          <Button type="button" onClick={resetDraft}>{t('samples.registration.clear-confirm')}</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </form>
}
