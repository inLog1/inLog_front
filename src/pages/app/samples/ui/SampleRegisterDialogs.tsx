import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FileSpreadsheet, PenLine } from 'lucide-react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useUnsavedSource } from '../../../../shared/session/unsaved-work'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../../../shared/ui/alert-dialog'
import { Button } from '../../../../shared/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../../../../shared/ui/dialog'
import { useLeaveGuard } from '../../forms/model/use-leave-guard'
import { useGetSampleRegistryConfigQuery } from '../../../../entities/sample/model/sampleApi'
import { useHasOrganizationGrant } from '../../../../features/org-project-selector/model/useWorkspaceSection'
import { useWorkspaceHref } from '../../../../features/org-project-selector/model/useEnsureOrgProjectParams'
import { routes } from '../../../../shared/lib/routes'
import { RegistrationForm } from './RegistrationForm'
import { SampleBatchImport } from './SampleBatchImport'

type RegisterStep = 'closed' | 'choose' | 'manual' | 'import'

export function SampleRegisterDialogs({
  organizationId,
  urlOrganizationId,
  parentId,
  step,
  onStepChange,
}: {
  organizationId: number
  urlOrganizationId: number
  parentId?: string | null
  step: RegisterStep
  onStepChange: (step: RegisterStep) => void
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const href = useWorkspaceHref()
  const [search, setSearch] = useSearchParams()
  const parent = parentId ?? search.get('parent')
  const subsampleMode = Boolean(parent?.trim())
  const [dirty, setDirty] = useState(false)
  const [localLeave, setLocalLeave] = useState<'choose' | 'close' | 'settings' | null>(null)
  const ignoreDirty = useRef(false)
  const switched = organizationId !== urlOrganizationId
  const activeOrg = dirty ? organizationId : urlOrganizationId
  const registry = useGetSampleRegistryConfigQuery(activeOrg, { skip: step !== 'manual', refetchOnMountOrArgChange: true })
  const canConfigure = useHasOrganizationGrant('constructor.schema', 'update', activeOrg)
  const leave = useLeaveGuard(dirty && (step === 'manual' || step === 'import'))
  const reportDirty = useCallback((value: boolean) => {
    if (ignoreDirty.current) return
    setDirty(value)
  }, [])
  useUnsavedSource('sample-registration', dirty && (step === 'manual' || step === 'import'))
  useEffect(() => {
    ignoreDirty.current = false
  }, [organizationId, step])

  function restoreOrg() {
    setSearch((prev) => {
      const next = new URLSearchParams(prev)
      next.set('org', String(organizationId))
      next.delete('project')
      return next
    }, { replace: true })
  }

  function discardOrg() {
    ignoreDirty.current = true
    setDirty(false)
    onStepChange('closed')
  }

  function closeAll() {
    ignoreDirty.current = true
    setDirty(false)
    setLocalLeave(null)
    onStepChange('closed')
  }

  function discardLeave() {
    ignoreDirty.current = true
    setDirty(false)
    const url = leave.nextUrl
    const local = localLeave
    leave.dismiss()
    setLocalLeave(null)
    if (url) navigate(url)
    else if (local === 'choose') onStepChange('choose')
    else if (local === 'settings') {
      closeAll()
      navigate(href(routes.samples.settings(), 'organization'))
    }
    else closeAll()
  }

  function ask(action: 'choose' | 'close' | 'settings') {
    if (!dirty || (step !== 'manual' && step !== 'import')) {
      if (action === 'choose') onStepChange('choose')
      else if (action === 'settings') navigate(href(routes.samples.settings(), 'organization'))
      else closeAll()
      return
    }
    setLocalLeave(action)
  }

  return (
    <>
      <Dialog open={step === 'choose'} onOpenChange={(next) => { if (!next) onStepChange('closed') }}>
        <DialogContent className="flex w-[min(640px,calc(100%-1.5rem))] max-w-[640px] flex-col gap-0 overflow-hidden p-0">
          <DialogHeader className="shrink-0 space-y-1 border-b border-border px-6 py-4 pr-12 text-left">
            <DialogTitle>{t('samples.registration.title')}</DialogTitle>
            <DialogDescription>{t('samples.registration.lead')}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 p-6 sm:grid-cols-2">
            <Button type="button" variant="outline" className="h-auto justify-start gap-3 whitespace-normal p-5 text-left" onClick={() => onStepChange('manual')}>
              <PenLine aria-hidden />
              <span>
                <span className="block font-semibold">{t('samples.registration.manual.title')}</span>
                <span className="mt-1 block text-xs font-normal text-muted-foreground">{t('samples.registration.manual.lead')}</span>
              </span>
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-auto justify-start gap-3 whitespace-normal p-5 text-left"
              onClick={() => onStepChange('import')}
            >
              <FileSpreadsheet aria-hidden />
              <span>
                <span className="block font-semibold">{t('samples.registration.import.title')}</span>
                <span className="mt-1 block text-xs font-normal text-muted-foreground">{t('samples.registration.import.lead')}</span>
              </span>
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={step === 'manual'} onOpenChange={(next) => { if (!next) ask('close') }}>
        <DialogContent className="flex h-[min(90vh,920px)] w-[min(1040px,calc(100%-1.5rem))] max-w-[1040px] flex-col gap-0 overflow-hidden p-0 sm:rounded-lg">
          <DialogHeader className="shrink-0 space-y-1 border-b border-border px-6 py-4 pr-12 text-left">
            <DialogTitle>{t(subsampleMode ? 'samples.registration.subsample-title' : 'samples.registration.manual.title')}</DialogTitle>
            <DialogDescription className="sr-only">{t(subsampleMode ? 'samples.registration.inherited-origin' : 'samples.registration.lead')}</DialogDescription>
          </DialogHeader>
          {step === 'manual' ? (
            !registry.currentData ? (
              <div className="px-6 py-5">
                <p role="status" className="text-sm text-muted-foreground">{registry.isError ? t('samples.settings.load-error') : t('samples.constructor-fill.loading')}</p>
                {registry.isError ? <Button type="button" className="mt-3" onClick={() => void registry.refetch()}>{t('samples.retry')}</Button> : null}
              </div>
            ) : (
            <RegistrationForm
              key={`${activeOrg}:${parent ?? ''}`}
              organizationId={activeOrg}
              parentId={parent}
              suspended={switched && dirty}
              onDirty={reportDirty}
              onBack={() => ask('choose')}
              onCancel={() => ask('close')}
              onFinish={closeAll}
              onOpenSettings={canConfigure ? () => ask('settings') : undefined}
            />
            )
          ) : null}
        </DialogContent>
      </Dialog>
      <Dialog open={step === 'import'} onOpenChange={(next) => { if (!next) ask('close') }}>
        <DialogContent className="flex h-[min(90vh,920px)] w-[min(1040px,calc(100%-1.5rem))] max-w-[1040px] flex-col gap-0 overflow-hidden p-0 sm:rounded-lg">
          <DialogHeader className="shrink-0 space-y-1 border-b border-border px-6 py-4 pr-12 text-left">
            <DialogTitle>{t('samples.registration.import.title')}</DialogTitle>
            <DialogDescription className="sr-only">{t('samples.registration.import.lead')}</DialogDescription>
          </DialogHeader>
          {step === 'import' ? (
            <SampleBatchImport
              key={activeOrg}
              organizationId={activeOrg}
              onDirty={reportDirty}
              onBack={() => ask('choose')}
              onCancel={() => ask('close')}
              onFinish={closeAll}
            />
          ) : null}
        </DialogContent>
      </Dialog>
      <AlertDialog open={leave.nextUrl != null || localLeave != null}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('samples.registration.leave-title')}</AlertDialogTitle>
            <AlertDialogDescription>{t('samples.registration.leave-body')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button type="button" variant="outline" onClick={() => { leave.dismiss(); setLocalLeave(null) }}>{t('samples.registration.leave-stay')}</Button>
            <Button type="button" variant="outline" onClick={discardLeave}>{t('samples.registration.leave-discard')}</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={switched && dirty && leave.nextUrl == null && localLeave == null}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('samples.registration.org-title')}</AlertDialogTitle>
            <AlertDialogDescription>{t('samples.registration.org-body')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button type="button" variant="outline" onClick={restoreOrg}>{t('samples.registration.leave-stay')}</Button>
            <Button type="button" variant="outline" onClick={discardOrg}>{t('samples.registration.leave-discard')}</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

export type { RegisterStep }
