import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import {
  useApplyConstructorTemplateMutation,
  useLazyGetConstructorTemplatesQuery,
} from '../../../../entities/admin/model/adminSlice'
import { Button } from '../../../../shared/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../../../shared/ui/dialog'
import { applyFailureMessage, nextApplyStep } from '../model/apply-organization-template'

export type ApplyOrganizationChoice = {
  id: number
  label: string
}

type TemplateTarget = {
  id: string
  title: string
}

type Replacement = {
  template: TemplateTarget
  organizationId: number
  organizationName: string
}

export function useOrganizationTemplateApply({
  organizationId,
  organizationName,
  organizations,
  onSelectOrganization,
  hasStructure,
  onChanged,
}: {
  organizationId: number | null
  organizationName: string
  organizations: readonly ApplyOrganizationChoice[]
  onSelectOrganization: (organizationId: number) => void
  hasStructure: boolean
  onChanged?: () => void
}) {
  const { t } = useTranslation()
  const [applyTemplate] = useApplyConstructorTemplateMutation()
  const [loadTemplates] = useLazyGetConstructorTemplatesQuery()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [choose, setChoose] = useState<TemplateTarget | null>(null)
  const [replacement, setReplacement] = useState<Replacement | null>(null)
  const busy = useRef(false)

  const runApply = async (template: TemplateTarget, targetOrganizationId: number, replacing: boolean) => {
    if (busy.current) return
    busy.current = true
    setPending(true)
    setError(null)
    const toastId = toast.loading(t('db-constructor.applying'))
    try {
      await applyTemplate({
        organizationId: targetOrganizationId,
        templateId: template.id,
        replace: replacing,
      }).unwrap()
      toast.success(t(replacing ? 'db-constructor.template-replaced' : 'db-constructor.template-applied'), { id: toastId })
      setReplacement(null)
      setChoose(null)
      onChanged?.()
    } catch (caught) {
      const message = applyFailureMessage(caught, t)
      setError(message)
      toast.error(message, { id: toastId })
    } finally {
      busy.current = false
      setPending(false)
    }
  }

  const requestApply = (template: TemplateTarget) => {
    if (busy.current || choose || replacement) return
    setError(null)
    const step = nextApplyStep({ organizationId, hasStructure })
    if (step === 'choose-organization') {
      setChoose(template)
      return
    }
    if (step === 'confirm-replace') {
      setReplacement({
        template,
        organizationId: organizationId as number,
        organizationName: organizationName.trim() || String(organizationId),
      })
      return
    }
    void runApply(template, organizationId as number, false)
  }

  const pickOrganization = async (choice: ApplyOrganizationChoice) => {
    const template = choose
    if (!template || busy.current) return
    busy.current = true
    setPending(true)
    setError(null)
    try {
      const listed = await loadTemplates({ organizationId: choice.id }, false).unwrap()
      onSelectOrganization(choice.id)
      setChoose(null)
      if (listed.hasStructure) {
        setReplacement({ template, organizationId: choice.id, organizationName: choice.label })
        return
      }
      busy.current = false
      setPending(false)
      await runApply(template, choice.id, false)
    } catch (caught) {
      const message = applyFailureMessage(caught, t)
      setError(message)
      toast.error(message)
    } finally {
      if (busy.current) {
        busy.current = false
        setPending(false)
      }
    }
  }

  const closeChoose = () => {
    if (pending) return
    setChoose(null)
    setError(null)
  }

  const closeReplacement = () => {
    if (pending) return
    setReplacement(null)
    setError(null)
  }

  const dialogs = (
    <>
      <Dialog open={choose != null} onOpenChange={(open) => { if (!open) closeChoose() }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{t('db-constructor.choose-organization-title')}</DialogTitle>
            <DialogDescription>{t('db-constructor.choose-organization-body')}</DialogDescription>
          </DialogHeader>
          {organizations.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('db-constructor.no-organizations')}</p>
          ) : (
            <ul className="max-h-80 space-y-2 overflow-auto">
              {organizations.map((choice) => (
                <li key={choice.id}>
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full justify-start"
                    disabled={pending}
                    onClick={() => { void pickOrganization(choice) }}
                  >
                    {choice.label}
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={pending} onClick={closeChoose}>
              {t('db-constructor.replace-cancel')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={replacement != null} onOpenChange={(open) => { if (!open) closeReplacement() }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{t('db-constructor.replace-structure-title')}</DialogTitle>
            <DialogDescription className="whitespace-pre-line">
              {replacement
                ? t('db-constructor.replace-structure-body', {
                  template: replacement.template.title,
                  organization: replacement.organizationName,
                })
                : null}
            </DialogDescription>
          </DialogHeader>
          {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={pending} onClick={closeReplacement}>
              {t('db-constructor.replace-cancel')}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={pending || replacement == null}
              aria-busy={pending}
              onClick={() => {
                if (!replacement) return
                void runApply(replacement.template, replacement.organizationId, true)
              }}
            >
              {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
              {t('db-constructor.replace-structure-confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )

  return { requestApply, pending, dialogs }
}
