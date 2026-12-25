import { useState } from 'react'
import { Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useGetAdminPanelNodesQuery, useGetAdminPanelGroupsQuery } from '../../../../entities/admin/model/adminSlice'
import { constructorReadKey, describeConstructorRead, type ConstructorReadBinding } from '../../../../entities/sample'
import { directoryBelongsToSection } from '../../../../entities/personnel/model/directory-sections'
import { useGetDirectoriesQuery } from '../../../../entities/personnel/model/personnelApi'
import type { CatalogAttributeType } from '../../../../entities/personnel/model/types'
import { CreateDirectoryDialog } from '../../../../features/reference'
import { existingSampleFieldGroups } from '../model/sample-field-sources'
import { sampleFieldType } from '../model/catalog-fields'
import type { SampleRegistryConfig, SampleRegistryField } from '../model/registry-config'
import { sampleSchemaGroups } from '../model/sample-schema'
import { Input } from '../../../../shared/ui/input'
import { Button } from '../../../../shared/ui/button'
import { Checkbox } from '../../../../shared/ui/checkbox'
import { ConstructorReadPicker } from './ConstructorReadPicker'
import { SampleSelect } from './SampleSelect'

type Source = 'card' | 'directory' | 'constructor'
const LIST = '__list__'

export function SampleFieldSourceForm({ organizationId, config, existing, onSave, onCancel, allowVisibility = false, fixedSection, hideRequired = false, groupOptions }: { organizationId: number; config: SampleRegistryConfig; existing?: SampleRegistryField; onSave: (field: SampleRegistryField) => void; onCancel?: () => void; allowVisibility?: boolean; fixedSection?: string; hideRequired?: boolean; groupOptions?: { value: string; label: string }[] }) {
  const { t } = useTranslation()
  const tr = (key: string) => t('samples.field-source.' + key)
  const [source, setSource] = useState<Source>(existing?.constructorRead ? 'constructor' : existing?.attributeId || existing?.directoryId ? 'directory' : 'card')
  const query = useGetDirectoriesQuery({ organizationId }, { skip: source !== 'directory', refetchOnMountOrArgChange: true })
  const nodes = useGetAdminPanelNodesQuery({ organizationId }, { skip: source !== 'constructor', refetchOnMountOrArgChange: true })
  const fields = useGetAdminPanelGroupsQuery({ organizationId }, { skip: source !== 'constructor', refetchOnMountOrArgChange: true })
  const [directoryMode, setDirectoryMode] = useState<'catalog' | 'values'>(existing ? 'values' : 'catalog')
  const [catalogGroup, setCatalogGroup] = useState('')
  const [catalogFieldId, setCatalogFieldId] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [label, setLabel] = useState(existing?.label ?? '')
  const [type, setType] = useState<CatalogAttributeType>(existing?.type === 'document' ? 'file' : existing?.type === 'number' || existing?.type === 'date' || existing?.type === 'checkbox' || existing?.type === 'phone' || existing?.type === 'email' ? existing.type : 'text')
  const placementGroups = groupOptions ?? sampleSchemaGroups(config, true).map(item => ({ value: item.id, label: item.label }))
  const [group, setGroup] = useState(fixedSection ?? existing?.section ?? (placementGroups.some(item => item.value === 'receipt') ? 'receipt' : placementGroups[0]?.value ?? ''))
  const [attributeId, setAttributeId] = useState(existing?.attributeId ?? LIST)
  const [directoryId, setDirectoryId] = useState(existing?.attributeDirectoryId ?? existing?.directoryId ?? '')
  const [constructorRead, setConstructorRead] = useState(existing?.constructorRead)
  const [visible, setVisible] = useState(existing?.visible ?? true)
  const [required, setRequired] = useState(existing?.requiredOverride ?? Boolean(existing?.required))
  const [error, setError] = useState('')
  const directories = (query.currentData?.directories ?? []).filter(directory => !directory.archived && directory.permissions.read && directoryBelongsToSection(directory, 'samples'))
  const directory = directories.find(item => item.id === directoryId)
  const attribute = directory?.fields.find(item => item.id === attributeId && !item.archived)
  const schema = { nodes: nodes.currentData ?? [], fields: fields.currentData ?? [] }
  const picked = constructorRead && describeConstructorRead(schema, constructorRead)
  const catalogMode = source === 'directory' && directoryMode === 'catalog'
  const directoryModeActive = source === 'directory' && directoryMode === 'values'
  const catalogGroups = existingSampleFieldGroups(config, allowVisibility && !existing)
  const activeCatalogGroup = catalogGroups.find(item => item.id === catalogGroup) ?? catalogGroups[0]
  const catalogField = activeCatalogGroup?.fields.find(item => item.id === catalogFieldId && item.available)
  const loading = directoryModeActive ? !query.isError && (query.isFetching || !query.currentData) : source === 'constructor' && !nodes.isError && !fields.isError && (nodes.isFetching || fields.isFetching || !nodes.currentData || !fields.currentData)
  const failed = directoryModeActive ? query.isError : source === 'constructor' && (nodes.isError || fields.isError)
  const sameDirectoryBinding = existing && (existing.attributeDirectoryId ?? existing.directoryId) === directoryId && (existing.attributeId ?? LIST) === attributeId

  function save() {
    setError('')
    if (catalogMode) {
      const current = config.fields.find(field => field.id === catalogField?.id && !field.archived && !field.visible)
      if (!current || !allowVisibility || existing) { setError(tr('catalog-unavailable')); return }
      onSave({ ...current, visible: true })
      return
    }
    let binding: Partial<SampleRegistryField>
    let title: string
    if (source === 'card') {
      title = label.trim()
      if (!title) { setError(tr('name-required')); return }
      binding = { source: 'card', type: existing?.type ?? sampleFieldType(type) }
    } else if (source === 'directory') {
      if (!directory || (attributeId !== LIST && !attribute)) { setError(tr('directory-required')); return }
      const inheritedType = attribute ? sampleFieldType(attribute.type) : 'select'
      if (existing && existing.type !== inheritedType) { setError(tr('type-locked')); return }
      if (attribute && config.fields.some(field => field.id !== existing?.id && field.attributeId === attribute.id)) { setError(tr('already-added')); return }
      title = sameDirectoryBinding && existing.customLabel ? existing.label : attribute?.label ?? directory.title
      binding = attribute
        ? { source: 'attribute', attributeId: attribute.id, attributeDirectoryId: directory.id, type: inheritedType, constraints: attribute.constraints, sourceName: attribute.label, sourceLabel: directory.title + ' → ' + attribute.label }
        : { source: 'directory', directoryId: directory.id, type: 'select', sourceName: directory.title, sourceLabel: directory.title }
      binding.customLabel = Boolean(sameDirectoryBinding && existing.customLabel)
      binding.sourceState = 'active'
    } else {
      if (!constructorRead || !picked) { setError(tr('constructor-required')); return }
      if (config.fields.some(field => field.id !== existing?.id && field.constructorRead && constructorReadKey(field.constructorRead) === constructorReadKey(constructorRead))) { setError(tr('already-added')); return }
      title = existing?.customLabel ? existing.label : picked.label
      binding = { source: 'constructor', constructorRead, type: picked.type, filterType: picked.type === 'select' ? 'text' : picked.type, sourceName: picked.label, sourceLabel: picked.sourceLabel, sourceState: 'active', customLabel: Boolean(existing?.customLabel) }
    }
    const mandatory = !hideRequired && source !== 'constructor' && required
    onSave({ ...existing, id: existing?.id ?? `custom-${crypto.randomUUID()}`, label: title, section: fixedSection ?? group, type: existing?.type ?? 'text', source: 'card', visible: allowVisibility ? visible : existing?.visible ?? true, filterable: existing?.filterable ?? true, sortable: existing?.sortable ?? true,
      attributeId: undefined, attributeDirectoryId: undefined, directoryId: undefined, constructorRead: undefined,
      sourceName: undefined, sourceLabel: undefined, sourceState: undefined, customLabel: undefined, constraints: undefined, archived: existing?.archived ?? false, ...binding, required: mandatory, requiredOverride: mandatory })
  }

  function selectSource(next: string) {
    setSource(next as Source); setError(''); setDirectoryId(''); setAttributeId(LIST); setConstructorRead(undefined); setCatalogFieldId('')
  }

  const chooseConstructor = (binding: ConstructorReadBinding | undefined) => { setConstructorRead(binding); setError('') }
  const canCreateDirectory = query.currentData?.permissions.structure === true
  const isDuplicateAttribute = (id: string) => config.fields.some(field => field.id !== existing?.id && field.attributeId === id)
  const canSave = !loading && !failed && (
    source === 'card' ? Boolean(label.trim()) : source === 'constructor' ? Boolean(picked) : catalogMode ? Boolean(catalogField) : Boolean(directory && (attributeId === LIST || attribute && !isDuplicateAttribute(attribute.id)))
  )

  return <fieldset className="mb-5 space-y-4 rounded-lg border border-border bg-muted/20 p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-sm font-semibold">{tr(existing ? 'edit' : 'add')}</h3>
    </div>
    <label className="grid gap-1.5 text-sm font-medium sm:max-w-sm">{tr('source')}
      <SampleSelect aria-label={tr('source')} value={source} disabled={Boolean(existing?.constructorRead)} options={[
        { value: 'card', label: tr('card') }, { value: 'directory', label: tr('directory') },
        { value: 'constructor', label: tr('constructor'), disabled: Boolean(existing && !existing.constructorRead) },
      ]} onChange={selectSource} />
    </label>

    {source === 'card' ? <div className="grid gap-3 sm:grid-cols-2">
      <label className="grid gap-1.5 text-sm font-medium">{tr('name')}<Input aria-label={tr('name')} value={label} onChange={event => setLabel(event.target.value)} /></label>
      <label className="grid gap-1.5 text-sm font-medium">{tr('type')}<SampleSelect aria-label={tr('type')} value={type} disabled={Boolean(existing)} options={(['text', 'textarea', 'number', 'date', 'checkbox', 'file', 'phone', 'email'] as const).map(value => ({ value, label: tr('type-' + value) }))} onChange={value => setType(value as CatalogAttributeType)} /></label>
    </div> : source === 'directory' ? <div className="space-y-3 rounded-md border border-border bg-card p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1" role="group" aria-label={tr('choose-source-kind')}>
          {!existing && <Button type="button" size="sm" variant={directoryMode === 'catalog' ? 'secondary' : 'ghost'} aria-pressed={directoryMode === 'catalog'} onClick={() => { setDirectoryMode('catalog'); setError('') }}>{tr('catalog-fields')}</Button>}
          <Button type="button" size="sm" variant={directoryMode === 'values' ? 'secondary' : 'ghost'} aria-pressed={directoryMode === 'values'} onClick={() => { setDirectoryMode('values'); setError('') }}>{tr('value-directories')}</Button>
        </div>
        {canCreateDirectory && <Button type="button" size="sm" variant="outline" onClick={() => setCreateOpen(true)}><Plus className="mr-1.5 h-4 w-4" />{tr('create-directory')}</Button>}
      </div>
      {catalogMode ? <>
        {catalogGroups.length ? <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1.5 text-sm font-medium">{tr('catalog-group')}
            <SampleSelect aria-label={tr('catalog-group')} value={activeCatalogGroup?.id ?? ''} options={catalogGroups.map(item => ({ value: item.id, label: item.label }))} onChange={id => { setCatalogGroup(id); setCatalogFieldId(''); setError('') }} />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">{tr('catalog-field')}
            <SampleSelect aria-label={tr('catalog-field')} value={catalogFieldId} emptyLabel={tr('choose-catalog-field')} options={(activeCatalogGroup?.fields ?? []).map(field => ({ value: field.id, label: field.available ? field.label : field.label + ' · ' + tr('added'), disabled: !field.available }))} onChange={id => { setCatalogFieldId(id); setError('') }} />
          </label>
        </div> : <p role="status" className="text-sm text-muted-foreground">{tr('no-catalog-fields')}</p>}
        <p className="text-xs text-muted-foreground">{tr(allowVisibility ? 'catalog-table-help' : 'catalog-card-help')}</p>
      </> : <>
        {!loading && !failed && (directories.length ? <div className={directory ? "grid gap-3 sm:grid-cols-2" : "grid gap-3"}>
          <label className="grid gap-1.5 text-sm font-medium">{tr('directory')}
            <SampleSelect aria-label={tr('choose-directory')} value={directoryId} emptyLabel={tr('choose-directory')} options={directories.map(item => ({ value: item.id, label: item.title }))} onChange={value => { setDirectoryId(value); setAttributeId(LIST); setError('') }} />
          </label>
          {directory && <label className="grid gap-1.5 text-sm font-medium">{tr('connect')}
            <SampleSelect aria-label={tr('connect')} value={attributeId} options={[{ value: LIST, label: tr('list') }, ...directory.fields.filter(field => !field.archived).map(field => ({ value: field.id, label: field.label + (isDuplicateAttribute(field.id) ? ' · ' + tr('added') : ''), disabled: isDuplicateAttribute(field.id) }))]} onChange={value => { setAttributeId(value); setError('') }} />
          </label>}
        </div> : <p role="status" className="text-sm text-muted-foreground">{tr('no-directory')}{!canCreateDirectory ? ' ' + tr('create-no-permission') : ''}</p>)}
        {directory && <p className="text-xs text-muted-foreground">{tr('inherit')}</p>}
      </>}
      {createOpen && <CreateDirectoryDialog organizationId={organizationId} open={createOpen} fixedSection="samples" onOpenChange={setCreateOpen} onCreated={id => { setDirectoryMode('values'); setDirectoryId(id); setAttributeId(LIST); setError(''); void query.refetch() }} />}
    </div> : !loading && !failed ? <div className="rounded-md border border-border p-3">
      <ConstructorReadPicker schema={schema} config={{ ...config, fields: config.fields.filter(field => field.id !== existing?.id) }} value={constructorRead} lockRoot={Boolean(existing?.constructorRead)} onChange={chooseConstructor} />
    </div> : null}

    {loading ? <p role="status" className="text-sm text-muted-foreground">{tr('loading')}</p> : null}
    {failed ? <p role="alert" className="text-sm text-destructive">{tr('load-error')} <Button type="button" variant="link" onClick={() => { if (source === 'directory') void query.refetch(); else { void nodes.refetch(); void fields.refetch() } }}>{t('samples.retry')}</Button></p> : null}

    {!catalogMode && (!fixedSection || source !== 'constructor' && !hideRequired || allowVisibility) && <div className="space-y-3 border-t border-border pt-3">
      {!fixedSection && <label className="grid gap-1.5 text-sm font-medium sm:max-w-sm">{tr('group')}<SampleSelect aria-label={tr('group')} value={group} options={placementGroups} onChange={setGroup} /></label>}
      {(source !== 'constructor' && !hideRequired || allowVisibility) && <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        {source !== 'constructor' && !hideRequired && <label className="flex items-center gap-2 text-sm"><Checkbox aria-label={t('samples.required')} checked={required} onCheckedChange={checked => setRequired(checked === true)} />{t('samples.required')}</label>}
        {allowVisibility && <label className="flex items-center gap-2 text-sm"><Checkbox aria-label={tr('visible')} checked={visible} onCheckedChange={checked => setVisible(checked === true)} />{tr('visible')}</label>}
      </div>}
    </div>}
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    <div className="flex flex-wrap gap-2"><Button type="button" size="sm" disabled={!canSave} onClick={save}>{tr(existing ? 'save' : catalogMode && allowVisibility ? 'show-existing' : 'add')}</Button>{onCancel ? <Button type="button" variant="outline" size="sm" onClick={onCancel}>{t('samples.settings.cancel')}</Button> : null}</div>
  </fieldset>
}
