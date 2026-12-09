import { useEffect, useRef, useState } from 'react'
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
  DialogTitle,
} from '../../../shared/ui/dialog'
import { PageState } from '../../../shared/ui/page'
import { TabButton } from '../../../shared/ui/tab-button'
import { AddEmployeeDialog } from './AddEmployeeDialog'
import { EditEmployeeDialog } from './EditEmployeeDialog'
import { PersonnelOrgStructure } from './PersonnelOrgStructure'
import { defaultScheduleViews } from '../../../entities/personnel/model/system-records'
import { filterEnabled, resolvedTableConfig } from '../../../entities/personnel/model/table-config'
import { PersonnelConstructor } from './PersonnelConstructor'
import { PersonnelRegistry } from './PersonnelRegistry'
import { PersonnelAdmissions } from './records/PersonnelAdmissions'
import { PersonnelCourses } from './records/PersonnelCourses'
import { PersonnelDocuments } from './records/PersonnelDocuments'
import { PersonnelSchedules } from './records/PersonnelSchedules'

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
  const openerRef = useRef<HTMLButtonElement | null>(null)
  const settingsWasOpen = useRef(false)
  useEffect(() => { setSettings(false) }, [organizationId])
  useEffect(() => {
    if (settingsWasOpen.current && !settings) openerRef.current?.focus()
    settingsWasOpen.current = settings
  }, [settings])
  const active = useGetEmployeesQuery({ organizationId, archived: false, q: '' })
  const archivedList = useGetEmployeesQuery({ organizationId, archived: true, q: '' }, { skip: !archived })
  const config = useGetPersonnelConfigQuery({ organizationId })
  const [initialize, initializeState] = useInitializePersonnelWorkspaceMutation()
  const scheduleViews = config.data?.config?.scheduleViews?.length
    ? config.data.config.scheduleViews
    : defaultScheduleViews(organizationId)
  const orderedViews = config.data?.config
    ? sectionViewsOf(config.data.config).flatMap((item) => {
      if (!item.visible || !VIEWS.includes(item.key as PersonnelView)) return []
      if (item.key === 'schedules' && !scheduleViews.some((view) => view.visible)) return []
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

  const openEmployee = (id: string | null, tab?: string) => {
    const next = new URLSearchParams(search)
    if (id) next.set('employee', id)
    else next.delete('employee')
    if (id && tab) next.set('card', tab)
    else next.delete('card')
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

  const openConstructor = async (source: HTMLButtonElement | null) => {
    openerRef.current = source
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
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 border-b border-border">
        <nav className="-mx-1 flex shrink-0 gap-5 overflow-x-auto px-1" role="tablist" aria-label={t('nav.personnel')}>
          {orderedViews.map((item) => (
            <TabButton key={item.key} active={activeView === item.key} onClick={() => setView(item.key)}>
              <span className="whitespace-nowrap">{item.label}</span>
            </TabButton>
          ))}
        </nav>
        {canConfigure ? (
          <div className="ml-auto flex shrink-0 pb-2">
            <Button type="button" variant="outline" disabled={initializeState.isLoading} onClick={(event) => void openConstructor(event.currentTarget)}>
              <Settings className="h-4 w-4" />
              {t('personnel.configure')}
            </Button>
          </div>
        ) : null}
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
          enabledFilters={{
            search: filterEnabled(resolvedTableConfig(config.data?.config, 'registry'), 'search'),
            department: filterEnabled(resolvedTableConfig(config.data?.config, 'registry'), 'department'),
            position: filterEnabled(resolvedTableConfig(config.data?.config, 'registry'), 'position'),
            status: filterEnabled(resolvedTableConfig(config.data?.config, 'registry'), 'status'),
          }}
          onCreate={() => openEmployee('new')}
          onOpenSettings={(source) => { openerRef.current = source; setSettings(true) }}
        />
      ) : null}
      {activeView === 'structure' ? <PersonnelOrgStructure organizationId={organizationId} organizationName={organizationName} /> : null}
      {activeView === 'schedules' && !uninitialized ? <PersonnelSchedules organizationId={organizationId} onOpen={openEmployee} /> : null}
      {activeView === 'admitted' && !uninitialized ? <PersonnelAdmissions organizationId={organizationId} canUpdate={Boolean(permissions?.update)} onOpen={openEmployee} /> : null}
      {activeView === 'courses' && !uninitialized ? <PersonnelCourses organizationId={organizationId} canUpdate={Boolean(permissions?.update)} canArchive={Boolean(permissions?.archive)} onOpen={openEmployee} /> : null}
      {activeView === 'documents' && !uninitialized ? <PersonnelDocuments organizationId={organizationId} canUpdate={Boolean(permissions?.update)} canArchive={Boolean(permissions?.archive)} onOpen={openEmployee} /> : null}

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
          initialTabKey={search.get('card')}
          onOpenChange={(open) => { if (!open) openEmployee(null) }}
          onSaved={() => {
            openEmployee(null)
            toast.success(t('corporation.saved'))
          }}
        />
      ) : null}
      <Dialog open={settings} onOpenChange={requestClose}>
        <DialogContent className="flex h-[90vh] max-h-[90vh] w-[min(1440px,96vw)] max-w-[min(1440px,96vw)] min-w-0 flex-col gap-0 overflow-hidden p-0 sm:rounded-lg [&>button]:hidden">
          {config.data?.config && config.data.permissions?.structure ? (
            <PersonnelConstructor
              organizationId={organizationId}
              organizationName={organizationName}
              data={config.data}
              onCancel={() => requestClose(false)}
              onSaved={() => setSettings(false)}
            />
          ) : (
            <div className="p-6">
              <DialogTitle>{t('personnel.configure')}</DialogTitle>
              <p className="mt-3 text-sm text-muted-foreground">{t('personnel.errors.forbidden')}</p>
            </div>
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
