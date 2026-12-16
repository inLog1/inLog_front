import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Library, Loader2, Save } from 'lucide-react'
import { toast } from 'sonner'
import {
  useDeleteConstructorTemplateMutation,
  useGetConstructorTemplatesQuery,
  useMigrateConstructorDropdownsMutation,
  useSaveConstructorTemplateMutation,
} from '../../../../entities/admin/model/adminSlice'
import { OIL_GAS_CORE_LAB_ID } from '../../../../entities/admin/model/constructor-lab-template'
import { errorsHandler } from '../../../../shared/lib/errors-handler'
import { Button } from '../../../../shared/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../../../shared/ui/dialog'
import { Input } from '../../../../shared/ui/input'
import { Label } from '../../../../shared/ui/label'
import { Textarea } from '../../../../shared/ui/textarea'
import { useOrganizationTemplateApply, type ApplyOrganizationChoice } from './use-apply-organization-template'
import { getApiMode } from '../../../../shared/config/runtime'
import { ConstructorSchemaExport } from './ConstructorSchemaExport'
import { ConstructorTemplatePreview } from './ConstructorTemplatePreview'

function RequiredMark() {
  const { t } = useTranslation()
  return (
    <>
      <span className="text-destructive" aria-hidden="true"> *</span>
      <span className="sr-only"> {t('db-constructor.required')}</span>
    </>
  )
}

function focusField(form: HTMLFormElement | null, fieldId: string) {
  const shell = form?.querySelector(`[data-field="${fieldId}"]`)
  const control = shell?.querySelector('input, textarea, button, select')
  if (shell instanceof HTMLElement) shell.scrollIntoView({ behavior: 'smooth', block: 'center' })
  if (control instanceof HTMLElement) control.focus()
}

