import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import {
  useApplyConstructorTemplateMutation,
  useDeleteConstructorTemplateMutation,
  useGetConstructorTemplatesQuery,
  useInitializeEmptyConstructorMutation,
  useMigrateConstructorDropdownsMutation,
  useSaveConstructorTemplateMutation,
} from '../../../../entities/admin/model/adminSlice'
import { OIL_GAS_CORE_LAB_ID } from '../../../../entities/admin/model/constructor-lab-template'
import { errorsHandler } from '../../../../shared/lib/errors-handler'
import { Button } from '../../../../shared/ui/button'
import { Input } from '../../../../shared/ui/input'
import { Label } from '../../../../shared/ui/label'
import { Textarea } from '../../../../shared/ui/textarea'

export function ConstructorSetup({
  organizationId,
  canCreate,
  canDelete,
  hasStructure,
  onChanged,
}: {
  organizationId: number
  canCreate: boolean
  canDelete: boolean
  hasStructure: boolean
  onChanged?: () => void
}) {
  const { t } = useTranslation()
  const templates = useGetConstructorTemplatesQuery({ organizationId }, { skip: !canCreate && !hasStructure })
  const [applyTemplate] = useApplyConstructorTemplateMutation()
  const [initializeEmpty] = useInitializeEmptyConstructorMutation()
  const [saveTemplate] = useSaveConstructorTemplateMutation()
  const [removeTemplate] = useDeleteConstructorTemplateMutation()
  const [migrate] = useMigrateConstructorDropdownsMutation()
  const [title, setTitle] = useState('')
  const [industry, setIndustry] = useState('')
  const [description, setDescription] = useState('')
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [selected, setSelected] = useState<string>('')

  const run = async (action: () => Promise<unknown>) => {
    if (pending) return
    setPending(true)
    setMessage(null)
    try {
      await action()
      onChanged?.()
    } catch (error) {
      errorsHandler(error, t)
      setMessage(t('db-constructor.save-failed'))
    } finally {
      setPending(false)
    }
  }

  if (!hasStructure) {
    const cards = templates.data?.templates ?? []
    const chosen = cards.find((template) => template.id === selected)
    return (
      <div className="mx-auto flex max-w-4xl flex-col gap-6 p-6">
        <div className="space-y-2">
          <p className="text-sm font-medium text-primary">{t('db-constructor.setup-kicker')}</p>
          <h2 className="text-2xl font-semibold tracking-tight">{t('db-constructor.setup-heading')}</h2>
          <p className="max-w-2xl text-sm leading-6 text-muted-foreground">{t('db-constructor.setup-lead')}</p>
        </div>
        {canCreate ? (
          <>
            <fieldset disabled={pending} className="grid gap-3 md:grid-cols-2">
              <legend className="mb-3 text-sm font-semibold">{t('db-constructor.setup-choices')}</legend>
              {cards.map((template) => (
                <label key={template.id} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 ${selected === template.id ? 'border-primary bg-primary/5' : 'border-border'}`}>
                  <input type="radio" name="constructor-setup" className="mt-1 accent-primary" checked={selected === template.id} onChange={() => setSelected(template.id)} />
                  <span className="space-y-2">
                    <span className="block text-sm font-semibold">{template.industry}</span>
                    <span className="block text-sm font-medium">{template.title}</span>
                    {template.description && <span className="block text-sm leading-5 text-muted-foreground">{template.description}</span>}
                    <span className="block text-xs text-muted-foreground">{template.system ? t('db-constructor.ready-template') : t('db-constructor.org-template')}</span>
                    {selected === template.id && (template.directoryTitles?.length ?? 0) > 0 && (
                      <span className="block text-xs text-muted-foreground">
                        {t('db-constructor.directories-copied', { titles: template.directoryTitles?.join(', ') })}
                      </span>
                    )}
                    {canDelete && !template.system && template.id !== OIL_GAS_CORE_LAB_ID && (
                      <Button type="button" variant="outline" size="sm" disabled={pending} onClick={(event) => { event.preventDefault(); void run(() => removeTemplate({ organizationId, templateId: template.id }).unwrap()) }}>
                        {t('db-constructor.delete-template')}
                      </Button>
                    )}
                  </span>
                </label>
              ))}
              <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 ${selected === 'blank' ? 'border-primary bg-primary/5' : 'border-border'}`}>
                <input type="radio" name="constructor-setup" className="mt-1 accent-primary" checked={selected === 'blank'} onChange={() => setSelected('blank')} />
                <span className="space-y-2">
                  <span className="block text-sm font-semibold">{t('db-constructor.empty-structure')}</span>
                  <span className="block text-sm leading-5 text-muted-foreground">{t('db-constructor.empty-body')}</span>
                </span>
              </label>
            </fieldset>
            <div>
              <Button
                type="button"
                disabled={pending || selected === '' || (selected !== 'blank' && !chosen)}
                onClick={() => {
                  void run(() => selected === 'blank'
                    ? initializeEmpty({ organizationId }).unwrap()
                    : applyTemplate({ organizationId, templateId: selected }).unwrap())
                }}
              >
                {t('db-constructor.setup-continue')}
              </Button>
            </div>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">{t('admin-page.no-schema-create')}</p>
        )}
        {message && <p className="text-sm text-destructive" role="alert">{message}</p>}
      </div>
    )
  }

  if (!canCreate) return null

  return (
    <div className="mb-3 flex flex-col gap-2 rounded-lg border border-border p-3">
      <div className="grid gap-2">
        <Label htmlFor="template-title">{t('db-constructor.template-title')}</Label>
        <Input id="template-title" value={title} onChange={(event) => setTitle(event.target.value)} />
        <Label htmlFor="template-industry">{t('db-constructor.template-industry')}</Label>
        <Input id="template-industry" value={industry} onChange={(event) => setIndustry(event.target.value)} />
        <Label htmlFor="template-description">{t('db-constructor.template-description')}</Label>
        <Textarea id="template-description" value={description} onChange={(event) => setDescription(event.target.value)} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          disabled={pending}
          onClick={() => {
            void run(async () => {
              await saveTemplate({ organizationId, title, industry, description }).unwrap()
              toast.success(t('db-constructor.directory-created'))
              setTitle('')
              setIndustry('')
              setDescription('')
            })
          }}
        >
          {t('db-constructor.save-template')}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          onClick={() => {
            void run(async () => {
              const result = await migrate({ organizationId }).unwrap()
              toast.success(t('db-constructor.migrate-done', { count: result.migrated }))
            })
          }}
        >
          {t('db-constructor.migrate-lists')}
        </Button>
      </div>
      {message && <p className="text-sm text-destructive" role="alert">{message}</p>}
    </div>
  )
}
