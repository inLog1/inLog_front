import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2 } from 'lucide-react'
import {
  useDeleteConstructorTemplateMutation,
  useGetConstructorTemplatesQuery,
  useInitializeEmptyConstructorMutation,
} from '../../../../entities/admin/model/adminSlice'
import { OIL_GAS_CORE_LAB_ID } from '../../../../entities/admin/model/constructor-lab-template'
import { errorsHandler } from '../../../../shared/lib/errors-handler'
import { Button } from '../../../../shared/ui/button'
import { useOrganizationTemplateApply, type ApplyOrganizationChoice } from './use-apply-organization-template'
import { ConstructorTemplatePreview } from './ConstructorTemplatePreview'

export function ConstructorSetup({
  organizationId,
  organizationName,
  organizations,
  onSelectOrganization,
  canCreate,
  canDelete,
  onChanged,
}: {
  organizationId: number | null
  organizationName: string
  organizations: readonly ApplyOrganizationChoice[]
  onSelectOrganization: (organizationId: number) => void
  canCreate: boolean
  canDelete: boolean
  onChanged?: () => void
}) {
  const { t } = useTranslation()
  const templates = useGetConstructorTemplatesQuery(
    { organizationId: organizationId ?? 0 },
    { skip: !canCreate || organizationId == null },
  )
  const [initializeEmpty] = useInitializeEmptyConstructorMutation()
  const [removeTemplate] = useDeleteConstructorTemplateMutation()
  const [pending, setPending] = useState(false)
  const apply = useOrganizationTemplateApply({
    organizationId,
    organizationName,
    organizations,
    onSelectOrganization,
    hasStructure: templates.data?.hasStructure === true,
    onChanged,
  })
  const busy = pending || apply.pending
  const [message, setMessage] = useState<string | null>(null)
  const [selected, setSelected] = useState<string>('')

  const run = async (action: () => Promise<unknown>) => {
    if (busy) return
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
            <fieldset disabled={busy} className="grid gap-3 md:grid-cols-2">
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
                    {canDelete && !template.system && template.id !== OIL_GAS_CORE_LAB_ID && organizationId != null && (
                      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={(event) => { event.preventDefault(); void run(() => removeTemplate({ organizationId, templateId: template.id }).unwrap()) }}>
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
            {chosen && <ConstructorTemplatePreview organizationId={organizationId} templateId={chosen.id} />}
            <div>
              <Button
                type="button"
                disabled={busy || organizationId == null || selected === '' || (selected !== 'blank' && !chosen)}
                aria-busy={apply.pending}
                onClick={() => {
                  if (organizationId == null) return
                  if (selected === 'blank') {
                    void run(() => initializeEmpty({ organizationId }).unwrap())
                    return
                  }
                  if (!chosen) return
                  apply.requestApply({ id: chosen.id, title: chosen.title })
                }}
              >
                {apply.pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
                {selected !== '' && selected !== 'blank'
                  ? t('db-constructor.apply-to-organization')
                  : t('db-constructor.setup-continue')}
              </Button>
            </div>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">{t('admin-page.no-schema-create')}</p>
        )}
        {message && <p className="text-sm text-destructive" role="alert">{message}</p>}
        {apply.dialogs}
      </div>
  )
}
