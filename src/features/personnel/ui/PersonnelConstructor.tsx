import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { inheritAccess } from '../../../entities/personnel/model/access'
import { personnelError, useGetDirectoriesQuery, useUpdatePersonnelConfigMutation, type PersonnelConfigResponse } from '../../../entities/personnel'
import { canEditField, fieldMovesAcrossRepeat, hiddenTabLabels, projectForViewer } from '../../../entities/personnel/model/projection'
import { resolvedStructure, sectionViewsOf } from '../../../entities/personnel/model/structure'
import { cn } from '../../../shared/lib/utils'
import type {
  CatalogAttributeType,
  PersonnelAccessRule,
  PersonnelBlock,
  PersonnelConfig,
  PersonnelField,
  PersonnelFieldConstraints,
  PersonnelFieldOrigin,
  PersonnelFieldType,
  PersonnelSectionView,
  PersonnelTab,
} from '../../../entities/personnel/model/types'
import { PERSONNEL_FIELD_TYPES, STANDARD_CARD_TABS } from '../../../entities/personnel/model/types'
import { useUnsavedSource } from '../../../shared/session/unsaved-work'
import { Button } from '../../../shared/ui/button'
import { Input } from '../../../shared/ui/input'
import { PersonnelSchemaPreview } from './EmployeeForm'

type Area = 'fields' | 'tabs' | 'columns' | 'sections'
type Selection =
  | { kind: 'tab'; id: string }
  | { kind: 'block'; id: string }
  | { kind: 'field'; id: string }
  | { kind: 'view'; id: string }

type Draft = {
  tabs: PersonnelTab[]
  blocks: PersonnelBlock[]
  fields: PersonnelField[]
  columns: string[]
  sectionViews: PersonnelSectionView[]
}

const FIELD_TYPES = PERSONNEL_FIELD_TYPES.filter((type) => type !== 'directory')

