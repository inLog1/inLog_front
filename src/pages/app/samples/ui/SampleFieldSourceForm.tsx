import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useGetAdminPanelNodesQuery, useGetAdminPanelGroupsQuery } from '../../../../entities/admin/model/adminSlice'
import { constructorReadKey, describeConstructorRead, type ConstructorReadBinding } from '../../../../entities/sample'
import { directoryBelongsToSection } from '../../../../entities/personnel/model/directory-sections'
import { useGetDirectoriesQuery } from '../../../../entities/personnel/model/personnelApi'
import type { CatalogAttributeType } from '../../../../entities/personnel/model/types'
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
  const [label, setLabel] = useState(existing?.label ?? '')
  const [type, setType] = useState<CatalogAttributeType>(existing?.type === 'document' ? 'file' : existing?.type === 'number' || existing?.type === 'date' || existing?.type === 'checkbox' || existing?.type === 'phone' || existing?.type === 'email' ? existing.type : 'text')
  const [group, setGroup] = useState(fixedSection ?? existing?.section ?? 'receipt')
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
  const loading = source === 'directory' ? query.isFetching : source === 'constructor' && (nodes.isFetching || fields.isFetching)
  const failed = source === 'directory' ? query.isError : source === 'constructor' && (nodes.isError || fields.isError)
  const sameDirectoryBinding = existing && (existing.attributeDirectoryId ?? existing.directoryId) === directoryId && (existing.attributeId ?? LIST) === attributeId

  function save() {
    setError('')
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
      if (!constructorRead || !picked || !config.constructorEnabled) { setError(tr('constructor-required')); return }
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
    setSource(next as Source); setError(''); setDirectoryId(''); setAttributeId(LIST); setConstructorRead(undefined)
  }

  const chooseConstructor = (binding: ConstructorReadBinding) => { setConstructorRead(binding); setError('') }
  return <fieldset className="mb-5 space-y-3 rounded-lg border border-dashed border-border bg-muted/20 p-4">
    <h3 className="text-sm font-semibold">{tr(existing ? 'edit' : 'add')}</h3>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="space-y-1 text-sm">{tr('source')}<SampleSelect aria-label={tr('source')} value={source} disabled={Boolean(existing?.constructorRead)} options={[
        { value: 'card', label: tr('card') }, { value: 'directory', label: tr('directory') },
        { value: 'constructor', label: tr('constructor'), disabled: !config.constructorEnabled || Boolean(existing && !existing.constructorRead) },
      ]} onChange={selectSource} /></label>
      {source === 'card' ? <>
        <label className="space-y-1 text-sm">{tr('name')}<Input aria-label={tr('name')} value={label} onChange={event => setLabel(event.target.value)} /></label>
        <label className="space-y-1 text-sm">{tr('type')}<SampleSelect aria-label={tr('type')} value={type} disabled={Boolean(existing)} options={(['text', 'textarea', 'number', 'date', 'checkbox', 'file', 'phone', 'email'] as const).map(value => ({ value, label: tr('type-' + value) }))} onChange={value => setType(value as CatalogAttributeType)} /></label>
      </> : source === 'directory' ? <>
        <label className="space-y-1 text-sm">{tr('directory')}<SampleSelect aria-label={tr('choose-directory')} value={directoryId} emptyLabel={tr('choose-directory')} options={directories.map(item => ({ value: item.id, label: item.title }))} onChange={value => { setDirectoryId(value); setAttributeId(LIST); setError('') }} /></label>
        {directory && <label className="space-y-1 text-sm">{tr('connect')}<SampleSelect aria-label={tr('connect')} value={attributeId} options={[{ value: LIST, label: tr('list') }, ...directory.fields.filter(field => !field.archived).map(field => ({ value: field.id, label: field.label, disabled: config.fields.some(item => item.id !== existing?.id && item.attributeId === field.id) }))]} onChange={setAttributeId} /></label>}
        <p className="self-end text-xs text-muted-foreground">{tr('inherit')}</p>
      </> : <>
        {!config.constructorEnabled ? <p className="text-xs text-muted-foreground">{tr('constructor-disabled')}</p> : !loading && !failed ? <ConstructorReadPicker schema={schema} config={{ ...config, fields: config.fields.filter(field => field.id !== existing?.id) }} value={constructorRead} onChange={chooseConstructor} /> : null}
      </>}
      {fixedSection ? null : <label className="space-y-1 text-sm">{tr('group')}<SampleSelect aria-label={tr('group')} value={group} options={groupOptions ?? sampleSchemaGroups(config, true).map(item => ({ value: item.id, label: item.label }))} onChange={setGroup} /></label>}
      {source === 'constructor' ? <p className="self-center text-xs text-muted-foreground">{tr('read-only')}</p> : hideRequired ? null : <label className="flex h-9 items-center gap-2 text-sm"><Checkbox aria-label={t('samples.required')} checked={required} onCheckedChange={checked => setRequired(checked === true)} />{t('samples.required')}</label>}
      {allowVisibility ? <label className="flex h-9 items-center gap-2 text-sm"><Checkbox aria-label={tr('visible')} checked={visible} onCheckedChange={checked => setVisible(checked === true)} />{tr('visible')}</label> : null}
    </div>
    {loading ? <p role="status" className="text-xs">{tr('loading')}</p> : null}
    {failed ? <p role="alert" className="text-sm text-destructive">{tr('load-error')} <Button type="button" variant="link" onClick={() => { if (source === 'directory') void query.refetch(); else { void nodes.refetch(); void fields.refetch() } }}>{t('samples.retry')}</Button></p> : null}
    {source === 'directory' && !loading && !failed && !directories.length ? <p className="text-xs text-muted-foreground">{tr('no-directory')}</p> : null}
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    <div className="flex gap-2"><Button type="button" size="sm" disabled={loading || failed || source === 'constructor' && !picked} onClick={save}>{tr(existing ? 'save' : 'add')}</Button>{onCancel ? <Button type="button" variant="ghost" size="sm" onClick={onCancel}>{t('samples.settings.cancel')}</Button> : null}</div>
  </fieldset>
}
