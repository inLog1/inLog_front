import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertCircle, CheckCircle2, Loader2, Settings, UserRound, Table2, PanelTop, X } from 'lucide-react'
import { personnelError, useGetEmployeesQuery, useUpdatePersonnelConfigMutation, type PersonnelConfigResponse } from '../../../entities/personnel'
import { canEditField, hiddenTabLabels, projectForViewer } from '../../../entities/personnel/model/projection'
import { inheritAccess } from '../../../entities/personnel/model/access'
import type { PersonnelConfig } from '../../../entities/personnel/model/types'
import { setUnsavedSource, useUnsavedSource } from '../../../shared/session/unsaved-work'
import { cn } from '../../../shared/lib/utils'
import { Button } from '../../../shared/ui/button'
import { DialogDescription, DialogTitle } from '../../../shared/ui/dialog'
import { draftFrom, emptyLabel, type ConstructorDraft } from '../model/constructor-draft'
import { PersonnelSchemaPreview } from './EmployeeForm'
import { RegistryColumnPreview } from './PersonnelRegistry'
import { TabButton } from '../../../shared/ui/tab-button'
import { accessAllows } from '../../../entities/personnel/model/access'
import type { PersonnelTableId } from '../../../entities/personnel/model/table-config'
import { visibleColumns } from '../../../entities/personnel/model/table-config'
import { CardEditor } from './constructor/CardEditor'
import { SectionNavEditor } from './constructor/SectionNavEditor'
import { TablesEditor } from './constructor/TablesEditor'
import { controlClass } from './constructor/controls'

type Area = 'card' | 'tables' | 'navigation'

