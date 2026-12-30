import { useState } from 'react'
import { Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useGetAdminPanelNodesQuery, useGetAdminPanelGroupsQuery } from '../../../../entities/admin/model/adminSlice'
import { constructorReadKey, describeConstructorRead, sampleFieldTypeLockReason, sampleFieldTypeLocked, type ConstructorReadBinding } from '../../../../entities/sample'
import type { SampleRegistryFieldType } from '../model/registry-config'
import { directoryBelongsToSection } from '../../../../entities/personnel/model/directory-sections'
import { useGetDirectoriesQuery } from '../../../../entities/personnel/model/personnelApi'
import type { CatalogAttributeType, DirectoryAttributeConstraints } from '../../../../entities/personnel/model/types'
import { AttributeFieldConstraints, CreateDirectoryDialog, DirectorySourceActions } from '../../../../features/reference'
import { directoryFieldDisplayName, existingSampleFieldGroups } from '../model/sample-field-sources'
import { sampleFieldType } from '../model/catalog-fields'
import type { SampleRegistryConfig, SampleRegistryField } from '../model/registry-config'
import { sampleSchemaGroups } from '../model/sample-schema'
import { Input } from '../../../../shared/ui/input'
import { Button } from '../../../../shared/ui/button'
import { Checkbox } from '../../../../shared/ui/checkbox'
import { RadioGroup, RadioGroupItem } from '../../../../shared/ui/radio-group'
import { ConstructorReadPicker } from './ConstructorReadPicker'
import { SampleSelect } from './SampleSelect'

type Source = 'card' | 'directory' | 'constructor'
const LIST = '__list__'

function catalogTypeOf(field?: SampleRegistryField): CatalogAttributeType | 'select' {
  if (!field) return 'text'
  if (field.type === 'select') return 'select'
  if (field.type === 'document') return 'file'
  if (field.type === 'number' || field.type === 'date' || field.type === 'checkbox' || field.type === 'phone' || field.type === 'email') return field.type
  return 'text'
}

