import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { Settings } from 'lucide-react'
import { toast } from 'sonner'
import {
  personnelError,
  useGetEmployeesQuery,
  useGetPersonnelConfigQuery,
  useInitializePersonnelWorkspaceMutation,
} from '../../../entities/personnel'
import { hasUnsavedWork } from '../../../shared/session/unsaved-work'
import { sectionViewsOf } from '../../../entities/personnel/model/structure'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../../shared/ui/alert-dialog'
import { Button } from '../../../shared/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '../../../shared/ui/dialog'
import { PageState } from '../../../shared/ui/page'
import { TabButton } from '../../../shared/ui/tab-button'
import { AddEmployeeDialog } from './AddEmployeeDialog'
import { EditEmployeeDialog } from './EditEmployeeDialog'
import { PersonnelOrgStructure } from './PersonnelOrgStructure'
import { PersonnelConstructor } from './PersonnelConstructor'
import { PersonnelRegistry } from './PersonnelRegistry'

const VIEWS = ['registry', 'structure', 'schedules', 'admitted', 'courses', 'documents'] as const
type PersonnelView = (typeof VIEWS)[number]

export function PersonnelSection({ organizationId, organizationName }: { organizationId: number; organizationName: string }) {
  const { t } = useTranslation()
  const [search, setSearch] = useSearchParams()
  const requested = search.get('view')
  const view: PersonnelView = VIEWS.includes(requested as PersonnelView) ? requested as PersonnelView : 'registry'
  const employee = search.get('employee')
  const creating = employee === 'new'
  const [archived, setArchived] = useState(false)
  const [settings, setSettings] = useState(false)
  const [confirmClose, setConfirmClose] = useState(false)
  useEffect(() => { setSettings(false) }, [organizationId])
  const active = useGetEmployeesQuery({ organizationId, archived: false, q: '' })
  const archivedList = useGetEmployeesQuery({ organizationId, archived: true, q: '' }, { skip: !archived })
  const config = useGetPersonnelConfigQuery({ organizationId })
  const [initialize, initializeState] = useInitializePersonnelWorkspaceMutation()
  const orderedViews = config.data?.config
    ? sectionViewsOf(config.data.config).flatMap((item) => {
      if (!item.visible || !VIEWS.includes(item.key as PersonnelView)) return []
      return [{ key: item.key as PersonnelView, label: item.label }]
    })
    : VIEWS.map((key) => ({ key, label: t(`personnel.views.${key}`) }))
  const activeView = orderedViews.some((item) => item.key === view)
    ? view
    : (orderedViews.find((item) => item.key === 'registry')?.key ?? orderedViews[0]?.key ?? 'registry')
  useEffect(() => {
    if (!config.data?.config || activeView === view) return
    const params = new URLSearchParams(search)
    if (activeView === 'registry') params.delete('view')
    else params.set('view', activeView)
    setSearch(params, { replace: true })
  }, [activeView, config.data?.config, search, setSearch, view])

  const setView = (next: PersonnelView) => {
    const params = new URLSearchParams(search)
    if (next === 'registry') params.delete('view')
    else params.set('view', next)
    setSearch(params, { replace: true })
  }

  const openEmployee = (id: string | null) => {
    const next = new URLSearchParams(search)
    if (id) next.set('employee', id)
    else next.delete('employee')
    setSearch(next, { replace: true })
  }

  if (active.isLoading || config.isLoading) {
    return <PageState kind="loading" description={t('personnel.loading')} />
  }
  if (active.isError || (archived && archivedList.isError)) {
    const error = active.isError ? active.error : archivedList.error
    return <PageState kind="error" description={t(`personnel.errors.${personnelError(error).code}`, { defaultValue: t('personnel.errors.generic') })} />
  }
  const source = archived ? archivedList.data : active.data
  const permissions = source?.permissions ?? active.data?.permissions
  const rows = source?.employees ?? []
  const metricRows = active.data?.employees ?? []
  const registryLoading = archived && archivedList.isLoading
  const uninitialized = Boolean(active.data && !active.data.initialized)
  const canConfigure = Boolean(permissions?.structure || config.data?.canInitialize || config.data?.permissions?.structure)

  const openConstructor = async () => {
    if (!config.data?.config && config.data?.canInitialize) {
      try {
        await initialize({ organizationId }).unwrap()
      } catch (caught) {
        toast.error(t(`personnel.errors.${personnelError(caught).code}`, { defaultValue: t('personnel.errors.generic') }))
        return
      }
    }
    setSettings(true)
  }

  const requestClose = (open: boolean) => {
    if (open) {
      setSettings(true)
      return
    }
    if (hasUnsavedWork()) {
      setConfirmClose(true)
      return
    }
    setSettings(false)
  }

  return (
    <section className="min-w-0 space-y-4">
      <header className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">{t('nav.personnel')}</h1>
          {canConfigure ? (
            <Button type="button" variant="outline" disabled={initializeState.isLoading} onClick={() => void openConstructor()}>
              <Settings className="h-4 w-4" />
              {t('personnel.configure')}
            </Button>
          ) : null}
        </div>
        <nav className="-mx-1 flex gap-5 overflow-x-auto border-b border-border px-1" role="tablist" aria-label={t('nav.personnel')}>
          {orderedViews.map((item) => (
            <TabButton key={item.key} active={activeView === item.key} onClick={() => setView(item.key)}>
              <span className="whitespace-nowrap">{item.label}</span>
            </TabButton>
          ))}
        </nav>
      </header>
      {uninitialized ? <PageState kind="empty" description={t('personnel.missing')} /> : null}

      {activeView === 'registry' && !uninitialized && registryLoading ? <PageState kind="loading" description={t('personnel.loading')} /> : null}
      {activeView === 'registry' && !uninitialized && !registryLoading && permissions ? (
        <PersonnelRegistry
          organizationId={organizationId}
          rows={rows}
          metricRows={metricRows}
          fields={source?.fields ?? active.data?.fields ?? []}
          columns={source?.columns ?? active.data?.columns ?? []}
          options={config.data?.options}
          permissions={permissions}
          archived={archived}
          onArchivedChange={setArchived}
          onOpen={(id) => openEmployee(id)}
          onCreate={() => openEmployee('new')}
          onOpenSettings={() => setSettings(true)}
        />
      ) : null}
      {activeView === 'structure' ? <PersonnelOrgStructure organizationId={organizationId} organizationName={organizationName} /> : null}
      {activeView === 'schedules' ? <PageState kind="empty" title={t('personnel.views.schedules')} description={t('personnel.empty-tabs.schedules')} /> : null}
      {activeView === 'admitted' ? <PageState kind="empty" title={t('personnel.views.admitted')} description={t('personnel.empty-tabs.admitted')} /> : null}
      {activeView === 'courses' ? <PageState kind="empty" title={t('personnel.views.courses')} description={t('personnel.empty-tabs.courses')} /> : null}
      {activeView === 'documents' ? <PageState kind="empty" title={t('personnel.views.documents')} description={t('personnel.empty-tabs.documents')} /> : null}

      {permissions?.create ? (
        <AddEmployeeDialog
          open={creating}
          targets={[{ id: organizationId, name: organizationName }]}
          onOpenChange={(open) => { if (!open) openEmployee(null) }}
          onCreated={() => {
            openEmployee(null)
            toast.success(t('corporation.saved'))
          }}
        />
      ) : null}
      {employee && employee !== 'new' ? (
        <EditEmployeeDialog
          open
          organizationId={organizationId}
          organizationName={organizationName}
          employeeId={employee}
          onOpenChange={(open) => { if (!open) openEmployee(null) }}
          onSaved={() => {
            openEmployee(null)
            toast.success(t('corporation.saved'))
          }}
        />
      ) : null}
      <Dialog open={settings} onOpenChange={requestClose}>
        <DialogContent className="flex h-[min(920px,calc(100%-2rem))] max-h-[calc(100%-2rem)] w-[min(1200px,calc(100%-1.5rem))] max-w-none min-w-0 flex-col gap-0 overflow-hidden p-0">
          <DialogHeader className="shrink-0 border-b border-border px-6 py-4 pr-12">
            <DialogTitle>{t('personnel.configure')}</DialogTitle>
          </DialogHeader>
          {config.data?.config && config.data.permissions?.structure ? (
            <PersonnelConstructor organizationId={organizationId} data={config.data} onClose={() => setSettings(false)} />
          ) : (
            <p className="p-6 text-sm text-muted-foreground">{t('personnel.errors.forbidden')}</p>
          )}
        </DialogContent>
      </Dialog>
      <AlertDialog open={confirmClose} onOpenChange={setConfirmClose}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('personnel.constructor.discard-title')}</AlertDialogTitle>
            <AlertDialogDescription>{t('personnel.constructor.discard-body')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel type="button">{t('personnel.constructor.stay')}</AlertDialogCancel>
            <Button type="button" variant="destructive" onClick={() => { setConfirmClose(false); setSettings(false) }}>{t('personnel.constructor.discard')}</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )
}