export function PersonnelConstructor({
  organizationId,
  organizationName,
  data,
  onCancel,
  onSaved,
}: {
  organizationId: number
  organizationName: string
  data: PersonnelConfigResponse
  onCancel: () => void
  onSaved: () => void
}) {
  const { t } = useTranslation()
  const config = data.config
  const initial = useMemo(() => (config ? draftFrom(config) : null), [config])
  const [draft, setDraft] = useState<ConstructorDraft | null>(initial)
  const [area, setArea] = useState<Area>('card')
  const [tableId, setTableId] = useState<PersonnelTableId>('registry')
  const [previewing, setPreviewing] = useState(false)
  const [previewRoleId, setPreviewRoleId] = useState('')
  const [error, setError] = useState('')
  const occupied = useMemo(() => new Set(data.occupiedFieldIds ?? []), [data.occupiedFieldIds])
  const [save, saveState] = useUpdatePersonnelConfigMutation()
  const employees = useGetEmployeesQuery({ organizationId, archived: false, q: '' })
  const dirty = initial != null && draft != null && JSON.stringify(draft) !== JSON.stringify(initial)
  useUnsavedSource('personnel-constructor', dirty)
  if (!config || !draft || !initial) return <p className="p-6 text-sm text-muted-foreground">{t('personnel.missing')}</p>

  const persist = async () => {
    if (emptyLabel(draft)) {
      setError(t('personnel.constructor.empty-label'))
      return
    }
    setError('')
    try {
      await save({
        organizationId,
        expectedRevision: config.revision,
        tabs: draft.tabs.map((tab) => ({
          id: tab.id,
          label: tab.label,
          order: tab.order,
          visible: tab.visible !== false,
          archived: tab.archived === true,
          access: tab.access ?? inheritAccess(),
          builtinKey: tab.builtinKey ?? null,
        })),
        blocks: draft.blocks.map((block) => ({
          id: block.id,
          tabId: block.tabId,
          label: block.label,
          kind: block.kind,
          order: block.order,
          visible: block.visible,
          archived: block.archived,
          access: block.access ?? inheritAccess(),
        })),
        fields: draft.fields.map((field) => ({
          id: field.id,
          label: field.label,
          tabId: field.tabId,
          blockId: field.blockId ?? null,
          group: field.group,
          type: field.type,
          directoryKey: field.directoryKey,
          required: field.required,
          visible: field.visible,
          archived: field.archived,
          order: field.order,
          constraints: field.constraints ?? null,
          access: field.access ?? inheritAccess(),
          origin: field.origin ?? { type: 'custom' },
        })),
        columns: draft.columns,
        sectionViews: draft.sectionViews.map((view) => ({
          id: view.id,
          label: view.label,
          order: view.order,
          visible: view.visible,
        })),
        tableConfigs: draft.tableConfigs,
        scheduleViews: draft.scheduleViews.map((view) => ({
          id: view.id,
          label: view.label,
          order: view.order,
          visible: view.visible,
          access: view.access ?? inheritAccess(),
        })),
      }).unwrap()
      setUnsavedSource('personnel-constructor', false)
      onSaved()
    } catch (caught) {
      setError(t(`personnel.errors.${personnelError(caught).code}`, { defaultValue: t('personnel.errors.generic') }))
    }
  }

  const previewConfig: PersonnelConfig = {
    ...config,
    tabs: draft.tabs,
    blocks: draft.blocks,
    fields: draft.fields,
    columns: draft.columns,
    sectionViews: draft.sectionViews,
    tableConfigs: draft.tableConfigs,
    scheduleViews: draft.scheduleViews,
  }
  const previewRole = (data.accessRoles ?? []).find((role) => role.id === previewRoleId) ?? null
  const roleViewer = previewRole ? { roleIds: [previewRole.id], superadmin: false } : null
  const projected = roleViewer ? projectForViewer(previewConfig, roleViewer) : previewConfig
  const summary = previewRole && roleViewer ? {
    closed: previewRole.personnel?.read !== true,
    registry: previewRole.personnel?.read === true,
    hiddenTabs: hiddenTabLabels(previewConfig, roleViewer),
    marks: Object.fromEntries(projected.fields.map((field) => [
      field.id,
      previewRole.personnel?.update === true && canEditField(projected, field, roleViewer) ? 'edit' as const : 'view' as const,
    ])),
  } : null
  const saving = saveState.isLoading
  const status = saving
    ? t('personnel.constructor.saving')
    : error
      ? t('personnel.constructor.save-failed')
      : dirty
        ? t('personnel.constructor.dirty')
        : t('personnel.constructor.clean')

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col" data-testid="personnel-constructor">
      <header className="flex shrink-0 items-start justify-between gap-3 border-b border-border px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary/15 text-primary">
            <Settings className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <DialogTitle className="truncate text-base">{t('personnel.constructor.shell-title')}</DialogTitle>
            <DialogDescription className="truncate text-xs">
              {t('personnel.constructor.shell-section')}
              {organizationName ? ` · ${organizationName}` : ''}
            </DialogDescription>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <label className="hidden min-w-0 items-center gap-2 text-xs text-muted-foreground sm:flex">
            {t('personnel.constructor.preview-as')}
            <select className={cn(controlClass, 'h-8 w-44')} value={previewRoleId} onChange={(event) => setPreviewRoleId(event.target.value)} aria-label={t('personnel.constructor.preview-as')}>
              <option value="">{t('personnel.constructor.preview-full')}</option>
              {(data.accessRoles ?? []).map((role) => <option key={role.id} value={role.id}>{role.displayName}</option>)}
            </select>
          </label>
          <Button type="button" size="sm" variant={previewing ? 'default' : 'outline'} onClick={() => setPreviewing((value) => !value)}>
            {previewing ? t('personnel.constructor.back-to-settings') : t('personnel.constructor.preview')}
          </Button>
          <Button type="button" size="icon" variant="ghost" className="h-8 w-8" aria-label={t('personnel.constructor.close')} onClick={onCancel}>
            <X className="h-4 w-4" />
          </Button>
        </div>
      </header>
      <div className="flex shrink-0 gap-1 overflow-x-auto border-b border-border px-4 py-2" role="tablist" aria-label={t('personnel.constructor.nav')}>
        {([
          ['card', UserRound],
          ['tables', Table2],
          ['navigation', PanelTop],
        ] as const).map(([item, Icon]) => (
          <button
            key={item}
            type="button"
            role="tab"
            aria-selected={area === item}
            data-testid={`constructor-tab-${item}`}
            className={cn(
              'inline-flex h-9 shrink-0 items-center gap-2 rounded-md px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              area === item ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
            )}
            onClick={() => setArea(item)}
          >
            <Icon className="h-4 w-4" />
            {t(`personnel.constructor.areas.${item}`)}
          </button>
        ))}
      </div>
      <div className="relative min-h-0 flex-1">
        <div className={cn('absolute inset-0', area === 'card' && !previewing ? 'flex' : 'hidden')}>
          <CardEditor organizationId={organizationId} draft={draft} roles={data.accessRoles ?? []} occupied={occupied} onChange={setDraft} />
        </div>
        <div className={cn('absolute inset-0', area === 'tables' && !previewing ? 'flex' : 'hidden')}>
          <TablesEditor
            organizationId={organizationId}
            draft={draft}
            roles={data.accessRoles ?? []}
            tableId={tableId}
            onTable={setTableId}
            onChange={setDraft}
          />
        </div>
        <div className={cn('absolute inset-0', area === 'navigation' && !previewing ? 'flex' : 'hidden')}>
          <SectionNavEditor
            draft={draft}
            roles={data.accessRoles ?? []}
            previewRoleClosed={summary?.closed === true}
            onChange={setDraft}
            onFailure={() => setError(t('personnel.constructor.cannot-change'))}
          />
        </div>
        {previewing ? (
          <div className="absolute inset-0 overflow-auto bg-background p-4">
            <div className="mb-3 sm:hidden">
              <select className={controlClass} value={previewRoleId} onChange={(event) => setPreviewRoleId(event.target.value)} aria-label={t('personnel.constructor.preview-as')}>
                <option value="">{t('personnel.constructor.preview-full')}</option>
                {(data.accessRoles ?? []).map((role) => <option key={role.id} value={role.id}>{role.displayName}</option>)}
              </select>
            </div>
            {area === 'card' ? (
              <PersonnelSchemaPreview organizationId={organizationId} organizationName={organizationName} config={summary?.closed ? previewConfig : projected} options={data.options ?? {}} summary={summary} />
            ) : null}
            {area === 'tables' ? (
              <TablePreview
                closed={summary?.closed === true || (previewRole != null && (previewRole.personnel?.read !== true || !accessAllows(draft.tableConfigs.find((item) => item.tableId === tableId)?.access, [previewRole.id], 'view', false)))}
                tableId={tableId}
                draft={draft}
                organizationId={organizationId}
                fields={projected.fields}
                columns={projected.columns}
                rows={(employees.data?.employees ?? []).slice(0, 4)}
              />
            ) : null}
            {area === 'navigation' ? (
              summary?.closed ? <p className="text-sm text-muted-foreground">{t('personnel.constructor.preview-closed')}</p> : (
                <div className="flex gap-4 overflow-x-auto border-b border-border" role="tablist">
                  {draft.sectionViews.filter((view) => view.visible && (view.key !== 'schedules' || draft.scheduleViews.some((item) => item.visible))).sort((left, right) => left.order - right.order).map((view, index) => (
                    <span key={view.id} className="flex items-center gap-2">
                      <TabButton active={index === 0} onClick={() => undefined}>{view.label}</TabButton>
                      {view.key === 'schedules' ? draft.scheduleViews.filter((item) => item.visible).sort((left, right) => left.order - right.order).map((item) => (
                        <span key={item.id} className="text-xs text-muted-foreground">{item.label}</span>
                      )) : null}
                    </span>
                  ))}
                </div>
              )
            ) : null}
          </div>
        ) : null}
      </div>
      <footer className="flex shrink-0 flex-wrap items-center gap-3 border-t border-border px-4 py-3">
        <div className="flex min-w-0 items-center gap-2 text-sm" aria-live="polite">
          {saving ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /> : error ? <AlertCircle className="h-4 w-4 text-destructive" /> : <CheckCircle2 className="h-4 w-4 text-muted-foreground" />}
          <div className="min-w-0">
            <p className={error ? 'text-destructive' : 'text-muted-foreground'}>{status}</p>
            {error ? <p className="truncate text-xs text-destructive" role="alert">{error}</p> : null}
          </div>
        </div>
        <div className="ml-auto flex shrink-0 gap-2">
          <Button type="button" variant="outline" onClick={onCancel} disabled={saving}>{t('personnel.constructor.cancel')}</Button>
          <Button type="button" data-testid="constructor-save" disabled={saving || !dirty} onClick={() => void persist()}>
            {saving ? t('personnel.constructor.saving') : t('personnel.constructor.save')}
          </Button>
        </div>
      </footer>
    </div>
  )
}