export function SampleFieldSourceForm({ organizationId, config, existing, onSave, onCancel, allowVisibility = false, fixedSection, hideRequired = false, groupOptions, embedded = false }: { organizationId: number; config: SampleRegistryConfig; existing?: SampleRegistryField; onSave: (field: SampleRegistryField) => void; onCancel?: () => void; allowVisibility?: boolean; fixedSection?: string; hideRequired?: boolean; groupOptions?: { value: string; label: string }[]; embedded?: boolean }) {
  const { t } = useTranslation()
  const tr = (key: string) => t('samples.field-source.' + key)
  const typeLocked = Boolean(existing && sampleFieldTypeLocked(existing))
  const lockReason = existing ? sampleFieldTypeLockReason(existing) : null
  const [source, setSource] = useState<Source>(existing?.constructorRead ? 'constructor' : existing?.attributeId || existing?.directoryId || existing?.type === 'select' ? 'directory' : 'card')
  const [type, setType] = useState<CatalogAttributeType | 'select'>(catalogTypeOf(existing))
  const query = useGetDirectoriesQuery({ organizationId }, { skip: source !== 'directory' && type !== 'select', refetchOnMountOrArgChange: true })
  const nodes = useGetAdminPanelNodesQuery({ organizationId }, { skip: source !== 'constructor', refetchOnMountOrArgChange: true })
  const fields = useGetAdminPanelGroupsQuery({ organizationId }, { skip: source !== 'constructor', refetchOnMountOrArgChange: true })
  const [directoryMode, setDirectoryMode] = useState<'catalog' | 'values'>(existing ? 'values' : 'catalog')
  const [catalogGroup, setCatalogGroup] = useState('')
  const [catalogFieldId, setCatalogFieldId] = useState('')
  const [catalogCreate, setCatalogCreate] = useState(false)
  const [showAdded, setShowAdded] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [label, setLabel] = useState(existing?.label ?? '')
  const [directoryName, setDirectoryName] = useState<string | undefined>(existing?.customLabel ? existing.label : undefined)
  const placementGroups = groupOptions ?? sampleSchemaGroups(config, true).map(item => ({ value: item.id, label: item.label }))
  const [group, setGroup] = useState(fixedSection ?? existing?.section ?? (placementGroups.some(item => item.value === 'receipt') ? 'receipt' : placementGroups[0]?.value ?? ''))
  const [attributeId, setAttributeId] = useState(existing?.attributeId ?? LIST)
  const [directoryId, setDirectoryId] = useState(existing?.attributeDirectoryId ?? existing?.directoryId ?? '')
  const [constructorRead, setConstructorRead] = useState(existing?.constructorRead)
  const [constructorFill, setConstructorFill] = useState(existing?.constructorRead ? existing.constructorFill !== false : true)
  const [visible, setVisible] = useState(existing?.visible ?? true)
  const [required, setRequired] = useState(existing?.requiredOverride ?? Boolean(existing?.required))
  const [constraints, setConstraints] = useState<DirectoryAttributeConstraints>(existing?.constraints ?? {})
  const [error, setError] = useState('')
  const directories = (query.currentData?.directories ?? []).filter(directory => !directory.archived && directory.permissions.read && directoryBelongsToSection(directory, 'samples'))
  const directory = directories.find(item => item.id === directoryId)
  const attribute = directory?.fields.find(item => item.id === attributeId && !item.archived)
  const schema = { nodes: nodes.currentData ?? [], fields: fields.currentData ?? [] }
  const picked = constructorRead && describeConstructorRead(schema, constructorRead)
  const catalogMode = source === 'directory' && directoryMode === 'catalog'
  const directoryModeActive = (source === 'directory' || type === 'select') && directoryMode === 'values'
  const catalogGroups = existingSampleFieldGroups(config, allowVisibility && !existing).filter(item => !fixedSection || fixedSection === item.id)
  const activeCatalogGroup = catalogGroups.find(item => item.id === catalogGroup) ?? catalogGroups[0]
  const catalogField = activeCatalogGroup?.fields.find(item => item.id === catalogFieldId && item.available)
  const catalogAvailable = activeCatalogGroup?.fields.some(item => item.available) ?? false
  const creatingCatalogField = catalogMode && catalogCreate
  const creatingOwnField = (source === 'card' && type !== 'select') || creatingCatalogField
  const choosingSelect = type === 'select' && source !== 'constructor' && !existing?.attributeId
  const sourceName = attribute?.label ?? directory?.title ?? ''
  const displayName = directoryFieldDisplayName(sourceName, directoryName)
  const loading = directoryModeActive ? !query.isError && (query.isFetching || !query.currentData) : source === 'constructor' && !nodes.isError && !fields.isError && (nodes.isFetching || fields.isFetching || !nodes.currentData || !fields.currentData)
  const failed = directoryModeActive ? query.isError : source === 'constructor' && (nodes.isError || fields.isError)
  const ownConstraints = creatingOwnField && type !== 'select' && type !== 'checkbox'

  function save() {
    setError('')
    if (catalogMode && !catalogCreate && !choosingSelect) {
      const current = config.fields.find(field => field.id === catalogField?.id && !field.archived && !field.visible)
      if (!current || !allowVisibility || existing) { setError(tr('catalog-unavailable')); return }
      onSave({ ...current, visible: true })
      return
    }
    let binding: Partial<SampleRegistryField>
    let title: string
    if (creatingOwnField) {
      title = label.trim()
      if (!title) { setError(tr('name-required')); return }
      binding = {
        source: 'card',
        type: typeLocked ? existing?.type ?? 'text' : sampleFieldType(type as CatalogAttributeType),
        constraints: typeLocked ? existing?.constraints : constraints,
        directoryId: undefined,
        attributeId: undefined,
        attributeDirectoryId: undefined,
        filterDirectoryId: undefined,
        filterOptions: undefined,
      }
    } else if (source === 'directory' || choosingSelect) {
      if (!directory || (attributeId !== LIST && !attribute)) { setError(tr('directory-required')); return }
      const inheritedType = attribute ? sampleFieldType(attribute.type) : 'select'
      if (existing && typeLocked && existing.type !== inheritedType) { setError(tr('type-locked')); return }
      if (attribute && config.fields.some(field => field.id !== existing?.id && field.attributeId === attribute.id)) { setError(tr('already-added')); return }
      title = displayName.label
      if (!title) { setError(tr('name-required')); return }
      binding = attribute
        ? { source: 'attribute', attributeId: attribute.id, attributeDirectoryId: directory.id, type: inheritedType, constraints: attribute.constraints, sourceName: attribute.label, sourceLabel: directory.title + ' → ' + attribute.label }
        : { source: 'directory', directoryId: directory.id, type: 'select', sourceName: directory.title, sourceLabel: directory.title, constraints: undefined }
      binding.customLabel = displayName.customLabel
      binding.sourceState = 'active'
    } else {
      if (!constructorRead || !picked) { setError(tr('constructor-required')); return }
      if (constructorFill && config.constructorRegistration) { setError(t('samples.constructor-fill.conflict')); return }
      if (config.fields.some(field => field.id !== existing?.id && field.constructorRead && constructorReadKey(field.constructorRead) === constructorReadKey(constructorRead))) { setError(tr('already-added')); return }
      title = existing?.customLabel ? existing.label : picked.label
      binding = { source: 'constructor', constructorRead, constructorFill, type: picked.type, filterType: picked.type === 'select' ? 'text' : picked.type, filterOptions: picked.field.dropdown_choices?.length ? picked.field.dropdown_choices : undefined, sourceName: picked.label, sourceLabel: picked.sourceLabel, sourceState: 'active', customLabel: Boolean(existing?.customLabel) }
    }
    const mandatory = !hideRequired && source !== 'constructor' && required
    onSave({ ...existing, id: existing?.id ?? `custom-${crypto.randomUUID()}`, label: title, section: fixedSection ?? (creatingCatalogField ? activeCatalogGroup?.id ?? group : group), type: (binding.type ?? existing?.type ?? 'text') as SampleRegistryFieldType, source: 'card', visible: allowVisibility ? visible : existing?.visible ?? true, filterable: existing?.filterable ?? true, sortable: existing?.sortable ?? true,
      attributeId: undefined, attributeDirectoryId: undefined, directoryId: undefined, constructorRead: undefined, constructorFill: undefined,
      sourceName: undefined, sourceLabel: undefined, sourceState: undefined, customLabel: undefined, constraints: undefined, archived: existing?.archived ?? false, ...binding, required: mandatory, requiredOverride: mandatory })
  }

  function selectSource(next: string) {
    setSource(next as Source); setError(''); setDirectoryId(''); setAttributeId(LIST); setDirectoryName(undefined); setConstructorRead(undefined); setCatalogFieldId(''); setCatalogCreate(false); setShowAdded(false)
  }

  function changeType(value: string) {
    const next = value as CatalogAttributeType | 'select'
    setType(next)
    setConstraints({})
    if (next === 'select') {
      setSource('directory')
      setDirectoryMode('values')
    } else if (!typeLocked && !existing?.attributeId) {
      setSource('card')
    }
    setError('')
  }

  const chooseConstructor = (binding: ConstructorReadBinding | undefined) => { setConstructorRead(binding); setError('') }
  const canCreateDirectory = query.currentData?.permissions.structure === true
  const isDuplicateAttribute = (id: string) => config.fields.some(field => field.id !== existing?.id && field.attributeId === id)
  const canSave = !loading && !failed && (
    creatingOwnField ? Boolean(label.trim() && (!creatingCatalogField || activeCatalogGroup)) : source === 'constructor' ? Boolean(picked) : catalogMode && !choosingSelect ? Boolean(catalogField) : Boolean(directory && displayName.label && (attributeId === LIST || attribute && !isDuplicateAttribute(attribute.id)))
  )

  const newFieldInputs = <div className="grid gap-3 sm:grid-cols-2">
    <label className="grid gap-1.5 text-sm font-medium">{tr('name')}<Input aria-label={tr('name')} aria-required="true" autoFocus={creatingCatalogField || !existing} maxLength={200} value={label} onChange={event => setLabel(event.target.value)} /></label>
    <label className="grid gap-1.5 text-sm font-medium">{tr('type')}<SampleSelect aria-label={tr('type')} value={type} disabled={typeLocked} options={(['text', 'textarea', 'number', 'date', 'checkbox', 'file', 'phone', 'email', 'select'] as const).map(value => ({ value, label: tr('type-' + value) }))} onChange={changeType} /></label>
  </div>

  return <form onSubmit={event => { event.preventDefault(); if (canSave) save() }} onKeyDown={event => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
    if (!(event.target instanceof HTMLInputElement)) return
    event.preventDefault()
    if (canSave) save()
  }}>
  <fieldset className={embedded ? 'space-y-4' : 'mb-5 space-y-4 rounded-lg border border-border bg-muted/20 p-4'}>
    {embedded ? null : <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-sm font-semibold">{tr(existing ? 'edit' : 'add')}</h3>
    </div>}
    <label className="grid gap-1.5 text-sm font-medium sm:max-w-sm">{tr('source')}
      <SampleSelect aria-label={tr('source')} value={source} disabled={Boolean(existing?.constructorRead) || typeLocked && existing?.id === 'sampleType'} options={[
        { value: 'card', label: tr('card') }, { value: 'directory', label: tr('directory') },
        { value: 'constructor', label: tr('constructor'), disabled: Boolean(existing && !existing.constructorRead) },
      ]} onChange={selectSource} />
    </label>

    {lockReason ? <p className="text-sm text-muted-foreground">{tr('type-lock-' + lockReason)}</p> : null}
    {source === 'card' && type !== 'select' ? newFieldInputs : source === 'directory' || type === 'select' ? <div className="space-y-3 rounded-md border border-border bg-card p-3">
      {type === 'select' && source !== 'constructor' ? newFieldInputs : existing && source === 'directory' && type !== 'select' ? newFieldInputs : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1" role="group" aria-label={tr('choose-source-kind')}>
          {!existing && <Button type="button" size="sm" variant={directoryMode === 'catalog' ? 'secondary' : 'ghost'} aria-pressed={directoryMode === 'catalog'} onClick={() => { setDirectoryMode('catalog'); setError('') }}>{tr('catalog-fields')}</Button>}
          <Button type="button" size="sm" variant={directoryMode === 'values' ? 'secondary' : 'ghost'} aria-pressed={directoryMode === 'values'} onClick={() => { setDirectoryMode('values'); setError('') }}>{tr('value-directories')}</Button>
        </div>
        {canCreateDirectory && <Button type="button" size="sm" variant="outline" onClick={() => setCreateOpen(true)}><Plus className="mr-1.5 h-4 w-4" />{tr('create-directory')}</Button>}
      </div>
      {catalogMode ? <>
        {catalogGroups.length ? <div className="space-y-3">
          <div className={!catalogCreate && (catalogAvailable || showAdded) ? "grid gap-3 sm:grid-cols-2" : "grid gap-3"}>
            <label className="grid gap-1.5 text-sm font-medium">{tr('catalog-group')}
              <SampleSelect aria-label={tr('catalog-group')} value={activeCatalogGroup?.id ?? ''} options={catalogGroups.map(item => ({ value: item.id, label: item.label }))} onChange={id => { setCatalogGroup(id); setCatalogFieldId(''); setShowAdded(false); setError('') }} />
            </label>
            {!catalogCreate && (catalogAvailable || showAdded) && <label className="grid gap-1.5 text-sm font-medium">{tr('catalog-field')}
              <SampleSelect aria-label={tr('catalog-field')} value={catalogFieldId} emptyLabel={tr('choose-catalog-field')} options={(activeCatalogGroup?.fields ?? []).map(field => ({ value: field.id, label: field.available ? field.label : field.label + ' · ' + tr('added'), disabled: !field.available }))} onChange={id => { setCatalogFieldId(id); setError('') }} />
            </label>}
          </div>
          {!catalogCreate ? <>
            {!catalogAvailable && <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/40 p-3">
              <p role="status" className="text-sm text-muted-foreground">{activeCatalogGroup?.fields.length ? tr('catalog-all-added') : tr('catalog-group-empty')}</p>
              {Boolean(activeCatalogGroup?.fields.length) && <Button type="button" size="sm" variant="ghost" aria-expanded={showAdded} onClick={() => setShowAdded(value => !value)}>{tr(showAdded ? 'hide-added' : 'show-added')}</Button>}
            </div>}
            <Button type="button" size="sm" variant="outline" onClick={() => { setCatalogCreate(true); setCatalogFieldId(''); setLabel(''); setType('text'); setError('') }}><Plus className="mr-1.5 h-4 w-4" />{tr('new-catalog-attribute')}</Button>
            <p className="text-xs text-muted-foreground">{tr(allowVisibility ? 'catalog-table-help' : 'catalog-card-help')}</p>
          </> : <div className="space-y-3 rounded-md border border-border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold">{tr('new-catalog-attribute')}</p>
              <Button type="button" size="sm" variant="ghost" onClick={() => { setCatalogCreate(false); setError('') }}>{tr('back-to-catalog')}</Button>
            </div>
            {newFieldInputs}
            <p className="text-xs text-muted-foreground">{tr('catalog-create-help')}</p>
          </div>}
        </div> : <p role="status" className="text-sm text-muted-foreground">{tr('no-catalog-fields')}</p>}
      </> : <>
        {!loading && !failed && (directories.length ? <div className={directory ? "grid gap-3 sm:grid-cols-2" : "grid gap-3"}>
          <label className="grid gap-1.5 text-sm font-medium">{tr('directory')}
            <SampleSelect aria-label={tr('choose-directory')} value={directoryId} emptyLabel={tr('choose-directory')} options={directories.map(item => ({ value: item.id, label: item.title }))} onChange={value => { setDirectoryId(value); setAttributeId(LIST); setDirectoryName(undefined); setError('') }} />
          </label>
          {directory && <label className="grid gap-1.5 text-sm font-medium">{tr('connect')}
            <SampleSelect aria-label={tr('connect')} value={attributeId} options={[{ value: LIST, label: tr('list') }, ...directory.fields.filter(field => !field.archived).map(field => ({ value: field.id, label: field.label + (isDuplicateAttribute(field.id) ? ' · ' + tr('added') : ''), disabled: isDuplicateAttribute(field.id) }))]} onChange={value => { setAttributeId(value); setDirectoryName(undefined); setError('') }} />
          </label>}
        </div> : <p role="status" className="text-sm text-muted-foreground">{tr('no-directory')}{!canCreateDirectory ? ' ' + tr('create-no-permission') : ''}</p>)}
        {directory && <>
          <DirectorySourceActions key={directory.id} organizationId={organizationId} directory={directory} showValues={attributeId === LIST} onAttributeCreated={field => { setAttributeId(field.id); setDirectoryName(undefined); setError(''); void query.refetch() }} />
          <label className="grid gap-1.5 text-sm font-medium">{tr('display-name')}
            <Input aria-label={tr('display-name')} aria-required="true" maxLength={200} value={directoryName ?? sourceName} onChange={event => setDirectoryName(event.target.value)} />
          </label>
          <p className="text-xs text-muted-foreground">{tr('display-name-help')}</p>
        </>}
      </>}
      {createOpen && <CreateDirectoryDialog organizationId={organizationId} open={createOpen} fixedSection="samples" onOpenChange={setCreateOpen} onCreated={id => { setDirectoryMode('values'); setDirectoryId(id); setAttributeId(LIST); setDirectoryName(undefined); setError(''); void query.refetch() }} />}
    </div> : !loading && !failed ? <div className="rounded-md border border-border p-3">
      <ConstructorReadPicker schema={schema} config={{ ...config, fields: config.fields.filter(field => field.id !== existing?.id) }} value={constructorRead} lockRoot={Boolean(existing?.constructorRead)} onChange={chooseConstructor} />
      {constructorRead && <div className="mt-3 space-y-2">
        <p className="text-sm font-medium">{tr('constructor-mode')}</p>
        <RadioGroup value={constructorFill ? 'fill' : 'display'} onValueChange={value => setConstructorFill(value === 'fill')}>
          <label className="flex items-center gap-2 text-sm"><RadioGroupItem value="display" id="constructor-mode-display" />{tr('constructor-mode-display')}</label>
          <label className="flex items-center gap-2 text-sm"><RadioGroupItem value="fill" id="constructor-mode-fill" />{tr('constructor-mode-fill')}</label>
        </RadioGroup>
        <p className="text-xs text-muted-foreground">{tr(constructorFill ? 'constructor-mode-fill-help' : 'constructor-mode-display-help')}</p>
      </div>}
    </div> : null}

    {ownConstraints ? <div className="space-y-2 rounded-lg border border-border p-3">
      <p className="text-sm font-medium">{t('directories.catalog.constraints.title')}</p>
      <AttributeFieldConstraints type={type as CatalogAttributeType} constraints={constraints} onChange={setConstraints} />
    </div> : null}

    {loading ? <p role="status" className="text-sm text-muted-foreground">{tr('loading')}</p> : null}
    {failed ? <p role="alert" className="text-sm text-destructive">{tr('load-error')} <Button type="button" variant="link" onClick={() => { if (source === 'directory') void query.refetch(); else { void nodes.refetch(); void fields.refetch() } }}>{t('samples.retry')}</Button></p> : null}

    {(!catalogMode || creatingCatalogField) && ((!fixedSection && !catalogMode) || source !== 'constructor' && !hideRequired || allowVisibility) && <div className="space-y-3 border-t border-border pt-3">
      {!fixedSection && !catalogMode && <label className="grid gap-1.5 text-sm font-medium sm:max-w-sm">{tr('group')}<SampleSelect aria-label={tr('group')} value={group} options={placementGroups} onChange={setGroup} /></label>}
      {(source !== 'constructor' && !hideRequired || allowVisibility) && <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        {source !== 'constructor' && !hideRequired && <label className="flex items-center gap-2 text-sm"><Checkbox aria-label={t('samples.required')} checked={required} onCheckedChange={checked => setRequired(checked === true)} />{t('samples.required')}</label>}
        {allowVisibility && <label className="flex items-center gap-2 text-sm"><Checkbox aria-label={tr('visible')} checked={visible} onCheckedChange={checked => setVisible(checked === true)} />{tr('visible')}</label>}
      </div>}
    </div>}
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    <div className="flex flex-wrap gap-2"><Button type="submit" size="sm" disabled={!canSave}>{tr(existing ? 'save' : catalogMode && !catalogCreate && allowVisibility ? 'show-existing' : 'add')}</Button>{onCancel ? <Button type="button" variant="outline" size="sm" onClick={onCancel}>{t('samples.settings.cancel')}</Button> : null}</div>
  </fieldset>
  </form>
}