export function PersonnelConstructor({
  organizationId,
  data,
  onClose,
}: {
  organizationId: number
  data: PersonnelConfigResponse
  onClose: () => void
}) {
  const { t } = useTranslation()
  const config = data.config
  const initial = useMemo(() => (config ? draftFrom(config) : null), [config])
  const [draft, setDraft] = useState<Draft | null>(initial)
  const [area, setArea] = useState<Area>('fields')
  const [selection, setSelection] = useState<Selection | null>(config?.tabs[0] ? { kind: 'tab', id: config.tabs[0].id } : null)
  const [query, setQuery] = useState('')
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const [error, setError] = useState('')
  const [preview, setPreview] = useState<'card' | 'registry' | null>(null)
  const [previewRoleId, setPreviewRoleId] = useState('')
  const [pane, setPane] = useState<'structure' | 'properties'>('structure')
  const [composer, setComposer] = useState<null | { tabId: string; blockId: string | null }>(null)
  const occupied = useMemo(() => new Set(data.occupiedFieldIds ?? []), [data.occupiedFieldIds])
  const [save, saveState] = useUpdatePersonnelConfigMutation()
  const directories = useGetDirectoriesQuery({ organizationId })
  const dirty = initial != null && draft != null && JSON.stringify(draft) !== JSON.stringify(initial)
  useUnsavedSource('personnel-constructor', dirty)
  if (!config || !draft) return <p className="text-sm text-muted-foreground">{t('personnel.missing')}</p>

  const persist = async () => {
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
      }).unwrap()
      onClose()
    } catch (caught) {
      setError(t(`personnel.errors.${personnelError(caught).code}`, { defaultValue: t('personnel.errors.generic') }))
    }
  }

  const needle = query.trim().toLowerCase()
  const previewConfig: PersonnelConfig = {
    ...config,
    tabs: draft.tabs,
    blocks: draft.blocks,
    fields: draft.fields,
    columns: draft.columns,
    sectionViews: draft.sectionViews,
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
  const showStructure = pane === 'structure'
  const showProperties = pane === 'properties'

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col xl:flex-row">
        <nav className="flex shrink-0 gap-1 overflow-x-auto border-b border-border p-2 xl:w-44 xl:flex-col xl:overflow-y-auto xl:border-b-0 xl:border-r" aria-label={t('personnel.constructor.nav')}>
          {(['fields', 'tabs', 'columns', 'sections'] as const).map((item) => (
            <Button key={item} type="button" variant={area === item ? 'default' : 'ghost'} className="shrink-0 justify-start xl:w-full" onClick={() => { setArea(item); setPreview(null); setPane('structure') }}>
              <span className="truncate">{t(`personnel.constructor.areas.${item}`)}</span>
            </Button>
          ))}
        </nav>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="flex shrink-0 gap-2 border-b border-border p-2 xl:hidden">
            <Button type="button" size="sm" variant={showStructure ? 'default' : 'outline'} onClick={() => setPane('structure')}>{t('personnel.constructor.structure-pane')}</Button>
            <Button type="button" size="sm" variant={showProperties ? 'default' : 'outline'} onClick={() => setPane('properties')}>{t('personnel.constructor.properties-pane')}</Button>
          </div>
          <div className="grid min-h-0 min-w-0 flex-1 xl:grid-cols-[minmax(0,1fr)_minmax(16rem,22rem)]">
          <div className={cn('min-h-0 min-w-0 overflow-y-auto border-border p-4 xl:border-r', showStructure ? 'block' : 'hidden xl:block')}>
            {preview === 'card' ? (
              <PersonnelSchemaPreview organizationId={organizationId} organizationName="" config={summary?.closed ? previewConfig : projected} options={data.options ?? {}} summary={summary} />
            ) : null}
            {preview === 'registry' ? <RegistryPreview draft={summary?.closed ? draft : { ...draft, columns: projected.columns, fields: projected.fields }} closed={summary?.closed === true} /> : null}
            {preview == null && area === 'fields' ? (
              <div className="grid gap-3">
                <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('personnel.constructor.search')} aria-label={t('personnel.constructor.search')} />
                {draft.tabs.filter((tab) => !tab.archived).sort((a, b) => a.order - b.order).map((tab) => {
                  const blocks = draft.blocks.filter((block) => block.tabId === tab.id && !block.archived).sort((a, b) => a.order - b.order)
                  const loose = draft.fields.filter((field) => field.tabId === tab.id && !field.blockId && !field.archived)
                  const visible = !needle || matches(tab.label, needle) || blocks.some((block) => matches(block.label, needle) || draft.fields.some((field) => field.blockId === block.id && matches(field.label, needle))) || loose.some((field) => matches(field.label, needle))
                  if (!visible) return null
                  const open = collapsed[tab.id] !== true
                  return (
                    <div key={tab.id} className="rounded-md border border-border">
                      <button type="button" className="flex w-full min-w-0 items-center justify-between gap-2 px-3 py-2 text-left text-sm font-medium" onClick={() => { setSelection({ kind: 'tab', id: tab.id }); setPane('properties'); setCollapsed({ ...collapsed, [tab.id]: open }) }}>
                        <span className="truncate" title={tab.label}>{tab.label}</span>
                        <span className="text-xs text-muted-foreground">{open ? '▾' : '▸'}</span>
                      </button>
                      {open ? (
                        <div className="grid gap-1 px-3 pb-3">
                          {blocks.map((block) => (
                            <div key={block.id} className="grid gap-1">
                              <button type="button" className="truncate rounded px-2 py-1 text-left text-sm hover:bg-muted" title={block.label} onClick={() => { setSelection({ kind: 'block', id: block.id }); setPane('properties') }}>
                                {block.label}{block.kind === 'repeating' ? ` · ${t('personnel.constructor.repeating')}` : ''}
                              </button>
                              {draft.fields.filter((field) => field.blockId === block.id && !field.archived && (!needle || matches(field.label, needle) || matches(block.label, needle) || matches(tab.label, needle))).sort((a, b) => a.order - b.order).map((field) => (
                                <button key={field.id} type="button" className="truncate rounded px-4 py-1 text-left text-sm hover:bg-muted" title={field.label} onClick={() => { setSelection({ kind: 'field', id: field.id }); setPane('properties') }}>
                                  {field.label}
                                </button>
                              ))}
                            </div>
                          ))}
                          {loose.filter((field) => !needle || matches(field.label, needle)).map((field) => (
                            <button key={field.id} type="button" className="truncate rounded px-2 py-1 text-left text-sm hover:bg-muted" title={field.label} onClick={() => { setSelection({ kind: 'field', id: field.id }); setPane('properties') }}>
                              {field.label}
                            </button>
                          ))}
                          <Button type="button" variant="outline" size="sm" onClick={() => { setComposer({ tabId: tab.id, blockId: blocks[0]?.id ?? null }); setSelection({ kind: 'tab', id: tab.id }); setPane('properties') }}>
                            {t('personnel.constructor.add-field')}
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  )
                })}
                {!draft.tabs.some((tab) => matches(tab.label, needle)) && needle ? <p className="text-sm text-muted-foreground">{t('personnel.constructor.no-search')}</p> : null}
              </div>
            ) : null}
            {preview == null && area === 'tabs' ? (
              <div className="grid gap-2">
                {draft.tabs.sort((a, b) => a.order - b.order).map((tab, index) => (
                  <div key={tab.id} className="flex items-center gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={() => moveTab(setDraft, draft, index, -1)}>{t('personnel.move-up')}</Button>
                    <Button type="button" variant="outline" size="sm" onClick={() => moveTab(setDraft, draft, index, 1)}>{t('personnel.move-down')}</Button>
                    <button type="button" className="text-left text-sm" onClick={() => setSelection({ kind: 'tab', id: tab.id })}>{tab.label}</button>
                  </div>
                ))}
                <Button type="button" variant="outline" onClick={() => addTab(setDraft, draft, setSelection)}>{t('personnel.add-tab')}</Button>
                <div className="flex flex-wrap gap-2">
                  {STANDARD_CARD_TABS.filter((item) => item.key !== 'employee' && !draft.tabs.some((tab) => tab.builtinKey === item.key)).map((item) => (
                    <Button key={item.key} type="button" variant="outline" size="sm" onClick={() => restoreTab(setDraft, draft, item.key, item.label, setSelection)}>
                      {t('personnel.constructor.restore-tab', { name: item.label })}
                    </Button>
                  ))}
                </div>
              </div>
            ) : null}
            {preview == null && area === 'columns' ? <ColumnEditor draft={draft} setDraft={setDraft} /> : null}
            {preview == null && area === 'sections' ? (
              <div className="grid gap-2">
                {draft.sectionViews.sort((a, b) => a.order - b.order).map((view, index) => (
                  <div key={view.id} className="flex min-w-0 items-center gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={() => moveView(setDraft, draft, index, -1)}>{t('personnel.move-up')}</Button>
                    <Button type="button" variant="outline" size="sm" onClick={() => moveView(setDraft, draft, index, 1)}>{t('personnel.move-down')}</Button>
                    <button type="button" className="min-w-0 truncate text-left text-sm" title={view.label} onClick={() => { setSelection({ kind: 'view', id: view.id }); setPane('properties') }}>
                      {view.label}{view.visible ? '' : ` · ${t('personnel.constructor.hidden')}`}
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
          <aside className={cn('min-h-0 min-w-0 overflow-y-auto p-4', showProperties ? 'block' : 'hidden xl:block')}>
            {composer ? (
              <FieldComposer
                directories={directories.data?.directories ?? []}
                onCancel={() => setComposer(null)}
                onCreate={(field) => {
                  setDraft({ ...draft, fields: [...draft.fields, { ...field, tabId: composer.tabId, blockId: composer.blockId, order: draft.fields.length }] })
                  setComposer(null)
                }}
              />
            ) : (
              <Properties
                draft={draft}
                selection={selection}
                roles={data.accessRoles ?? []}
                occupied={occupied}
                onChange={setDraft}
                onCompose={(tabId, blockId) => { setComposer({ tabId, blockId }); setPane('properties') }}
                onNotice={setError}
              />
            )}
          </aside>
          </div>
        </div>
      </div>
      <footer className="flex shrink-0 flex-wrap items-center gap-2 border-t border-border px-4 py-3">
        <label className="grid min-w-0 gap-1 text-xs text-muted-foreground">
          {t('personnel.constructor.preview-as')}
          <select className="h-9 max-w-full rounded-md border border-border bg-background px-2 text-sm text-foreground" value={previewRoleId} onChange={(event) => setPreviewRoleId(event.target.value)} aria-label={t('personnel.constructor.preview-as')}>
            <option value="">{t('personnel.constructor.preview-full')}</option>
            {(data.accessRoles ?? []).map((role) => <option key={role.id} value={role.id}>{role.displayName}</option>)}
          </select>
        </label>
        <Button type="button" variant="outline" onClick={() => setPreview(preview === 'card' ? null : 'card')}>{t('personnel.constructor.preview-card')}</Button>
        <Button type="button" variant="outline" onClick={() => setPreview(preview === 'registry' ? null : 'registry')}>{t('personnel.constructor.preview-registry')}</Button>
        <span className="text-sm text-muted-foreground">{dirty ? t('personnel.constructor.dirty') : t('personnel.constructor.clean')}</span>
        {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
        <Button type="button" variant="outline" className="ml-auto" onClick={onClose}>{t('personnel.constructor.cancel')}</Button>
        <Button type="button" disabled={saveState.isLoading || !dirty} onClick={() => void persist()}>{t('personnel.constructor.save')}</Button>
      </footer>
    </div>
  )
}

function matches(label: string, needle: string) {
  return label.toLowerCase().includes(needle)
}

function draftFrom(config: PersonnelConfig): Draft {
  const structure = resolvedStructure(config)
  return {
    tabs: config.tabs.map((tab) => ({ ...tab, visible: tab.visible !== false, archived: tab.archived === true, access: tab.access ?? inheritAccess() })),
    blocks: structure.blocks.map((block) => ({ ...block, access: block.access ?? inheritAccess() })),
    fields: structure.fields.map((field) => ({ ...field, access: field.access ?? inheritAccess(), origin: field.origin ?? (field.directoryKey ? { type: 'directory' } : { type: 'custom' }) })),
    columns: [...config.columns],
    sectionViews: sectionViewsOf(config),
  }
}

function moveTab(setDraft: (draft: Draft) => void, draft: Draft, index: number, step: number) {
  const tabs = [...draft.tabs].sort((a, b) => a.order - b.order)
  const target = index + step
  if (target < 0 || target >= tabs.length) return
  const [item] = tabs.splice(index, 1)
  if (!item) return
  tabs.splice(target, 0, item)
  setDraft({ ...draft, tabs: tabs.map((tab, order) => ({ ...tab, order })) })
}

function addTab(setDraft: (draft: Draft) => void, draft: Draft, select: (selection: Selection) => void) {
  const id = `new:tab:${crypto.randomUUID()}`
  const tab: PersonnelTab = {
    id,
    label: 'Новая вкладка',
    order: draft.tabs.length,
    system: false,
    visible: true,
    archived: false,
    access: inheritAccess(),
  }
  setDraft({ ...draft, tabs: [...draft.tabs, tab] })
  select({ kind: 'tab', id })
}

function restoreTab(
  setDraft: (draft: Draft) => void,
  draft: Draft,
  key: string,
  label: string,
  select: (selection: Selection) => void,
) {
  const id = `new:builtin:${key}`
  const tab: PersonnelTab = {
    id,
    label,
    order: draft.tabs.length,
    system: false,
    builtinKey: key,
    visible: true,
    archived: false,
    access: inheritAccess(),
  }
  setDraft({ ...draft, tabs: [...draft.tabs, tab] })
  select({ kind: 'tab', id })
}

function Properties({
  draft,
  selection,
  roles,
  occupied,
  onChange,
  onCompose,
  onNotice,
}: {
  draft: Draft
  selection: Selection | null
  roles: { id: string; displayName: string }[]
  occupied: ReadonlySet<string>
  onChange: (draft: Draft) => void
  onCompose: (tabId: string, blockId: string | null) => void
  onNotice: (message: string) => void
}) {
  const { t } = useTranslation()
  if (!selection) return <p className="text-sm text-muted-foreground">{t('personnel.constructor.pick')}</p>
  if (selection.kind === 'tab') {
    const tab = draft.tabs.find((item) => item.id === selection.id)
    if (!tab) return null
    return (
      <div className="grid gap-3">
        <h2 className="text-sm font-semibold">{t('personnel.constructor.tab')}</h2>
        <Input aria-label={t('personnel.tab-label')} value={tab.label} onChange={(event) => onChange(updateTab(draft, tab.id, { label: event.target.value }))} />
        <AccessEditor rule={tab.access ?? inheritAccess()} roles={roles} onChange={(access) => onChange(updateTab(draft, tab.id, { access }))} />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={tab.visible !== false} disabled={tab.system} onChange={(event) => onChange(updateTab(draft, tab.id, { visible: event.target.checked }))} />
          {t('personnel.visible')}
        </label>
        <Button type="button" variant="outline" onClick={() => onChange(addBlock(draft, tab.id, 'single'))}>{t('personnel.constructor.add-block')}</Button>
        <Button type="button" variant="outline" onClick={() => onChange(addBlock(draft, tab.id, 'repeating'))}>{t('personnel.constructor.add-repeating')}</Button>
        {!tab.system ? (
          <Button type="button" variant="outline" onClick={() => onChange(hideOrDropTab(draft, tab.id))}>{t('personnel.constructor.remove-tab')}</Button>
        ) : null}
      </div>
    )
  }
  if (selection.kind === 'block') {
    const block = draft.blocks.find((item) => item.id === selection.id)
    if (!block) return null
    return (
      <div className="grid gap-3">
        <h2 className="text-sm font-semibold">{t('personnel.constructor.block')}</h2>
        <Input aria-label={t('personnel.constructor.block-name')} value={block.label} onChange={(event) => onChange(updateBlock(draft, block.id, { label: event.target.value }))} />
        <label className="grid gap-1 text-sm">
          {t('personnel.tab')}
          <select className="h-9 rounded-md border border-border bg-background px-2" value={block.tabId} onChange={(event) => onChange(moveBlock(draft, block.id, event.target.value))}>
            {draft.tabs.map((tab) => <option key={tab.id} value={tab.id}>{tab.label}</option>)}
          </select>
        </label>
        <AccessEditor rule={block.access ?? inheritAccess()} roles={roles} onChange={(access) => onChange(updateBlock(draft, block.id, { access }))} />
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => onChange(moveBlockOrder(draft, block.id, -1))}>{t('personnel.move-up')}</Button>
          <Button type="button" variant="outline" size="sm" onClick={() => onChange(moveBlockOrder(draft, block.id, 1))}>{t('personnel.move-down')}</Button>
        </div>
        <Button type="button" variant="outline" onClick={() => onCompose(block.tabId, block.id)}>{t('personnel.constructor.add-field')}</Button>
        <Button type="button" variant="outline" onClick={() => {
          const filled = draft.fields.some((field) => field.blockId === block.id && occupied.has(field.id))
          if (block.kind === 'repeating' && filled) {
            onNotice(t('personnel.errors.placement_blocked'))
            return
          }
          onChange(dropBlock(draft, block.id))
        }}
        >{t('personnel.constructor.remove-block')}</Button>
      </div>
    )
  }
  if (selection.kind === 'view') {
    const view = draft.sectionViews.find((item) => item.id === selection.id)
    if (!view) return null
    return (
      <div className="grid gap-3">
        <h2 className="text-sm font-semibold">{t('personnel.constructor.section')}</h2>
        <Input aria-label={t('personnel.tab-label')} value={view.label} onChange={(event) => onChange({
          ...draft,
          sectionViews: draft.sectionViews.map((item) => item.id === view.id ? { ...item, label: event.target.value } : item),
        })}
        />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={view.visible} disabled={view.system} onChange={(event) => onChange({
            ...draft,
            sectionViews: draft.sectionViews.map((item) => item.id === view.id ? { ...item, visible: event.target.checked } : item),
          })}
          />
          {t('personnel.visible')}
        </label>
        {!view.configurable ? <p className="text-sm text-muted-foreground">{t('personnel.constructor.section-unavailable')}</p> : null}
      </div>
    )
  }
  const field = draft.fields.find((item) => item.id === selection.id)
  if (!field) return null
  const linked = field.origin?.type === 'attribute'
  const system = field.system
  return (
    <div className="grid gap-3">
      <h2 className="text-sm font-semibold">{t('personnel.constructor.field')}</h2>
      <Input aria-label={t('personnel.field-label')} value={field.label} disabled={linked} onChange={(event) => onChange(updateField(draft, field.id, { label: event.target.value }))} />
      <label className="grid gap-1 text-sm">
        {t('personnel.field-type')}
        <select className="h-9 rounded-md border border-border bg-background px-2" value={field.type} disabled={system || linked} onChange={(event) => onChange(updateField(draft, field.id, { type: event.target.value as PersonnelFieldType, directoryKey: event.target.value === 'directory' ? field.directoryKey : null }))}>
          {PERSONNEL_FIELD_TYPES.map((type) => <option key={type} value={type}>{t(`personnel.types.${type}`)}</option>)}
        </select>
      </label>
      <p className="text-xs text-muted-foreground">{t(`personnel.constructor.origins.${field.origin?.type ?? 'custom'}`)}</p>
      <label className="grid gap-1 text-sm">
        {t('personnel.tab')}
        <select className="h-9 max-w-full rounded-md border border-border bg-background px-2" value={field.tabId} onChange={(event) => {
          const next = placeField(draft, field.id, event.target.value, null, occupied)
          if (next === 'placement_blocked') onNotice(t('personnel.errors.placement_blocked'))
          else onChange(next)
        }}>
          {draft.tabs.map((tab) => <option key={tab.id} value={tab.id}>{tab.label}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-sm">
        {t('personnel.constructor.block')}
        <select className="h-9 max-w-full rounded-md border border-border bg-background px-2" value={field.blockId ?? ''} onChange={(event) => {
          const next = placeField(draft, field.id, field.tabId, event.target.value || null, occupied)
          if (next === 'placement_blocked') onNotice(t('personnel.errors.placement_blocked'))
          else onChange(next)
        }}>
          <option value="">{t('personnel.constructor.no-block')}</option>
          {draft.blocks.filter((block) => block.tabId === field.tabId).map((block) => <option key={block.id} value={block.id}>{block.label}</option>)}
        </select>
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={field.required} disabled={field.key === 'last-name' || field.key === 'first-name'} onChange={(event) => onChange(updateField(draft, field.id, { required: event.target.checked, visible: event.target.checked ? true : field.visible }))} />
        {t('personnel.required')}
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={field.visible} disabled={field.key === 'last-name' || field.key === 'first-name'} onChange={(event) => onChange(updateField(draft, field.id, { visible: event.target.checked, required: event.target.checked ? field.required : false }))} />
        {t('personnel.visible')}
      </label>
      {field.type === 'date' ? (
        <label className="grid gap-1 text-sm">
          {t('personnel.constructor.compare')}
          <select
            className="h-9 rounded-md border border-border bg-background px-2"
            value={field.constraints?.compareDateFieldId ?? ''}
            onChange={(event) => onChange(updateField(draft, field.id, {
              constraints: {
                ...(field.constraints ?? {}),
                compareDateFieldId: event.target.value || null,
                compareDateOp: event.target.value ? 'gte' : null,
              },
            }))}
          >
            <option value="">{t('personnel.choose')}</option>
            {draft.fields.filter((item) => item.type === 'date' && item.id !== field.id).map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
      ) : null}
      <AccessEditor rule={field.access ?? inheritAccess()} roles={roles} onChange={(access) => onChange(updateField(draft, field.id, { access }))} />
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => onChange(moveField(draft, field.id, -1))}>{t('personnel.move-up')}</Button>
        <Button type="button" variant="outline" size="sm" onClick={() => onChange(moveField(draft, field.id, 1))}>{t('personnel.move-down')}</Button>
      </div>
      {!system ? (
        <Button type="button" variant="outline" onClick={() => {
          if (occupied.has(field.id)) {
            onNotice(t('personnel.errors.field_in_use'))
            return
          }
          onChange(dropField(draft, field.id))
        }}
        >{t('personnel.constructor.remove-field')}</Button>
      ) : <p className="text-xs text-muted-foreground">{t('personnel.constructor.system-field')}</p>}
      <p className="text-xs text-muted-foreground">{t('personnel.constructor.hide-instead')}</p>
    </div>
  )
}

function AccessEditor({
  rule,
  roles,
  onChange,
}: {
  rule: PersonnelAccessRule
  roles: { id: string; displayName: string }[]
  onChange: (rule: PersonnelAccessRule) => void
}) {
  const { t } = useTranslation()
  return (
    <div className="grid gap-2">
      <label className="grid gap-1 text-sm">
        {t('personnel.constructor.access')}
        <select className="h-9 rounded-md border border-border bg-background px-2" value={rule.mode} onChange={(event) => onChange(event.target.value === 'roles' ? { mode: 'roles', viewRoleIds: rule.viewRoleIds, editRoleIds: rule.editRoleIds } : inheritAccess())}>
          <option value="inherit">{t('personnel.constructor.access-inherit')}</option>
          <option value="roles">{t('personnel.constructor.access-roles')}</option>
        </select>
      </label>
      {rule.mode === 'roles' ? roles.map((role) => (
        <div key={role.id} className="grid gap-1 text-sm">
          <span>{role.displayName}</span>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={rule.viewRoleIds.includes(role.id)}
              onChange={(event) => {
                const viewRoleIds = event.target.checked ? [...rule.viewRoleIds, role.id] : rule.viewRoleIds.filter((id) => id !== role.id)
                onChange({ ...rule, viewRoleIds, editRoleIds: rule.editRoleIds.filter((id) => viewRoleIds.includes(id)) })
              }}
            />
            {t('personnel.constructor.can-view')}
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={rule.editRoleIds.includes(role.id)}
              onChange={(event) => {
                const editRoleIds = event.target.checked ? [...rule.editRoleIds, role.id] : rule.editRoleIds.filter((id) => id !== role.id)
                const viewRoleIds = event.target.checked && !rule.viewRoleIds.includes(role.id) ? [...rule.viewRoleIds, role.id] : rule.viewRoleIds
                onChange({ ...rule, viewRoleIds, editRoleIds })
              }}
            />
            {t('personnel.constructor.can-edit')}
          </label>
        </div>
      )) : null}
    </div>
  )
}

function FieldComposer({
  directories,
  onCancel,
  onCreate,
}: {
  directories: Array<{ id: string; key?: string; title: string; archived?: boolean; fields: Array<{ id: string; label: string; type: CatalogAttributeType; archived: boolean; constraints?: PersonnelField['constraints'] }> }>
  onCancel: () => void
  onCreate: (field: PersonnelField) => void
}) {
  const { t } = useTranslation()
  const [label, setLabel] = useState(t('personnel.custom-field'))
  const [type, setType] = useState<PersonnelFieldType>('text')
  const [directoryKey, setDirectoryKey] = useState('')
  const manual = directories.filter((item) => !item.archived)
  const attributes = manual.flatMap((directory) => directory.fields.filter((field) => !field.archived).map((field) => ({ ...field, directory })))
  const make = (origin: PersonnelFieldOrigin, next: Partial<PersonnelField> = {}): PersonnelField => ({
    id: `new:field:${crypto.randomUUID()}`,
    key: 'custom',
    label,
    tabId: '',
    blockId: null,
    group: 'custom',
    type,
    directoryKey: null,
    required: false,
    visible: true,
    system: false,
    archived: false,
    order: 0,
    sourceOwned: false,
    access: inheritAccess(),
    origin,
    ...next,
  })
  return (
    <div className="grid gap-3">
      <h2 className="text-sm font-semibold">{t('personnel.constructor.add-field')}</h2>
      <Input aria-label={t('personnel.field-label')} value={label} onChange={(event) => setLabel(event.target.value)} />
      <select className="h-9 rounded-md border border-border bg-background px-2 text-sm" value={type} onChange={(event) => setType(event.target.value as PersonnelFieldType)} aria-label={t('personnel.field-type')}>
        {FIELD_TYPES.map((item) => <option key={item} value={item}>{t(`personnel.types.${item}`)}</option>)}
      </select>
      <Button type="button" onClick={() => onCreate(make({ type: 'custom' }))}>{t('personnel.constructor.origin-custom')}</Button>
      <label className="grid gap-1 text-sm">
        {t('personnel.directory')}
        <select className="h-9 rounded-md border border-border bg-background px-2" value={directoryKey} onChange={(event) => setDirectoryKey(event.target.value)}>
          <option value="">{t('personnel.choose')}</option>
          {manual.map((directory) => <option key={directory.id} value={directory.key ?? directory.id}>{directory.title}</option>)}
        </select>
      </label>
      <Button type="button" variant="outline" disabled={!directoryKey} onClick={() => onCreate(make({ type: 'directory' }, { type: 'directory', directoryKey, label: manual.find((item) => (item.key ?? item.id) === directoryKey)?.title ?? label }))}>
        {t('personnel.constructor.origin-directory')}
      </Button>
      <label className="grid gap-1 text-sm">
        {t('personnel.constructor.attribute')}
        <select className="h-9 rounded-md border border-border bg-background px-2" id="personnel-attribute" defaultValue="">
          <option value="">{t('personnel.choose')}</option>
          {attributes.map((attribute) => <option key={attribute.id} value={attribute.id}>{attribute.label}</option>)}
        </select>
      </label>
      <div className="flex gap-2">
        <Button type="button" variant="outline" onClick={() => {
          const select = document.getElementById('personnel-attribute') as HTMLSelectElement | null
          const attribute = attributes.find((item) => item.id === select?.value)
          if (!attribute) return
          onCreate(make({ type: 'attribute', attributeId: attribute.id }, { label: attribute.label, type: attribute.type, constraints: attribute.constraints as PersonnelFieldConstraints | undefined }))
        }}
        >
          {t('personnel.constructor.origin-attribute')}
        </Button>
        <Button type="button" variant="outline" onClick={() => {
          const select = document.getElementById('personnel-attribute') as HTMLSelectElement | null
          const attribute = attributes.find((item) => item.id === select?.value)
          if (!attribute) return
          onCreate(make({ type: 'attribute-copy', attributeId: attribute.id }, { label: attribute.label, type: attribute.type, constraints: attribute.constraints as PersonnelFieldConstraints | undefined }))
        }}
        >
          {t('personnel.constructor.origin-copy')}
        </Button>
      </div>
      <Button type="button" variant="ghost" onClick={onCancel}>{t('personnel.constructor.cancel')}</Button>
    </div>
  )
}

function ColumnEditor({ draft, setDraft }: { draft: Draft; setDraft: (draft: Draft) => void }) {
  const { t } = useTranslation()
  const repeating = new Set(draft.blocks.filter((block) => block.kind === 'repeating').map((block) => block.id))
  const available = draft.fields.filter((field) => field.visible && !field.archived && !(field.blockId && repeating.has(field.blockId)))
  return (
    <div className="grid gap-2">
      <p className="text-sm text-muted-foreground">{t('personnel.constructor.columns-note')}</p>
      {['column.fio', ...draft.columns.filter((id) => id !== 'column.fio' && id !== 'column.state'), ...available.map((field) => field.id).filter((id) => !draft.columns.includes(id)), 'column.state'].filter((id, index, list) => list.indexOf(id) === index).map((columnId) => {
        const locked = columnId === 'column.fio' || columnId === 'column.state'
        const field = available.find((item) => item.id === columnId)
        const label = columnId === 'column.fio' ? t('personnel.columns-fio') : columnId === 'column.state' ? t('personnel.columns-state') : field?.label ?? columnId
        const index = draft.columns.indexOf(columnId)
        return (
          <div key={columnId} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={draft.columns.includes(columnId)}
              disabled={locked}
              onChange={(event) => setDraft({
                ...draft,
                columns: event.target.checked ? [...draft.columns, columnId] : draft.columns.filter((item) => item !== columnId),
              })}
            />
            <span className="flex-1">{label}</span>
            {index >= 0 ? (
              <>
                <Button type="button" variant="outline" size="sm" onClick={() => setDraft({ ...draft, columns: moveColumn(draft.columns, index, -1) })}>{t('personnel.move-up')}</Button>
                <Button type="button" variant="outline" size="sm" onClick={() => setDraft({ ...draft, columns: moveColumn(draft.columns, index, 1) })}>{t('personnel.move-down')}</Button>
              </>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}

function RegistryPreview({ draft, closed = false }: { draft: Draft; closed?: boolean }) {
  const { t } = useTranslation()
  if (closed) return <p className="text-sm text-muted-foreground">{t('personnel.constructor.preview-closed')}</p>
  const labels = draft.columns.map((column) => {
    if (column === 'column.fio') return t('personnel.table.employee')
    if (column === 'column.state') return t('personnel.columns-state')
    return draft.fields.find((field) => field.id === column)?.label ?? column
  })
  return (
    <div className="grid gap-2">
      <p className="text-sm text-muted-foreground">{t('personnel.constructor.preview-banner')}</p>
      <div className="min-w-0 overflow-x-auto">
      <table className="w-full text-sm">
        <thead><tr>{labels.map((label) => <th key={label} className="border-b border-border px-2 py-1 text-left">{label}</th>)}</tr></thead>
        <tbody>
          <tr>{labels.map((label) => <td key={label} className="px-2 py-1 text-muted-foreground">{t('personnel.constructor.sample')}</td>)}</tr>
        </tbody>
      </table>
      </div>
    </div>
  )
}

function moveColumn(columns: string[], index: number, step: number) {
  const next = [...columns]
  const target = index + step
  if (target < 0 || target >= next.length) return columns
  const [item] = next.splice(index, 1)
  if (!item) return columns
  next.splice(target, 0, item)
  return next
}

function updateTab(draft: Draft, id: string, patch: Partial<PersonnelTab>): Draft {
  return { ...draft, tabs: draft.tabs.map((tab) => tab.id === id ? { ...tab, ...patch } : tab) }
}

function updateBlock(draft: Draft, id: string, patch: Partial<PersonnelBlock>): Draft {
  return { ...draft, blocks: draft.blocks.map((block) => block.id === id ? { ...block, ...patch } : block) }
}

function updateField(draft: Draft, id: string, patch: Partial<PersonnelField>): Draft {
  return { ...draft, fields: draft.fields.map((field) => field.id === id ? { ...field, ...patch } : field) }
}

function addBlock(draft: Draft, tabId: string, kind: PersonnelBlock['kind']): Draft {
  const block: PersonnelBlock = {
    id: `new:block:${crypto.randomUUID()}`,
    tabId,
    label: kind === 'repeating' ? 'Повторяющийся блок' : 'Новый блок',
    kind,
    order: draft.blocks.length,
    system: false,
    visible: true,
    archived: false,
    access: inheritAccess(),
  }
  return { ...draft, blocks: [...draft.blocks, block] }
}

function moveBlock(draft: Draft, blockId: string, tabId: string): Draft {
  return {
    ...draft,
    blocks: draft.blocks.map((block) => block.id === blockId ? { ...block, tabId } : block),
    fields: draft.fields.map((field) => field.blockId === blockId ? { ...field, tabId } : field),
  }
}

function placeField(
  draft: Draft,
  fieldId: string,
  tabId: string,
  blockId: string | null,
  occupied: ReadonlySet<string>,
): Draft | 'placement_blocked' {
  const field = draft.fields.find((item) => item.id === fieldId)
  const host = blockId ? draft.blocks.find((item) => item.id === blockId && item.tabId === tabId) : undefined
  const nextBlock = host?.id ?? null
  if (field && occupied.has(field.id) && fieldMovesAcrossRepeat(draft.blocks, field.blockId, nextBlock)) return 'placement_blocked'
  return updateField(draft, fieldId, { tabId, blockId: nextBlock })
}

function moveWithin<T extends { id: string; order: number }>(items: T[], id: string, step: number, same: (item: T) => boolean): T[] {
  const group = items.filter(same).sort((left, right) => left.order - right.order)
  const index = group.findIndex((item) => item.id === id)
  const target = index + step
  if (index < 0 || target < 0 || target >= group.length) return items
  const next = [...group]
  const [item] = next.splice(index, 1)
  if (!item) return items
  next.splice(target, 0, item)
  const order = new Map(next.map((entry, position) => [entry.id, position]))
  return items.map((entry) => order.has(entry.id) ? { ...entry, order: order.get(entry.id) ?? entry.order } : entry)
}

function moveField(draft: Draft, fieldId: string, step: number): Draft {
  const field = draft.fields.find((item) => item.id === fieldId)
  if (!field) return draft
  return {
    ...draft,
    fields: moveWithin(draft.fields, fieldId, step, (item) => item.tabId === field.tabId && (item.blockId ?? null) === (field.blockId ?? null) && !item.archived),
  }
}

function moveBlockOrder(draft: Draft, blockId: string, step: number): Draft {
  const block = draft.blocks.find((item) => item.id === blockId)
  if (!block) return draft
  return {
    ...draft,
    blocks: moveWithin(draft.blocks, blockId, step, (item) => item.tabId === block.tabId && !item.archived),
  }
}

function moveView(setDraft: (draft: Draft) => void, draft: Draft, index: number, step: number) {
  const views = [...draft.sectionViews].sort((left, right) => left.order - right.order)
  const target = index + step
  if (target < 0 || target >= views.length) return
  const [item] = views.splice(index, 1)
  if (!item) return
  views.splice(target, 0, item)
  setDraft({ ...draft, sectionViews: views.map((view, order) => ({ ...view, order })) })
}

function dropField(draft: Draft, fieldId: string): Draft {
  return {
    ...draft,
    fields: draft.fields.filter((field) => field.id !== fieldId),
    columns: draft.columns.filter((column) => column !== fieldId),
  }
}

function dropBlock(draft: Draft, blockId: string): Draft {
  return {
    ...draft,
    blocks: draft.blocks.filter((block) => block.id !== blockId),
    fields: draft.fields.map((field) => field.blockId === blockId ? { ...field, blockId: null } : field),
  }
}

function hideOrDropTab(draft: Draft, tabId: string): Draft {
  const occupied = draft.fields.some((field) => field.tabId === tabId && !field.archived)
  if (occupied) return updateTab(draft, tabId, { visible: false })
  return {
    ...draft,
    tabs: draft.tabs.filter((tab) => tab.id !== tabId),
    blocks: draft.blocks.filter((block) => block.tabId !== tabId),
  }
}
