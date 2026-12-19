import { createPortal } from 'react-dom'
import { SamplePhotoPanel } from './SamplePhotoPanel'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { useUpdateSampleSchemaMutation, type Sample } from '../../../../entities/sample'
import { Button } from '../../../../shared/ui/button'
import { sampleFailureCode } from '../model/display'
import { initialSchemaValues, schemaCustomValues, schemaRequiredSystemFields, schemaSystemValues, validateSampleSchema, type SampleSchemaValues } from '../model/sample-schema'
import { useSampleFieldDocuments } from '../model/useSampleFieldDocuments'
import { useSampleSchema } from '../model/useSampleSchema'
import { SampleSchemaFields } from './SampleSchemaFields'

export function SampleSchemaCard({ sample, organizationId, editable, photoTarget }: { sample: Sample; organizationId: number; editable: boolean; photoTarget?: HTMLElement | null }) {
  const config = useSampleSchema(organizationId)
  const sampleRef = useRef(sample)
  sampleRef.current = sample
  const dirtyFields = useRef(new Set<string>())
  const [values, setValues] = useState<SampleSchemaValues>(() => ({ ...initialSchemaValues(sample, sample.customValues ?? {}), photo: sample.photo ?? '' }))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const saving = useRef(false)
  const [updateSample] = useUpdateSampleSchemaMutation()
  const documents = useSampleFieldDocuments(organizationId, config.fields, sample.id)
  const effectiveValues = documents.values(values)
  useEffect(() => setErrors({}), [config])
  const signature = JSON.stringify(sample)
  useEffect(() => {
    const refresh = () => {
      const current = sampleRef.current
      const fresh = { ...initialSchemaValues(current, current.customValues ?? {}), photo: current.photo ?? '' }
      setValues(previous => ({ ...fresh, ...Object.fromEntries([...dirtyFields.current].map(id => [id, previous[id] ?? ''])) }))
    }
    refresh()
  }, [signature])

  function edit(id: string, value: string) { dirtyFields.current.add(id); setValues(current => ({ ...current, [id]: value })); setErrors({}) }
  async function save(event: FormEvent) {
    event.preventDefault()
    if (saving.current || !editable || documents.loading || documents.error) return
    const issues = validateSampleSchema(config, effectiveValues)
    setErrors(issues)
    if (Object.keys(issues).length) { document.getElementById(`sample-schema-${Object.keys(issues)[0]}`)?.focus(); return }
    if (!dirtyFields.current.size && !documents.changed) { toast.info('Изменений нет'); return }
    saving.current = true; setBusy(true)
    try {
      const patch = schemaSystemValues(config, values, Boolean(sample.parentId))
      const result = await updateSample({ organizationId, sampleId: sample.id, values: patch, customValues: schemaCustomValues(config, effectiveValues), ...(dirtyFields.current.has('photo') ? { photo: values.photo ?? '', previousPhoto: sample.photo ?? '' } : {}), requiredFields: schemaRequiredSystemFields(config, effectiveValues), documentFields: documents.uploads, removeDocumentIds: documents.draft.removed }).unwrap()
      documents.reset()
      setValues(current => ({ ...current, ...result.sample.documentFieldValues }))
      dirtyFields.current.clear()
      void documents.refresh().catch(() => toast.error('Изменения сохранены, но список файлов не обновился. Нажмите «Повторить» у поля документа.'))
      toast.success('Изменения сохранены')
    } catch (error) {
      const field = error && typeof error === 'object' && 'data' in error && error.data && typeof error.data === 'object' && 'field' in error.data ? String(error.data.field) : ''
      if (field) setErrors({ [field]: 'Проверьте значение поля' })
      toast.error(sampleFailureCode(error) === 'forbidden' ? 'Недостаточно прав для изменения пробы' : 'Не удалось сохранить изменения. Повторите попытку.')
    } finally { saving.current = false; setBusy(false) }
  }
  return <form noValidate onSubmit={event => void save(event)} aria-busy={busy} className="space-y-4">
    <SampleSchemaFields config={config} values={values} errors={errors} documents={documents} sampleId={sample.id} organizationId={organizationId} editable={editable && !busy} compact omitPhoto={Boolean(photoTarget)} inherited={Boolean(sample.parentId)} onChange={edit} />
    {photoTarget && createPortal(<SamplePhotoPanel value={values.photo ?? ''} editable={editable && !busy} onChange={value => edit('photo', value)} />, photoTarget)}
    {editable ? <div className="flex items-center gap-3"><Button type="submit" disabled={busy || documents.loading || documents.error}>{busy ? 'Сохранение…' : 'Сохранить изменения'}</Button><p className="text-xs text-muted-foreground">Изменения применяются ко всей карточке.</p></div> : null}
  </form>
}
