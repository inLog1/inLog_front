import { createPortal } from 'react-dom'
import { SamplePhotoPanel } from './SamplePhotoPanel'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { useUpdateSampleSchemaMutation, type Sample } from '../../../../entities/sample'
import { Button } from '../../../../shared/ui/button'
import { Input } from '../../../../shared/ui/input'
import { Label } from '../../../../shared/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../../../shared/ui/tabs'
import { sampleFailureCode } from '../model/display'
import { initialSchemaValues, sampleSchemaCardTabs, sampleSchemaTabForField, schemaCustomValues, schemaRequiredSystemFields, schemaSystemValues, validateSampleSchema, type SampleSchemaValues } from '../model/sample-schema'
import { useSampleFieldDocuments } from '../model/useSampleFieldDocuments'
import { useSampleSchema } from '../model/useSampleSchema'
import { SampleSchemaFields } from './SampleSchemaFields'

export function SampleSchemaCard({ sample, organizationId, editable, photoTarget }: { sample: Sample; organizationId: number; editable: boolean; photoTarget?: HTMLElement | null }) {
  const { t } = useTranslation()
  const config = useSampleSchema(organizationId)
  const sampleRef = useRef(sample)
  sampleRef.current = sample
  const dirtyFields = useRef(new Set<string>())
  const tabs = useMemo(() => sampleSchemaCardTabs(config), [config])
  const [activeTab, setActiveTab] = useState(tabs[0]?.id ?? '')
  const [values, setValues] = useState<SampleSchemaValues>(() => ({ ...initialSchemaValues(sample, sample.customValues ?? {}), photo: sample.photo ?? '', subsampleInterval: sample.subsampleInterval ?? '' }))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const saving = useRef(false)
  const [updateSample] = useUpdateSampleSchemaMutation()
  const documents = useSampleFieldDocuments(organizationId, config.fields, sample.id)
  const effectiveValues = documents.values(values)
  const visibleTab = tabs.some(tab => tab.id === activeTab) ? activeTab : (tabs[0]?.id ?? '')
  useEffect(() => setErrors({}), [config])
  const signature = JSON.stringify(sample)
  useEffect(() => {
    const refresh = () => {
      const current = sampleRef.current
      const fresh = { ...initialSchemaValues(current, current.customValues ?? {}), photo: current.photo ?? '', subsampleInterval: current.subsampleInterval ?? '' }
      setValues(previous => ({ ...fresh, ...Object.fromEntries([...dirtyFields.current].map(id => [id, previous[id] ?? ''])) }))
    }
    refresh()
  }, [signature])

  function edit(id: string, value: string) {
    setValues(current => {
      const previous = current[id] ?? ''
      if (!(previous && !previous.startsWith('@directory:') && value.startsWith('@directory:'))) dirtyFields.current.add(id)
      return { ...current, [id]: value }
    })
    setErrors({})
  }
  function revealField(fieldId: string) {
    const tab = sampleSchemaTabForField(config, fieldId)
    if (tab) setActiveTab(tab)
    window.setTimeout(() => {
      const target = document.querySelector<HTMLElement>(`[data-field="${CSS.escape(fieldId)}"]`)
      target?.scrollIntoView({ block: 'nearest' })
      document.getElementById('sample-schema-' + fieldId)?.focus()
    }, 0)
  }
  async function save(event: FormEvent) {
    event.preventDefault()
    if (saving.current || !editable || documents.loading || documents.error) return
    const issues = validateSampleSchema(config, effectiveValues)
    setErrors(issues)
    if (Object.keys(issues).length) { revealField(Object.keys(issues)[0]); return }
    if (!dirtyFields.current.size && !documents.changed) { toast.info('Изменений нет'); return }
    saving.current = true; setBusy(true)
    try {
      const patch = { ...schemaSystemValues(config, values, Boolean(sample.parentId)), ...(sample.parentId ? { subsampleInterval: values.subsampleInterval ?? '' } : {}) }
      const result = await updateSample({ organizationId, sampleId: sample.id, values: patch, customValues: schemaCustomValues(config, effectiveValues), ...(dirtyFields.current.has('photo') ? { photo: values.photo ?? '', previousPhoto: sample.photo ?? '' } : {}), requiredFields: schemaRequiredSystemFields(config, effectiveValues), documentFields: documents.uploads, removeDocumentIds: documents.draft.removed }).unwrap()
      documents.reset()
      setValues(current => ({ ...current, ...result.sample.documentFieldValues }))
      dirtyFields.current.clear()
      void documents.refresh().catch(() => toast.error('Изменения сохранены, но список файлов не обновился. Нажмите «Повторить» у поля документа.'))
      toast.success('Изменения сохранены')
    } catch (error) {
      const field = error && typeof error === 'object' && 'data' in error && error.data && typeof error.data === 'object' && 'field' in error.data ? String(error.data.field) : ''
      if (field) { setErrors({ [field]: 'Проверьте значение поля' }); revealField(field) }
      toast.error(sampleFailureCode(error) === 'forbidden' ? 'Недостаточно прав для изменения пробы' : 'Не удалось сохранить изменения. Повторите попытку.')
    } finally { saving.current = false; setBusy(false) }
  }
  return <form noValidate onSubmit={event => void save(event)} aria-busy={busy} className="space-y-4">
    <Tabs value={visibleTab} onValueChange={setActiveTab} className="min-w-0">
      <TabsList aria-label={t('samples.card-nav-label')} className="h-auto w-full justify-start gap-5 overflow-x-auto rounded-none border-b border-border bg-transparent p-0">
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
      {tabs.map(tab => (
        <TabsContent key={tab.id} value={tab.id} className="mt-4">
          <SampleSchemaFields config={config} values={values} errors={errors} documents={documents} sampleId={sample.id} organizationId={organizationId} editable={editable && !busy} compact omitPhoto={Boolean(photoTarget)} inherited={Boolean(sample.parentId)} tabs activeTab={tab.id} onChange={edit} />
          {sample.parentId && tab.id === (sampleSchemaCardTabs(config).find(item => item.id.includes('origin'))?.id ?? tabs[0]?.id) ? <div className="mt-4 min-w-0 space-y-1.5" data-field="subsampleInterval">
            <Label htmlFor="sample-schema-subsampleInterval">{t('samples.registration.fields.subsample-interval')}</Label>
            <Input id="sample-schema-subsampleInterval" value={values.subsampleInterval ?? ''} disabled={!editable || busy} className="bg-card" onChange={event => edit('subsampleInterval', event.target.value)} />
            <p className="text-xs text-muted-foreground">{t('samples.registration.fields.subsample-hint')}</p>
          </div> : null}
        </TabsContent>
      ))}
    </Tabs>
    {photoTarget && createPortal(<SamplePhotoPanel value={values.photo ?? ''} editable={editable && !busy} onChange={value => edit('photo', value)} />, photoTarget)}
    {editable ? <div className="flex items-center gap-3"><Button type="submit" disabled={busy || documents.loading || documents.error}>{busy ? 'Сохранение…' : 'Сохранить изменения'}</Button><p className="text-xs text-muted-foreground">Изменения применяются ко всей карточке.</p></div> : null}
  </form>
}
