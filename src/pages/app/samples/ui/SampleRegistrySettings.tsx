import { Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { Button } from '../../../../shared/ui/button'
import { Input } from '../../../../shared/ui/input'
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '../../../../shared/ui/alert-dialog'
import { PageHeader, PageState, WorkPage } from '../../../../shared/ui/page'
import { useUnsavedSource } from '../../../../shared/session/unsaved-work'
import { useWorkspaceHref } from '../../../../features/org-project-selector/model/useEnsureOrgProjectParams'
import { routes } from '../../../../shared/lib/routes'
import { RegistryColumnSettings } from './RegistryColumnSettings'
import { useGetSampleRegistryConfigQuery, useSaveSampleRegistryConfigMutation } from '../../../../entities/sample/model/sampleApi'
import { toast } from 'sonner'
import { ConstructorEntrySettings } from './ConstructorEntrySettings'
import { ConstructorRootSettings } from './ConstructorRootSettings'
import { SampleSchemaSettings } from './SampleSchemaSettings'
import { RegistrationStepsSettings } from './RegistrationStepsSettings'
import { CustomRegistrySectionSettings } from './CustomRegistrySectionSettings'
import { SampleFieldEditorDialog } from './SampleFieldEditorDialog'
import { customSampleSections, type SampleRegistryConfig, type SampleRegistryField } from '../model/registry-config'
import { addCustomRegistrySection } from '../model/registry-custom-sections'
import { sampleFailureCode } from '../model/display'

type BuiltinSection = 'fields' | 'view' | 'registration' | 'constructor'
type SettingsSection = BuiltinSection | `custom:${string}`
type Props = { organizationId: number; initialSection?: BuiltinSection }

function RequiredMark({ label }: { label: string }) {
  return <>
    <span className="text-destructive" aria-hidden="true">*</span>
    <span className="sr-only">{label}</span>
  </>
}

function parseSection(value: string | null, fallback: BuiltinSection): SettingsSection {
  if (value === 'fields' || value === 'view' || value === 'registration' || value === 'constructor') return value
  if (value?.startsWith('custom:')) return value as SettingsSection
  return fallback
}

export function SampleRegistrySettings(props: Props) {
  const { t } = useTranslation()
  const query = useGetSampleRegistryConfigQuery(props.organizationId, { refetchOnMountOrArgChange: true })
  if (!query.currentData) {
    return (
      <WorkPage>
        <PageState
          kind={query.isError ? 'error' : 'loading'}
          title={t('samples.settings.title')}
          description={query.isError ? t('samples.settings.load-error') : t('samples.settings.loading')}
          action={query.isError ? <Button onClick={() => void query.refetch()}>{t('samples.retry')}</Button> : undefined}
        />
      </WorkPage>
    )
  }
  return <SampleRegistrySettingsEditor key={props.organizationId} {...props} initialConfig={query.currentData} />
}

function SampleRegistrySettingsEditor({ organizationId, initialSection = 'fields', initialConfig }: Props & { initialConfig: SampleRegistryConfig }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const location = useLocation()
  const href = useWorkspaceHref()
  const [search, setSearch] = useSearchParams()
  const listHref = href(routes.samples.list(), 'organization')
  const [save, saving] = useSaveSampleRegistryConfigMutation()
  const [config, setConfig] = useState<SampleRegistryConfig>(initialConfig)
  const [baseline, setBaseline] = useState(initialConfig)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [pendingLeave, setPendingLeave] = useState<string | null>(null)
  const dirty = JSON.stringify(config) !== JSON.stringify(baseline)
  const [section, setSection] = useState<SettingsSection>(() => parseSection(search.get('section'), initialSection))
  const [editing, setEditing] = useState<SampleRegistryField | undefined>()
  const [fieldFormOpen, setFieldFormOpen] = useState(false)
  const [customDraftOpen, setCustomDraftOpen] = useState(false)
  const [columnDraftOpen, setColumnDraftOpen] = useState(false)
  const [addingSection, setAddingSection] = useState(false)
  const [newSection, setNewSection] = useState('')
  const customSections = customSampleSections(config)
  const customSectionId = section.startsWith('custom:') ? section.slice('custom:'.length) : ''
  const visibleSection = customSectionId && !customSections.some(item => item.id === customSectionId)
    ? 'fields'
    : section === 'constructor' && !config.constructorEnabled
      ? 'fields'
      : section
  const visibleCustomSectionId = visibleSection.startsWith('custom:') ? visibleSection.slice('custom:'.length) : ''
  const draftOpen = fieldFormOpen || customDraftOpen || columnDraftOpen
  const unsaved = dirty || draftOpen || addingSection
  useUnsavedSource('sample-registry-settings', unsaved)

  useEffect(() => {
    if (!unsaved) return
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    const onClick = (event: MouseEvent) => {
      if (!(event.target instanceof Element)) return
      const anchor = event.target.closest('a')
      if (!(anchor instanceof HTMLAnchorElement) || anchor.target === '_blank' || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
      const next = `${anchor.pathname}${anchor.search}${anchor.hash}`
      const here = `${location.pathname}${location.search}${location.hash}`
      if (!anchor.href.startsWith(window.location.origin) || next === here) return
      event.preventDefault()
      event.stopPropagation()
      setPendingLeave(next)
      setConfirmDiscard(true)
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    document.addEventListener('click', onClick, true)
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload)
      document.removeEventListener('click', onClick, true)
    }
  }, [unsaved, location.pathname, location.search, location.hash])

  const persist = async () => {
    const payload = {
      ...config,
      customSections: customSampleSections(config).map(item => ({
        ...item,
        label: item.label.trim() || t('samples.settings.new-section'),
        subsections: item.subsections.map(subsection => ({ ...subsection, label: subsection.label.trim() || t('samples.settings.new-subsection') })),
      })),
    }
    try {
      const saved = await save({ organizationId, config: payload }).unwrap()
      setConfig(saved)
      setBaseline(saved)
      toast.success(t('samples.settings.saved'))
    } catch (error) {
      const code = sampleFailureCode(error)
      toast.error(code === 'sample_field_type_locked' ? t('samples.field-source.type-locked') : code === 'sample_field_type_incompatible' ? t('samples.field-source.type-incompatible') : t('samples.settings.save-error'))
    }
  }

  const requestLeave = (next: string) => {
    if (saving.isLoading) return
    if (unsaved) {
      setPendingLeave(next)
      setConfirmDiscard(true)
      return
    }
    navigate(next)
  }

  const changeSection = (next: SettingsSection) => {
    setSection(next)
    setSearch(prev => {
      const params = new URLSearchParams(prev)
      params.set('section', next)
      return params
    }, { replace: true })
  }

  const applyField = (field: SampleRegistryField) => {
    const fields = editing ? config.fields.map(item => item.id === field.id ? field : item) : [...config.fields, field]
    const constructorRootNodeId = fields.some(item => item.constructorRead && !item.archived) ? (field.constructorRead?.rootNodeId ?? config.constructorRootNodeId) : undefined
    setConfig({ ...config, fields, constructorRootNodeId, columnOrder: editing ? config.columnOrder : [...(config.columnOrder ?? config.fields.map(item => item.id)), field.id] })
    setEditing(undefined)
    setFieldFormOpen(false)
  }

  return <>
    <WorkPage>
      <PageHeader
        breadcrumbs={[{ label: t('samples.page-title'), to: listHref }, { label: t('samples.settings.title') }]}
        title={t('samples.settings.title')}
        description={t('samples.settings.lead')}
        actions={<Button type="button" variant="outline" onClick={() => requestLeave(listHref)}>{t('samples.back')}</Button>}
      />
      <div className="flex min-h-[min(70dvh,48rem)] min-w-0 flex-col overflow-hidden rounded-lg border border-border bg-card md:flex-row">
        <nav className="flex shrink-0 flex-col gap-2 border-b border-border p-3 md:w-72 md:border-b-0 md:border-r" aria-label={t('samples.settings.nav')}>
          <div className="flex flex-wrap gap-1 md:flex-col md:flex-nowrap">
            <Button type="button" aria-current={visibleSection === 'fields' ? 'page' : undefined} variant={visibleSection === 'fields' ? 'secondary' : 'ghost'} className="h-auto min-h-9 justify-start whitespace-normal text-left" onClick={() => changeSection('fields')}>{t('samples.settings.card')}<RequiredMark label={t('samples.settings.required-section')} /></Button>
            <Button type="button" aria-current={visibleSection === 'view' ? 'page' : undefined} variant={visibleSection === 'view' ? 'secondary' : 'ghost'} className="h-auto min-h-9 justify-start whitespace-normal text-left" onClick={() => changeSection('view')}>{t('samples.settings.registry')}<RequiredMark label={t('samples.settings.required-section')} /></Button>
            <Button type="button" aria-current={visibleSection === 'registration' ? 'page' : undefined} variant={visibleSection === 'registration' ? 'secondary' : 'ghost'} className="h-auto min-h-9 justify-start whitespace-normal text-left" onClick={() => changeSection('registration')}>{t('samples.settings.registration')}<RequiredMark label={t('samples.settings.required-section')} /></Button>
            {config.constructorEnabled ? <Button type="button" aria-current={visibleSection === 'constructor' ? 'page' : undefined} variant={visibleSection === 'constructor' ? 'secondary' : 'ghost'} className="h-auto min-h-9 justify-start whitespace-normal text-left" onClick={() => changeSection('constructor')}>{t('samples.settings.constructor')}</Button> : null}
            {customSections.map(item => <Button key={item.id} type="button" aria-current={visibleSection === `custom:${item.id}` ? 'page' : undefined} variant={visibleSection === `custom:${item.id}` ? 'secondary' : 'ghost'} className="h-auto min-h-9 justify-start whitespace-normal text-left" onClick={() => changeSection(`custom:${item.id}`)}>{item.label.trim() || t('samples.settings.new-section')}</Button>)}
          </div>
          {addingSection ? <div className="flex flex-col gap-2">
            <Input aria-label={t('samples.settings.new-section-name')} placeholder={t('samples.settings.new-section-name')} value={newSection} onChange={event => setNewSection(event.target.value)} />
            <div className="flex gap-2">
              <Button type="button" size="sm" disabled={!newSection.trim()} onClick={() => { const next = addCustomRegistrySection(config, newSection); const created = customSampleSections(next).at(-1); setConfig(next); setNewSection(''); setAddingSection(false); if (created) changeSection(`custom:${created.id}`) }}>{t('samples.settings.add-section')}</Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => { setAddingSection(false); setNewSection('') }}>{t('samples.settings.cancel')}</Button>
            </div>
          </div> : <Button type="button" size="sm" variant="outline" className="justify-start" onClick={() => setAddingSection(true)}><Plus className="mr-1.5 h-4 w-4" />{t('samples.settings.add-section')}</Button>}
        </nav>
        <div key={visibleSection} role="region" aria-label={t('samples.settings.content')} tabIndex={0} className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain p-4 md:p-5">
          {visibleCustomSectionId ? <CustomRegistrySectionSettings organizationId={organizationId} config={config} sectionId={visibleCustomSectionId} onChange={setConfig} onDraftOpenChange={setCustomDraftOpen} onRemoved={() => changeSection('fields')} /> : visibleSection === 'registration' ? <RegistrationStepsSettings config={config} onChange={setConfig} /> : visibleSection === 'constructor' ? <>
            <div className="mb-4"><h3 className="text-sm font-semibold">{t('samples.settings.constructor')}</h3><p className="mt-1 text-sm text-muted-foreground">{t('samples.settings.constructor-lead')}</p></div>
            <ConstructorEntrySettings organizationId={organizationId} config={config} onChange={setConfig} />
            <ConstructorRootSettings organizationId={organizationId} config={config} onChange={setConfig} />
          </> : visibleSection === 'fields' ? <>
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-sm font-semibold">{t('samples.settings.card')}</h3><p className="mt-1 text-sm text-muted-foreground">{t('samples.settings.card-lead')}</p></div><Button type="button" size="sm" variant="outline" onClick={() => { setEditing(undefined); setFieldFormOpen(true) }}><Plus className="mr-1.5 h-4 w-4" />{t('samples.settings.add-field')}</Button></div>
            <SampleSchemaSettings config={config} onChange={setConfig} onEditSource={field => { setEditing(field); setFieldFormOpen(true) }} />
          </> : <RegistryColumnSettings organizationId={organizationId} config={config} onChange={setConfig} onDraftOpenChange={setColumnDraftOpen} onEditField={field => { setEditing(field); setFieldFormOpen(true) }} />}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {dirty ? <p role="status" className="mr-auto text-sm text-muted-foreground">{t('samples.settings.shared-save-hint')}</p> : null}
        <Button variant="outline" disabled={saving.isLoading} onClick={() => requestLeave(listHref)}>{t('samples.settings.cancel')}</Button>
        <Button disabled={saving.isLoading || draftOpen || !dirty} onClick={() => void persist()}>{t('samples.settings.save')}</Button>
      </div>
    </WorkPage>
    <SampleFieldEditorDialog
      open={fieldFormOpen}
      organizationId={organizationId}
      config={config}
      existing={editing}
      allowVisibility={visibleSection === 'view'}
      onOpenChange={open => { setFieldFormOpen(open); if (!open) setEditing(undefined) }}
      onSave={applyField}
    />
    <AlertDialog open={confirmDiscard} onOpenChange={open => { if (!open) { setConfirmDiscard(false); setPendingLeave(null) } }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('samples.settings.discard-title')}</AlertDialogTitle>
          <AlertDialogDescription>{t('samples.settings.discard-lead')}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('samples.settings.continue-editing')}</AlertDialogCancel>
          <Button type="button" variant="destructive" onClick={() => {
            const next = pendingLeave ?? listHref
            setConfirmDiscard(false)
            setPendingLeave(null)
            navigate(next)
          }}>{t('samples.settings.discard')}</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </>
}
