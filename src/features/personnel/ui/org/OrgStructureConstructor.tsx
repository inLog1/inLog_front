import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { personnelError, useSaveOrgStructureConfigMutation, type OrgStructureSnapshot } from '../../../../entities/personnel'
import { ORG_ICON_KEYS, ORG_TAB_KEYS, type OrgFieldKind, type OrgStructureConfig } from '../../../../entities/personnel/model/org-structure'
import { useUnsavedSource } from '../../../../shared/session/unsaved-work'
import { Button } from '../../../../shared/ui/button'
import { Checkbox } from '../../../../shared/ui/checkbox'
import { Input } from '../../../../shared/ui/input'
import { OrgStructureSection } from './OrgStructureSection'

const selectClass = 'flex h-9 w-full rounded-md border border-border bg-transparent px-3 text-sm'
type Area = 'types' | 'rules' | 'card' | 'registry' | 'preview'

export function OrgStructureConstructor({
  organizationId,
  data,
  onClose,
}: {
  organizationId: number
  data: OrgStructureSnapshot
  onClose: () => void
}) {
  const { t } = useTranslation()
  const initial = useMemo(() => data.config, [data.config])
  const [draft, setDraft] = useState<OrgStructureConfig>(initial)
  const [area, setArea] = useState<Area>('types')
  const [typeId, setTypeId] = useState(initial.nodeTypes[0]?.id ?? '')
  const [error, setError] = useState('')
  const [save, saveState] = useSaveOrgStructureConfigMutation()
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial)
  useUnsavedSource('org-structure-constructor', dirty)
  const usedTypeIds = new Set(data.nodes.map((node) => node.kindId).filter((id): id is string => Boolean(id)))

  const persist = async () => {
    if (saveState.isLoading) return
    setError('')
    try {
      await save({ organizationId, expectedRevision: data.config.revision, config: draft }).unwrap()
      toast.success(t('orgStructure.saved'))
      onClose()
    } catch (caught) {
      const parsed = personnelError(caught)
      const reasons = errorReasons(caught)
      setError([t(`orgStructure.errors.${parsed.code}`, { defaultValue: t('orgStructure.errors.generic') }), ...reasons].join(' '))
    }
  }

  const patchType = (id: string, patch: Partial<OrgStructureConfig['nodeTypes'][number]>) => {
    setDraft({ ...draft, nodeTypes: draft.nodeTypes.map((type) => type.id === id ? { ...type, ...patch } : type) })
  }

  const addType = () => {
    const id = `ont:${organizationId}:${crypto.randomUUID()}`
    const key = `type-${draft.nodeTypes.length + 1}`
    setDraft({
      ...draft,
      nodeTypes: [...draft.nodeTypes, {
        id,
        key,
        label: t('orgStructure.constructor.add-type'),
        description: '',
        iconKey: 'layers',
        order: draft.nodeTypes.length + 1,
        system: false,
        allowRoot: false,
        parentTypeIds: [],
        allowWorkplaces: false,
      }],
      tabs: [...draft.tabs, ...ORG_TAB_KEYS.map((keyName) => ({ typeId: id, key: keyName, visible: true }))],
    })
    setTypeId(id)
  }

  const removeType = (id: string) => {
    const type = draft.nodeTypes.find((item) => item.id === id)
    if (!type || type.system || usedTypeIds.has(id)) return
    const removedFields = new Set(draft.fields.filter((field) => field.typeId === id).map((field) => field.id))
    setDraft({
      ...draft,
      nodeTypes: draft.nodeTypes.filter((item) => item.id !== id).map((item) => ({ ...item, parentTypeIds: item.parentTypeIds.filter((parent) => parent !== id) })),
      fields: draft.fields.filter((field) => field.typeId !== id),
      columns: draft.columns.filter((column) => !removedFields.has(column.id)),
      tabs: draft.tabs.filter((tab) => tab.typeId !== id),
    })
  }

  const addField = () => {
    if (!typeId) return
    const id = `osf:${organizationId}:${crypto.randomUUID()}`
    setDraft({
      ...draft,
      fields: [...draft.fields, {
        id,
        typeId,
        key: `field-${draft.fields.length + 1}`,
        label: t('orgStructure.constructor.add-field'),
        kind: 'text',
        directoryKey: null,
        required: false,
        visible: true,
        editable: true,
        system: false,
        order: draft.fields.length + 1,
        archived: false,
      }],
    })
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <p className="px-6 pt-4 text-sm text-muted-foreground">{t('orgStructure.constructor.lead')}</p>
      <div className="flex gap-2 overflow-x-auto px-6 py-3">
        {(['types', 'rules', 'card', 'registry', 'preview'] as const).map((item) => (
          <Button key={item} type="button" size="sm" variant={area === item ? 'default' : 'outline'} onClick={() => setArea(item)}>
            {t(`orgStructure.constructor.${item}`)}
          </Button>
        ))}
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 pb-4">
        {area === 'types' ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">{t('orgStructure.constructor.system-note')}</p>
            {draft.nodeTypes.map((type) => (
              <div key={type.id} className="grid gap-2 rounded-lg border border-border p-3 md:grid-cols-2">
                <label className="grid gap-1 text-sm">
                  {t('orgStructure.name')}
                  <span className="ml-1 text-destructive" aria-hidden="true">*</span>
                  <Input value={type.label} onChange={(event) => patchType(type.id, { label: event.target.value })} />
                </label>
                <label className="grid gap-1 text-sm">
                  {t('orgStructure.constructor.description')}
                  <Input value={type.description} onChange={(event) => patchType(type.id, { description: event.target.value })} />
                </label>
                <label className="grid gap-1 text-sm">
                  {t('orgStructure.constructor.icon')}
                  <select className={selectClass} value={type.iconKey} onChange={(event) => patchType(type.id, { iconKey: event.target.value as typeof type.iconKey })}>
                    {ORG_ICON_KEYS.map((icon) => <option key={icon} value={icon}>{icon}</option>)}
                  </select>
                </label>
                <label className="grid gap-1 text-sm">
                  {t('orgStructure.constructor.column')}
                  <Input inputMode="numeric" value={String(type.order)} onChange={(event) => patchType(type.id, { order: Number(event.target.value) || type.order })} />
                </label>
                {type.system || usedTypeIds.has(type.id) ? <p className="text-xs text-muted-foreground">{t('orgStructure.constructor.used-type')}</p> : (
                  <Button type="button" variant="outline" onClick={() => removeType(type.id)}>{t('orgStructure.constructor.delete-type')}</Button>
                )}
              </div>
            ))}
            <Button type="button" variant="outline" onClick={addType}>{t('orgStructure.constructor.add-type')}</Button>
          </div>
        ) : null}
        {area === 'rules' ? draft.nodeTypes.map((type) => (
          <fieldset key={type.id} className="space-y-2 rounded-lg border border-border p-3">
            <legend className="px-1 text-sm font-medium">{type.label}</legend>
            <label className="flex items-center gap-2 text-sm"><Checkbox checked={type.allowRoot} onCheckedChange={(value) => patchType(type.id, { allowRoot: value === true })} />{t('orgStructure.constructor.allow-root')}</label>
            <label className="flex items-center gap-2 text-sm"><Checkbox checked={type.allowWorkplaces} onCheckedChange={(value) => patchType(type.id, { allowWorkplaces: value === true })} />{t('orgStructure.constructor.allow-workplaces')}</label>
            <p className="text-xs text-muted-foreground">{t('orgStructure.constructor.parents')}</p>
            {draft.nodeTypes.map((parent) => (
              <label key={parent.id} className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={type.parentTypeIds.includes(parent.id)}
                  onCheckedChange={(value) => patchType(type.id, {
                    parentTypeIds: value === true ? [...type.parentTypeIds, parent.id] : type.parentTypeIds.filter((id) => id !== parent.id),
                  })}
                />
                {parent.label}{parent.id === type.id ? ` (${type.label})` : ''}
              </label>
            ))}
          </fieldset>
        )) : null}
        {area === 'card' ? (
          <div className="space-y-3">
            <label className="grid gap-1 text-sm">
              {t('orgStructure.type')}
              <select className={selectClass} value={typeId} onChange={(event) => setTypeId(event.target.value)}>
                {draft.nodeTypes.map((type) => <option key={type.id} value={type.id}>{type.label}</option>)}
              </select>
            </label>
            {ORG_TAB_KEYS.map((key) => (
              <label key={key} className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={key === 'general' || draft.tabs.find((tab) => tab.typeId === typeId && tab.key === key)?.visible !== false}
                  disabled={key === 'general'}
                  onCheckedChange={(value) => setDraft({
                    ...draft,
                    tabs: draft.tabs.map((tab) => tab.typeId === typeId && tab.key === key ? { ...tab, visible: value === true } : tab),
                  })}
                />
                {t(`orgStructure.card-${key}`)}
              </label>
            ))}
            {draft.fields.filter((field) => field.typeId === typeId).map((field) => (
              <div key={field.id} className="grid gap-2 rounded-lg border border-border p-3">
                <Input value={field.label} onChange={(event) => {
                  const label = event.target.value
                  setDraft({
                    ...draft,
                    fields: draft.fields.map((item) => item.id === field.id ? { ...item, label } : item),
                    columns: draft.columns.map((column) => column.id === field.id ? { ...column, label } : column),
                  })
                }} />
                <select className={selectClass} value={field.kind} onChange={(event) => setDraft({ ...draft, fields: draft.fields.map((item) => item.id === field.id ? { ...item, kind: event.target.value as OrgFieldKind, directoryKey: event.target.value === 'directory' ? data.directories[0]?.key ?? null : null } : item) })}>
                  <option value="text">text</option>
                  <option value="number">number</option>
                  <option value="directory">{t('orgStructure.constructor.directory')}</option>
                </select>
                {field.kind === 'directory' ? (
                  <select className={selectClass} value={field.directoryKey ?? ''} onChange={(event) => setDraft({ ...draft, fields: draft.fields.map((item) => item.id === field.id ? { ...item, directoryKey: event.target.value } : item) })}>
                    {data.directories.map((directory) => <option key={directory.key} value={directory.key}>{directory.title}</option>)}
                  </select>
                ) : null}
                <label className="flex items-center gap-2 text-sm"><Checkbox checked={field.required} onCheckedChange={(value) => setDraft({ ...draft, fields: draft.fields.map((item) => item.id === field.id ? { ...item, required: value === true } : item) })} />{t('orgStructure.constructor.required')}</label>
                <label className="flex items-center gap-2 text-sm"><Checkbox checked={field.visible} onCheckedChange={(value) => setDraft({ ...draft, fields: draft.fields.map((item) => item.id === field.id ? { ...item, visible: value === true } : item) })} />{t('orgStructure.constructor.visible')}</label>
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={draft.columns.some((column) => column.id === field.id)}
                    onCheckedChange={(value) => setDraft({
                      ...draft,
                      columns: value === true
                        ? [...draft.columns, { id: field.id, label: field.label, visible: true, order: draft.columns.reduce((max, column) => Math.max(max, column.order), 0) + 1 }]
                        : draft.columns.filter((column) => column.id !== field.id),
                    })}
                  />
                  {t('orgStructure.constructor.column-field')}
                </label>
                <label className="flex items-center gap-2 text-sm"><Checkbox checked={field.editable} onCheckedChange={(value) => setDraft({ ...draft, fields: draft.fields.map((item) => item.id === field.id ? { ...item, editable: value === true } : item) })} />{t('orgStructure.constructor.editable')}</label>
                <Button type="button" variant="outline" onClick={() => setDraft({
                  ...draft,
                  fields: draft.fields.filter((item) => item.id !== field.id),
                  searchFieldIds: draft.searchFieldIds.filter((id) => id !== field.id),
                  columns: draft.columns.filter((column) => column.id !== field.id),
                })}>{t('orgStructure.constructor.delete-field')}</Button>
              </div>
            ))}
            <Button type="button" variant="outline" onClick={addField}>{t('orgStructure.constructor.add-field')}</Button>
          </div>
        ) : null}
        {area === 'registry' ? (
          <div className="space-y-3">
            {draft.columns.map((column) => (
              <div key={column.id} className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox checked={column.visible} disabled={column.id === 'name'} onCheckedChange={(value) => setDraft({ ...draft, columns: draft.columns.map((item) => item.id === column.id ? { ...item, visible: value === true } : item) })} />
                  {column.label}
                </label>
                <Input className="max-w-xs" value={column.label} onChange={(event) => setDraft({ ...draft, columns: draft.columns.map((item) => item.id === column.id ? { ...item, label: event.target.value } : item) })} />
                <Button type="button" size="sm" variant="outline" onClick={() => moveColumn(setDraft, draft, column.id, -1)}>↑</Button>
                <Button type="button" size="sm" variant="outline" onClick={() => moveColumn(setDraft, draft, column.id, 1)}>↓</Button>
              </div>
            ))}
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">{t('orgStructure.constructor.metrics')}</legend>
              <p className="text-xs text-muted-foreground">{t('orgStructure.constructor.metrics-help')}</p>
              {(['staff', 'actual', 'occupancy'] as const).map((key) => (
                <label key={key} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={draft.metrics[key]} onCheckedChange={(value) => setDraft({ ...draft, metrics: { ...draft.metrics, [key]: value === true } })} />
                  {t(`orgStructure.metrics-${key}`)}
                </label>
              ))}
            </fieldset>
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">{t('orgStructure.constructor.search')}</legend>
              {draft.fields.map((field) => (
                <label key={field.id} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={draft.searchFieldIds.includes(field.id)} onCheckedChange={(value) => setDraft({
                    ...draft,
                    searchFieldIds: value === true ? [...draft.searchFieldIds, field.id] : draft.searchFieldIds.filter((id) => id !== field.id),
                  })} />
                  {field.label}
                </label>
              ))}
            </fieldset>
          </div>
        ) : null}
        {area === 'preview' ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">{t('orgStructure.constructor.preview-note')}</p>
            <OrgStructureSection organizationId={organizationId} previewConfig={draft} />
          </div>
        ) : null}
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
      </div>
      <footer className="flex justify-end gap-2 border-t border-border px-6 py-3">
        {dirty ? <span className="mr-auto self-center text-xs text-muted-foreground">{t('personnel.constructor.dirty')}</span> : null}
        <Button type="button" variant="outline" onClick={onClose}>{t('orgStructure.cancel')}</Button>
        <Button type="button" disabled={saveState.isLoading || !dirty} onClick={() => void persist()}>{t('orgStructure.save')}</Button>
      </footer>
    </div>
  )
}

function moveColumn(
  setDraft: (config: OrgStructureConfig) => void,
  draft: OrgStructureConfig,
  id: OrgStructureConfig['columns'][number]['id'],
  direction: -1 | 1,
) {
  const columns = [...draft.columns].sort((a, b) => a.order - b.order)
  const index = columns.findIndex((column) => column.id === id)
  const target = index + direction
  if (index < 0 || target < 0 || target >= columns.length) return
  const current = columns[index]
  const swap = columns[target]
  if (!current || !swap) return
  setDraft({
    ...draft,
    columns: draft.columns.map((column) => {
      if (column.id === current.id) return { ...column, order: swap.order }
      if (column.id === swap.id) return { ...column, order: current.order }
      return column
    }),
  })
}

function errorReasons(error: unknown): string[] {
  if (!error || typeof error !== 'object' || !('data' in error)) return []
  const data = (error as { data?: { reasons?: unknown } }).data
  return Array.isArray(data?.reasons) ? data.reasons.filter((item): item is string => typeof item === 'string') : []
}