export function ConstructorTemplateActions({
  organizationId,
  organizationName,
  organizations,
  onSelectOrganization,
  hasStructure,
  canDelete,
  onChanged,
}: {
  organizationId: number | null
  organizationName: string
  organizations: readonly ApplyOrganizationChoice[]
  onSelectOrganization: (organizationId: number) => void
  hasStructure: boolean
  canDelete: boolean
  onChanged?: () => void
}) {
  const { t } = useTranslation()
  const templates = useGetConstructorTemplatesQuery(
    { organizationId: organizationId ?? 0 },
    { skip: organizationId == null },
  )
  const [saveTemplate] = useSaveConstructorTemplateMutation()
  const [removeTemplate] = useDeleteConstructorTemplateMutation()
  const [migrate] = useMigrateConstructorDropdownsMutation()
  const [libraryOpen, setLibraryOpen] = useState(false)
  const [saveOpen, setSaveOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [industry, setIndustry] = useState('')
  const [description, setDescription] = useState('')
  const [errors, setErrors] = useState<{ title?: string; industry?: string }>({})
  const [pending, setPending] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const apply = useOrganizationTemplateApply({
    organizationId,
    organizationName,
    organizations,
    onSelectOrganization,
    hasStructure,
    onChanged,
  })
  const busy = pending || apply.pending

  const run = async (action: () => Promise<unknown>) => {
    if (busy) return false
    setPending(true)
    try {
      await action()
      onChanged?.()
      return true
    } catch (error) {
      errorsHandler(error, t)
      return false
    } finally {
      setPending(false)
    }
  }

  const cards = templates.data?.templates ?? []
  const selected = cards.find((template) => template.id === selectedId) ?? null

  return (
    <>
      <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => setLibraryOpen(true)}>
        <Library className="h-4 w-4" aria-hidden />
        {t('db-constructor.templates')}
      </Button>
      <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => setSaveOpen(true)}>
        <Save className="h-4 w-4" aria-hidden />
        {t('db-constructor.save-template')}
      </Button>
      {getApiMode() === 'mock' && organizationId != null && <ConstructorSchemaExport organizationId={organizationId} />}

      <Dialog open={libraryOpen} onOpenChange={setLibraryOpen}>
        <DialogContent className="max-h-[90vh] max-w-5xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t('db-constructor.templates')}</DialogTitle>
            <DialogDescription>{t('db-constructor.templates-lead')}</DialogDescription>
          </DialogHeader>
          {cards.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('db-constructor.templates-empty')}</p>
          ) : (
            <ul className="max-h-80 space-y-2 overflow-auto">
              {cards.map((template) => (
                <li key={template.id} className={`rounded-lg border p-3 ${selectedId === template.id ? 'border-primary bg-primary/5' : 'border-border'}`}>
                  <div className="flex items-start justify-between gap-3">
                    <label className="flex min-w-0 cursor-pointer items-start gap-3">
                      <input
                        type="radio"
                        name="constructor-template-apply"
                        className="mt-1 accent-primary"
                        checked={selectedId === template.id}
                        onChange={() => setSelectedId(template.id)}
                      />
                      <span className="min-w-0 space-y-1">
                        <span className="block text-xs text-muted-foreground">{template.industry}</span>
                        <span className="block text-sm font-medium">{template.title}</span>
                        {template.description ? <span className="block text-sm text-muted-foreground">{template.description}</span> : null}
                        <span className="block text-xs text-muted-foreground">
                          {template.system ? t('db-constructor.ready-template') : t('db-constructor.org-template')}
                        </span>
                      </span>
                    </label>
                    {canDelete && !template.system && template.id !== OIL_GAS_CORE_LAB_ID && organizationId != null ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() => { void run(() => removeTemplate({ organizationId, templateId: template.id }).unwrap()) }}
                      >
                        {t('db-constructor.delete-template')}
                      </Button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {selected && <ConstructorTemplatePreview organizationId={organizationId} templateId={selected.id} />}
          <DialogFooter>
            <Button
              type="button"
              disabled={busy || !selected}
              aria-busy={apply.pending}
              onClick={() => {
                if (!selected) return
                apply.requestApply({ id: selected.id, title: selected.title })
              }}
            >
              {apply.pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
              {t('db-constructor.apply-to-organization')}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => {
                if (organizationId == null) return
                void run(async () => {
                  const result = await migrate({ organizationId }).unwrap()
                  toast.success(t('db-constructor.migrate-done', { count: result.migrated }))
                })
              }}
            >
              {t('db-constructor.migrate-lists')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={saveOpen}
        onOpenChange={(open) => {
          setSaveOpen(open)
          if (!open) {
            setErrors({})
          }
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{t('db-constructor.save-template')}</DialogTitle>
            <DialogDescription>{t('db-constructor.save-template-lead')}</DialogDescription>
          </DialogHeader>
          <form
            ref={formRef}
            className="grid gap-3"
            onSubmit={(event) => {
              event.preventDefault()
              const next = {
                title: title.trim() ? undefined : t('db-constructor.required'),
                industry: industry.trim() ? undefined : t('db-constructor.required'),
              }
              setErrors(next)
              const first = next.title ? 'constructor-template-title-error' : next.industry ? 'constructor-template-industry-error' : null
              if (first) {
                focusField(formRef.current, first)
                return
              }
              if (organizationId == null) return
              void run(async () => {
                await saveTemplate({ organizationId, title: title.trim(), industry: industry.trim(), description: description.trim() }).unwrap()
                toast.success(t('db-constructor.template-saved'))
                setTitle('')
                setIndustry('')
                setDescription('')
                setSaveOpen(false)
              })
            }}
          >
            <div data-field="constructor-template-title-error" className="grid gap-1.5">
              <Label htmlFor="constructor-template-title">
                {t('db-constructor.template-title')}
                <RequiredMark />
              </Label>
              <Input
                id="constructor-template-title"
                value={title}
                aria-invalid={errors.title ? true : undefined}
                aria-describedby={errors.title ? 'constructor-template-title-error' : undefined}
                onChange={(event) => {
                  setTitle(event.target.value)
                  if (errors.title) setErrors((current) => ({ ...current, title: undefined }))
                }}
              />
              {errors.title ? <p id="constructor-template-title-error" className="text-sm text-destructive">{errors.title}</p> : null}
            </div>
            <div data-field="constructor-template-industry-error" className="grid gap-1.5">
              <Label htmlFor="constructor-template-industry">
                {t('db-constructor.template-industry')}
                <RequiredMark />
              </Label>
              <Input
                id="constructor-template-industry"
                value={industry}
                aria-invalid={errors.industry ? true : undefined}
                aria-describedby={errors.industry ? 'constructor-template-industry-error' : undefined}
                onChange={(event) => {
                  setIndustry(event.target.value)
                  if (errors.industry) setErrors((current) => ({ ...current, industry: undefined }))
                }}
              />
              {errors.industry ? <p id="constructor-template-industry-error" className="text-sm text-destructive">{errors.industry}</p> : null}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="constructor-template-description">{t('db-constructor.template-description')}</Label>
              <Textarea
                id="constructor-template-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setSaveOpen(false)}>
                {t('buttons.cancel')}
              </Button>
              <Button type="submit" disabled={busy}>
                {t('db-constructor.save-template')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {apply.dialogs}
    </>
  )
}