function TablePreview({
  closed,
  tableId,
  draft,
  organizationId,
  fields,
  columns,
  rows,
}: {
  closed: boolean
  tableId: PersonnelTableId
  draft: ConstructorDraft
  organizationId: number
  fields: PersonnelConfig['fields']
  columns: string[]
  rows: Parameters<typeof RegistryColumnPreview>[0]['rows']
}) {
  const { t } = useTranslation()
  if (closed) return <p className="text-sm text-muted-foreground">{t('personnel.constructor.preview-closed')}</p>
  if (tableId === 'registry') {
    return (
      <div className="overflow-x-auto">
        <p className="mb-2 text-sm text-muted-foreground">{t('personnel.constructor.preview-banner')}</p>
        <RegistryColumnPreview organizationId={organizationId} fields={fields} columns={columns} rows={rows} />
      </div>
    )
  }
  const table = draft.tableConfigs.find((item) => item.tableId === tableId)
  const shown = table ? visibleColumns(table) : []
  return (
    <div>
      <p className="mb-2 text-sm text-muted-foreground">{t('personnel.constructor.preview-banner')}</p>
      <div className="overflow-x-auto rounded-md border border-border">
        <table className="w-full text-sm">
          <thead>
            <tr>
              {shown.map((column) => (
                <th key={column.id} className="px-3 py-2 text-left font-medium">{column.label || t(`personnel.records.columns.${column.id}`)}</th>
              ))}
            </tr>
          </thead>
        </table>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{t('personnel.constructor.preview-no-write')}</p>
    </div>
  )
}
