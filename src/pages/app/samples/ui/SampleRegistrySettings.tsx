import { Plus, Settings2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '../../../../shared/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../../../shared/ui/dialog'
import { Input } from '../../../../shared/ui/input'
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '../../../../shared/ui/alert-dialog'
import { useUnsavedSource } from '../../../../shared/session/unsaved-work'
import { SampleFieldSourceForm } from './SampleFieldSourceForm'
import { RegistryColumnSettings } from './RegistryColumnSettings'
import { useGetSampleRegistryConfigQuery, useSaveSampleRegistryConfigMutation } from '../../../../entities/sample/model/sampleApi'
import { toast } from 'sonner'
import { ConstructorEntrySettings } from './ConstructorEntrySettings'
import { ConstructorRootSettings } from './ConstructorRootSettings'
import { SampleSchemaSettings } from './SampleSchemaSettings'
import { RegistrationStepsSettings } from './RegistrationStepsSettings'
import { CustomRegistrySectionSettings } from './CustomRegistrySectionSettings'
import { customSampleSections, type SampleRegistryConfig, type SampleRegistryField } from '../model/registry-config'
import { addCustomRegistrySection } from '../model/registry-custom-sections'

type BuiltinSection = 'fields' | 'view' | 'registration'
type SettingsSection = BuiltinSection | `custom:${string}`
type Props = { organizationId: number; open: boolean; onOpenChange: (open: boolean) => void; initialSection?: BuiltinSection }

function RequiredMark({ label }: { label: string }) {
  return <>
    <span className="text-destructive" aria-hidden="true">*</span>
    <span className="sr-only">{label}</span>
  </>
}

export function SampleRegistrySettings(props: Props) {
  const { t } = useTranslation()
  const query = useGetSampleRegistryConfigQuery(props.organizationId, {skip: !props.open, refetchOnMountOrArgChange: true})
  if (!props.open) return null
  if (!query.currentData) return <Dialog open={props.open} onOpenChange={props.onOpenChange}><DialogContent><DialogHeader><DialogTitle>{t('samples.settings.title')}</DialogTitle><DialogDescription>{query.isError ? t('samples.settings.load-error') : t('samples.settings.loading')}</DialogDescription></DialogHeader>{query.isError && <Button onClick={() => void query.refetch()}>{t('samples.retry')}</Button>}</DialogContent></Dialog>
  // Mount an independent draft on opening; refetches must not overwrite unsaved edits.
  return <SampleRegistrySettingsEditor key={props.organizationId} {...props} initialConfig={query.currentData}/>
}

function SampleRegistrySettingsEditor({ organizationId, open, onOpenChange, initialSection = 'fields', initialConfig }: Props & {initialConfig: SampleRegistryConfig}) {
  const { t } = useTranslation()
  const [save, saving] = useSaveSampleRegistryConfigMutation()
  const [config, setConfig] = useState<SampleRegistryConfig>(initialConfig)
  const [baseline] = useState(initialConfig)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const dirty = JSON.stringify(config) !== JSON.stringify(baseline)
  useUnsavedSource('sample-registry-settings', dirty)
  const [section, setSection] = useState<SettingsSection>(initialSection)
  const [editing, setEditing] = useState<SampleRegistryField | undefined>()
  const [fieldFormOpen, setFieldFormOpen] = useState(false)
  const [customDraftOpen, setCustomDraftOpen] = useState(false)
  const [addingSection, setAddingSection] = useState(false)
  const [newSection, setNewSection] = useState('')
  const fieldForm = useRef<HTMLDivElement>(null)
  const customSections = customSampleSections(config)
  const customSectionId = section.startsWith('custom:') ? section.slice('custom:'.length) : ''

  useEffect(() => {
    if (fieldFormOpen) fieldForm.current?.scrollIntoView({ block: 'nearest' })
  }, [fieldFormOpen, editing])
  const visibleSection = customSectionId && !customSections.some(item => item.id === customSectionId) ? 'fields' : section
  const visibleCustomSectionId = visibleSection.startsWith('custom:') ? visibleSection.slice('custom:'.length) : ''
  const update = setConfig
  const persist = async () => {
    const payload = {
      ...config,
      customSections: customSampleSections(config).map(item => ({
        ...item,
        label: item.label.trim() || t('samples.settings.new-section'),
        subsections: item.subsections.map(subsection => ({ ...subsection, label: subsection.label.trim() || t('samples.settings.new-subsection') })),
      })),
    }
    try { await save({organizationId, config: payload}).unwrap(); onOpenChange(false) } catch { toast.error(t('samples.settings.save-error')) }
  }
  const draftOpen = fieldFormOpen || customDraftOpen
  const requestClose = (next: boolean) => {
    if (next) return
    if (saving.isLoading) return
    if (dirty || draftOpen || addingSection) setConfirmDiscard(true)
    else onOpenChange(false)
  }
  return <><Dialog open={open} onOpenChange={requestClose}>
    <DialogContent className="flex h-[min(90dvh,52rem)] w-[calc(100%-1rem)] max-w-7xl flex-col gap-0 overflow-hidden p-0">
      <DialogHeader className="shrink-0 border-b border-border px-6 py-4 pr-10">
        <DialogTitle className="flex items-center gap-2"><Settings2 className="h-5 w-5" />{t('samples.settings.title')}</DialogTitle>
        <DialogDescription>{t('samples.settings.lead')}</DialogDescription>
      </DialogHeader>
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <nav className="flex shrink-0 flex-col gap-2 border-b border-border p-3 md:w-72 md:border-b-0 md:border-r" aria-label={t('samples.settings.nav')}>
          <div className="flex flex-wrap gap-1 md:flex-col md:flex-nowrap">
            <Button type="button" aria-current={visibleSection === 'fields' ? 'page' : undefined} variant={visibleSection === 'fields' ? 'secondary' : 'ghost'} className="h-auto min-h-9 justify-start whitespace-normal text-left" onClick={() => setSection('fields')}>{t('samples.settings.card')}<RequiredMark label={t('samples.settings.required-section')} /></Button>
            <Button type="button" aria-current={visibleSection === 'view' ? 'page' : undefined} variant={visibleSection === 'view' ? 'secondary' : 'ghost'} className="h-auto min-h-9 justify-start whitespace-normal text-left" onClick={() => setSection('view')}>{t('samples.settings.registry')}<RequiredMark label={t('samples.settings.required-section')} /></Button>
            <Button type="button" aria-current={visibleSection === 'registration' ? 'page' : undefined} variant={visibleSection === 'registration' ? 'secondary' : 'ghost'} className="h-auto min-h-9 justify-start whitespace-normal text-left" onClick={() => setSection('registration')}>{t('samples.settings.registration')}<RequiredMark label={t('samples.settings.required-section')} /></Button>
            {customSections.map(item => <Button key={item.id} type="button" aria-current={visibleSection === `custom:${item.id}` ? 'page' : undefined} variant={visibleSection === `custom:${item.id}` ? 'secondary' : 'ghost'} className="h-auto min-h-9 justify-start whitespace-normal text-left" onClick={() => setSection(`custom:${item.id}`)}>{item.label.trim() || t('samples.settings.new-section')}</Button>)}
          </div>
          {addingSection ? <div className="flex flex-col gap-2">
            <Input aria-label={t('samples.settings.new-section-name')} placeholder={t('samples.settings.new-section-name')} value={newSection} onChange={event => setNewSection(event.target.value)} />
            <div className="flex gap-2">
              <Button type="button" size="sm" disabled={!newSection.trim()} onClick={() => { const next = addCustomRegistrySection(config, newSection); const created = customSampleSections(next).at(-1); update(next); setNewSection(''); setAddingSection(false); if (created) setSection(`custom:${created.id}`) }}>{t('samples.settings.add-section')}</Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => { setAddingSection(false); setNewSection('') }}>{t('samples.settings.cancel')}</Button>
            </div>
          </div> : <Button type="button" size="sm" variant="outline" className="justify-start" onClick={() => setAddingSection(true)}><Plus className="mr-1.5 h-4 w-4" />{t('samples.settings.add-section')}</Button>}
        </nav>
        <div key={visibleSection} role="region" aria-label={t('samples.settings.content')} tabIndex={0} className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain p-4 md:p-5">
          {visibleCustomSectionId ? <CustomRegistrySectionSettings organizationId={organizationId} config={config} sectionId={visibleCustomSectionId} onChange={update} onDraftOpenChange={setCustomDraftOpen} onRemoved={() => setSection('fields')} /> : visibleSection === 'registration' ? <RegistrationStepsSettings config={config} onChange={update} /> : visibleSection === 'fields' ? <>
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-sm font-semibold">{t('samples.settings.card')}</h3><p className="mt-1 text-sm text-muted-foreground">{t('samples.settings.card-lead')}</p></div><Button type="button" size="sm" variant="outline" aria-expanded={fieldFormOpen} onClick={() => { setEditing(undefined); setFieldFormOpen(value => !value) }}><Plus className="mr-1.5 h-4 w-4" />{t('samples.settings.add-field')}</Button></div>
            {config.constructorEnabled && <ConstructorEntrySettings organizationId={organizationId} config={config} onChange={update} />}
            <ConstructorRootSettings organizationId={organizationId} config={config} onChange={update} />
            {fieldFormOpen && <div ref={fieldForm}><SampleFieldSourceForm config={config} key={editing?.id ?? 'new'} organizationId={organizationId} existing={editing} onCancel={() => { setEditing(undefined); setFieldFormOpen(false) }} onSave={field => { const current = config; const fields = editing ? current.fields.map(item => item.id === field.id ? field : item) : [...current.fields, field]; const constructorRootNodeId = fields.some(item => item.constructorRead && !item.archived) ? (field.constructorRead?.rootNodeId ?? current.constructorRootNodeId) : undefined; update({ ...current, fields, constructorRootNodeId }); setEditing(undefined); setFieldFormOpen(false) }} /></div>}
            <SampleSchemaSettings config={config} onChange={update} onEditSource={field => { setEditing(field); setFieldFormOpen(true) }} />
          </> : <RegistryColumnSettings organizationId={organizationId} config={config} onChange={update} />}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border p-4">
        {dirty ? <p role="status" className="mr-auto text-sm text-muted-foreground">{t('samples.settings.shared-save-hint')}</p> : null}
        <Button variant="outline" disabled={saving.isLoading} onClick={() => requestClose(false)}>{t('samples.settings.cancel')}</Button>
        <Button disabled={saving.isLoading || draftOpen} onClick={() => void persist()}>{t('samples.settings.save')}</Button>
      </div>
    </DialogContent>
  </Dialog>
  <AlertDialog open={confirmDiscard} onOpenChange={setConfirmDiscard}>
    <AlertDialogContent className="z-[70]">
      <AlertDialogHeader>
        <AlertDialogTitle>{t('samples.settings.discard-title')}</AlertDialogTitle>
        <AlertDialogDescription>{t('samples.settings.discard-lead')}</AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>{t('samples.settings.continue-editing')}</AlertDialogCancel>
        <Button type="button" variant="destructive" onClick={() => { setConfirmDiscard(false); onOpenChange(false) }}>{t('samples.settings.discard')}</Button>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog></>
}
