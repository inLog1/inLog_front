import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, ChevronDown, ChevronUp, Plus, X } from 'lucide-react'
import { toast } from 'sonner'
import { personnelError, useSaveOrgStructureConfigMutation, type OrgStructureSnapshot } from '../../../../entities/personnel'
import {
  ORG_FILTER_IDS,
  ensureOrgRegistry,
  type OrgFilterId,
  type OrgHeadcountMode,
  type OrgStructureConfig,
} from '../../../../entities/personnel/model/org-structure'
import { headcountValue, moveTunableColumn, previewDepartments, tableColumns, tunableColumns } from '../../model/org-registry'
import { useUnsavedSource } from '../../../../shared/session/unsaved-work'
import { Button } from '../../../../shared/ui/button'
import { Checkbox } from '../../../../shared/ui/checkbox'
import { TabButton } from '../../../../shared/ui/tab-button'

const selectClass = 'flex h-10 w-full rounded-md border border-border bg-transparent px-3 text-sm'
type SettingsTab = 'columns' | 'search' | 'filters' | 'employees' | 'export'

export function OrgStructureSettings({
  organizationId,
  data,
  onClose,
}: {
  organizationId: number
  data: OrgStructureSnapshot
  onClose: () => void
}) {
  const { t } = useTranslation()
  const initial = useMemo(() => ensureOrgRegistry(data.config), [data.config])
  const [draft, setDraft] = useState<OrgStructureConfig>(initial)
  const [tab, setTab] = useState<SettingsTab>('columns')
  const [error, setError] = useState('')
  const [save, saveState] = useSaveOrgStructureConfigMutation()
  const dirty = JSON.stringify(viewSlice(draft)) !== JSON.stringify(viewSlice(initial))
  useUnsavedSource('org-structure-settings', dirty)
  const nodes = data.nodes.filter((node) => !node.archived)
  const columns = tableColumns(draft)
  const tunable = tunableColumns(draft)
  const preview = previewDepartments(nodes, 8)

  const persist = async () => {
    if (saveState.isLoading || !dirty) return
    setError('')
    try {
      await save({ organizationId, expectedRevision: data.config.revision, config: draft }).unwrap()
      toast.success(t('orgStructure.saved'))
      onClose()
    } catch (caught) {
      const parsed = personnelError(caught)
      setError(t(`orgStructure.errors.${parsed.code}`, { defaultValue: t('orgStructure.errors.generic') }))
    }
  }

  const setVisible = (id: string, visible: boolean) => {
    setDraft({ ...draft, columns: draft.columns.map((column) => column.id === id ? { ...column, visible } : column) })
  }

  const addFilter = (id: OrgFilterId) => {
    if (draft.registry.filters.some((filter) => filter.id === id)) return
    setDraft({ ...draft, registry: { ...draft.registry, filters: [...draft.registry.filters, { id, place: 'table' }] } })
  }

  const removeFilter = (id: OrgFilterId) => {
    setDraft({ ...draft, registry: { ...draft.registry, filters: draft.registry.filters.filter((filter) => filter.id !== id) } })
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 gap-6 overflow-x-auto border-b border-border px-6" role="tablist" aria-label={t('orgStructure.settings.title')}>
        {(['columns', 'search', 'filters', 'employees', 'export'] as const).map((item) => (
          <TabButton key={item} active={tab === item} onClick={() => setTab(item)}>{t(`orgStructure.settings.tabs.${item}`)}</TabButton>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
        {tab === 'columns' ? (
          <div className="space-y-4">
            <div>
              <h3 className="text-base font-semibold">{t('orgStructure.settings.columns-title')}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{t('orgStructure.settings.columns-lead')}</p>
            </div>
            <div className="grid gap-4 md:grid-cols-[minmax(16rem,22rem)_minmax(0,1fr)]">
              <section className="rounded-xl border border-border">
                <h4 className="border-b border-border px-4 py-3 text-sm font-medium">{t('orgStructure.settings.column-order')}</h4>
                <ul>
                  <li className="flex items-center justify-between gap-3 border-b border-border px-4 py-3 text-sm">
                    <span>{t('orgStructure.settings.col-name')}</span>
                    <span className="text-xs text-muted-foreground">{t('orgStructure.settings.always')}</span>
                  </li>
                  {tunable.map((column, index) => (
                    <li key={column.id} className="flex items-center gap-3 border-b border-border px-4 py-2.5 text-sm">
                      <Checkbox checked={column.visible} onCheckedChange={(value) => setVisible(column.id, value === true)} />
                      <span className="min-w-0 flex-1">{columnTitle(t, column.id, column.label)}</span>
                      {column.visible ? (
                        <span className="flex shrink-0">
                          <Button type="button" size="icon" variant="ghost" className="size-7" aria-label={t('orgStructure.settings.move-up')} disabled={index === 0} onClick={() => setDraft({ ...draft, columns: moveTunableColumn(draft.columns, column.id, -1) })}>
                            <ChevronUp className="size-4" />
                          </Button>
                          <Button type="button" size="icon" variant="ghost" className="size-7" aria-label={t('orgStructure.settings.move-down')} disabled={index === tunable.length - 1} onClick={() => setDraft({ ...draft, columns: moveTunableColumn(draft.columns, column.id, 1) })}>
                            <ChevronDown className="size-4" />
                          </Button>
                        </span>
                      ) : null}
                    </li>
                  ))}
                  <li className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                    <span>{t('orgStructure.settings.col-employees')}</span>
                    <button type="button" className="text-sm text-primary hover:underline" onClick={() => setTab('employees')}>{t('orgStructure.settings.configure-link')}</button>
                  </li>
                </ul>
              </section>
              <section className="min-w-0 rounded-xl border border-border">
                <div className="border-b border-border px-4 py-3">
                  <h4 className="text-sm font-medium">{t('orgStructure.settings.preview')}</h4>
                  <p className="mt-1 text-xs text-muted-foreground">{t('orgStructure.settings.preview-lead')}</p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[28rem] text-sm">
                    <thead>
                      <tr className="border-b border-border text-left text-xs text-muted-foreground">
                        {columns.map((column) => <th key={column.id} className="px-4 py-2 font-medium">{columnTitle(t, column.id, column.label)}</th>)}
                        <th className="px-4 py-2 font-medium">{draft.registry.headcount === 'direct' ? t('orgStructure.settings.col-employees') : t('orgStructure.settings.employees-total')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {preview.length === 0 ? (
                        <tr><td className="px-4 py-6 text-muted-foreground" colSpan={columns.length + 1}>{t('orgStructure.empty')}</td></tr>
                      ) : preview.map(({ node, depth }) => (
                        <tr key={node.id} className="border-b border-border last:border-0">
                          {columns.map((column) => (
                            <td key={column.id} className="px-4 py-2.5">
                              {column.id === 'name' ? (
                                <span className="block font-medium" style={{ paddingLeft: depth * 16 }}>{node.name}</span>
                              ) : columnText(t, draft, node, column.id)}
                            </td>
                          ))}
                          <td className="whitespace-nowrap px-4 py-2.5">
                            <HeadcountText mode={draft.registry.headcount} direct={node.directActual} total={node.aggregatedActual} hidden={!data.headcountVisible} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          </div>
        ) : null}
        {tab === 'search' ? (
          <div className="space-y-4">
            <div>
              <h3 className="text-base font-semibold">{t('orgStructure.settings.search-title')}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{t('orgStructure.settings.search-lead')}</p>
            </div>
            <label className="flex items-start gap-3 rounded-xl border border-border px-4 py-3">
              <Checkbox className="mt-0.5" checked={draft.registry.searchVisible} onCheckedChange={(value) => setDraft({ ...draft, registry: { ...draft.registry, searchVisible: value === true } })} />
              <span>
                <span className="block text-sm">{t('orgStructure.settings.search-show')}</span>
                <span className="mt-1 block text-xs text-muted-foreground">{t('orgStructure.settings.search-hint')}</span>
              </span>
            </label>
          </div>
        ) : null}
        {tab === 'filters' ? (
          <div className="space-y-4">
            <div>
              <h3 className="text-base font-semibold">{t('orgStructure.settings.filters-title')}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{t('orgStructure.settings.filters-lead')}</p>
            </div>
            <div className="grid gap-4 md:grid-cols-[minmax(16rem,22rem)_minmax(0,1fr)]">
              <section className="rounded-xl border border-border">
                <div className="border-b border-border px-4 py-3">
                  <h4 className="text-sm font-medium">{t('orgStructure.settings.filters-card')}</h4>
                  <p className="mt-1 text-xs text-muted-foreground">{t('orgStructure.settings.filters-hint')}</p>
                </div>
                {draft.registry.filters.length === 0 ? (
                  <p className="px-4 py-4 text-sm text-muted-foreground">{t('orgStructure.settings.filters-empty')}</p>
                ) : (
                  <ul>
                    {draft.registry.filters.map((filter) => (
                      <li key={filter.id} className="flex items-center gap-2 border-b border-border px-4 py-3 last:border-0">
                        <span className="min-w-0 flex-1 text-sm">{t(`orgStructure.settings.filter-${filter.id}`)}</span>
                        <span className="text-xs text-muted-foreground">{t('orgStructure.settings.filter-place')}</span>
                        <Button type="button" size="icon" variant="ghost" className="size-7" aria-label={t('orgStructure.settings.filter-remove', { name: t(`orgStructure.settings.filter-${filter.id}`) })} onClick={() => removeFilter(filter.id)}>
                          <X className="size-4" />
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <div className="flex flex-wrap content-start gap-2">
                {ORG_FILTER_IDS.filter((id) => !draft.registry.filters.some((filter) => filter.id === id)).map((id) => (
                  <Button key={id} type="button" variant="outline" size="sm" className="rounded-full" onClick={() => addFilter(id)}>
                    <Plus className="size-3.5" />
                    {t(`orgStructure.settings.filter-${id}`)}
                  </Button>
                ))}
              </div>
            </div>
          </div>
        ) : null}
        {tab === 'employees' ? (
          <div className="max-w-3xl space-y-4">
            <div>
              <h3 className="text-base font-semibold">{t('orgStructure.settings.employees-title')}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{t('orgStructure.settings.employees-lead')}</p>
            </div>
            <div className="rounded-xl border border-border px-4 py-4">
              <label className="grid gap-2 text-sm font-medium" htmlFor="org-headcount">
                {t('orgStructure.settings.employees-card')}
                <select
                  id="org-headcount"
                  className={selectClass}
                  value={draft.registry.headcount}
                  onChange={(event) => setDraft({ ...draft, registry: { ...draft.registry, headcount: event.target.value as OrgHeadcountMode } })}
                >
                  <option value="nested">{t('orgStructure.settings.headcount-nested')}</option>
                  <option value="direct">{t('orgStructure.settings.headcount-direct')}</option>
                </select>
              </label>
              <p className="mt-3 text-xs text-muted-foreground">{t('orgStructure.settings.employees-hint')}</p>
            </div>
          </div>
        ) : null}
        {tab === 'export' ? (
          <div className="max-w-3xl space-y-4">
            <div>
              <h3 className="text-base font-semibold">{t('orgStructure.settings.export-title')}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{t('orgStructure.settings.export-lead')}</p>
            </div>
            <div className="rounded-xl border border-border px-4 py-4">
              <h4 className="text-sm font-medium">{t('orgStructure.settings.export-card')}</h4>
              <p className="mt-1 text-xs text-muted-foreground">{t('orgStructure.settings.export-hint')}</p>
              <label className="mt-4 flex items-center gap-2 text-sm">
                <Checkbox checked={draft.registry.exportEnabled} onCheckedChange={(value) => setDraft({ ...draft, registry: { ...draft.registry, exportEnabled: value === true } })} />
                {t('orgStructure.settings.export-allow')}
              </label>
            </div>
          </div>
        ) : null}
        {error ? <p className="mt-4 text-sm text-destructive">{error}</p> : null}
      </div>
      <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-border px-6 py-3">
        <p className="mr-auto flex items-center gap-2 text-sm text-muted-foreground">
          {dirty ? t('orgStructure.settings.dirty') : (
            <>
              <Check className="size-4 text-primary" />
              {t('orgStructure.settings.clean')}
            </>
          )}
        </p>
        <Button type="button" variant="outline" onClick={onClose}>{t('orgStructure.cancel')}</Button>
        <Button type="button" disabled={saveState.isLoading || !dirty} onClick={() => void persist()}>{t('orgStructure.save')}</Button>
      </footer>
    </div>
  )
}

function viewSlice(config: OrgStructureConfig) {
  return { columns: config.columns, registry: config.registry }
}

export function columnTitle(t: (key: string) => string, id: string, label: string): string {
  if (id === 'name') return t('orgStructure.settings.col-name')
  if (id === 'type') return t('orgStructure.settings.col-type')
  if (id === 'code') return t('orgStructure.settings.col-code')
  return label
}

export function columnText(
  t: (key: string) => string,
  config: OrgStructureConfig,
  node: { name: string; code: string; kindId: string | null; attributes: Record<string, string> },
  columnId: string,
): string {
  if (columnId === 'name') return node.name
  if (columnId === 'code') return node.code || t('personnel.dash')
  if (columnId === 'type') return config.nodeTypes.find((type) => type.id === node.kindId)?.label ?? (node.kindId ? t('personnel.dash') : t('orgStructure.type-unset'))
  return node.attributes[columnId] || t('personnel.dash')
}

export function HeadcountText({
  mode,
  direct,
  total,
  hidden,
}: {
  mode: OrgHeadcountMode
  direct: number
  total: number
  hidden: boolean
}) {
  const { t } = useTranslation()
  if (hidden) return <span className="text-muted-foreground">{t('personnel.dash')}</span>
  const value = headcountValue(mode, direct, total)
  if (value.direct == null) return <span>{value.total}</span>
  return (
    <span>
      {value.total}{' '}
      <span className="text-muted-foreground">({t('orgStructure.settings.direct-note', { count: value.direct })})</span>
    </span>
  )
}
