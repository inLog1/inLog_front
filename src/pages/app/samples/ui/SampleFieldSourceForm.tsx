import { useState } from 'react'
import { directoryBelongsToSection } from '../../../../entities/personnel/model/directory-sections'
import { useGetDirectoriesQuery } from '../../../../entities/personnel/model/personnelApi'
import type { CatalogAttributeType } from '../../../../entities/personnel/model/types'
import { sampleFieldType } from '../model/catalog-fields'
import { type SampleRegistryConfig, type SampleRegistryField, type SampleRegistryFieldSource } from '../model/registry-config'
import { sampleSchemaGroups } from '../model/sample-schema'
import { Input } from '../../../../shared/ui/input'
import { Button } from '../../../../shared/ui/button'
import { Checkbox } from '../../../../shared/ui/checkbox'
import { SampleSelect } from './SampleSelect'

export function SampleFieldSourceForm({ organizationId, config, existing, onSave, onCancel, allowVisibility = false, fixedSection, hideRequired = false, groupOptions }: { organizationId: number; config: SampleRegistryConfig; existing?: SampleRegistryField; onSave: (field: SampleRegistryField) => void; onCancel?: () => void; allowVisibility?: boolean; fixedSection?: string; hideRequired?: boolean; groupOptions?: { value: string; label: string }[] }) {
  const query = useGetDirectoriesQuery({ organizationId }, { refetchOnMountOrArgChange: true })
  const [source, setSource] = useState<SampleRegistryFieldSource>(existing?.attributeId ? 'attribute' : existing?.source === 'constructor' ? 'card' : existing?.source ?? 'card')
  const [label, setLabel] = useState(existing?.label ?? '')
  const [type, setType] = useState<CatalogAttributeType>(existing?.type === 'document' ? 'file' : existing?.type === 'number' || existing?.type === 'date' || existing?.type === 'checkbox' || existing?.type === 'phone' || existing?.type === 'email' ? existing.type : 'text')
  const [group, setGroup] = useState(fixedSection ?? existing?.section ?? 'receipt')
  const [attributeId, setAttributeId] = useState(existing?.attributeId ?? '')
  const [directoryId, setDirectoryId] = useState(existing?.directoryId ?? '')
  const [visible, setVisible] = useState(existing?.visible ?? true)
  const [required, setRequired] = useState(existing?.requiredOverride ?? Boolean(existing?.required))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const directories = (query.data?.directories ?? []).filter(directory => !directory.archived && directoryBelongsToSection(directory, 'samples'))
  const attributes = directories.flatMap(directory => directory.fields.filter(field => !field.archived).map(field => ({ directory, field })))
  const attribute = attributes.find(item => item.field.id === attributeId)
  const directory = directories.find(item => item.id === directoryId)

  async function save() {
    if (busy) return
    setBusy(true); setError('')
    try {
      let binding: Partial<SampleRegistryField> = {}
      let title = label.trim()
      if (source === 'card') {
        if (!title) throw new Error('Введите название поля.')
        binding = { type: existing?.type ?? sampleFieldType(type) }
      } else if (source === 'attribute') {
        if (!attribute) throw new Error('Выберите атрибут реестра проб.')
        title ||= attribute.field.label
        binding = { attributeId, attributeDirectoryId: attribute.directory.id, type: existing?.type ?? sampleFieldType(attribute.field.type), required: attribute.field.required, constraints: attribute.field.constraints, sourceName: attribute.field.label, customLabel: title !== attribute.field.label, sourceState: 'active', sourceLabel: `${attribute.directory.title} → ${attribute.field.label}` }
      } else {
        if (!directory) throw new Error('Выберите справочник реестра проб.')
        title ||= directory.title
        binding = { directoryId, type: existing?.type ?? 'select', sourceName: directory.title, customLabel: title !== directory.title, sourceState: 'active', constraints: undefined, sourceLabel: `Справочник: ${directory.title}` }
      }
      const current = config
      if (binding.attributeId && current.fields.some(field => field.id !== existing?.id && field.attributeId === binding.attributeId)) throw new Error('Этот атрибут уже добавлен в карточку пробы.')
      onSave({ ...existing, id: existing?.id ?? `custom-${crypto.randomUUID()}`, label: title, section: fixedSection ?? group, type: existing?.type ?? 'text', source, visible: allowVisibility ? visible : existing?.visible ?? true, filterable: existing?.filterable ?? true, sortable: existing?.sortable ?? true, attributeId: undefined, attributeDirectoryId: undefined, directoryId: undefined, archived: existing?.archived ?? false, ...binding, required: hideRequired ? false : required, requiredOverride: hideRequired ? false : required })
      setLabel(''); setAttributeId(''); setDirectoryId('')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Не удалось сохранить поле. Проверьте права, доступ к записи и повторите.')
      void query.refetch()
    } finally { setBusy(false) }
  }

  return <fieldset disabled={busy} className="mb-5 space-y-3 rounded-lg border border-dashed border-border bg-muted/20 p-4">
    <h3 className="text-sm font-semibold">{existing ? 'Настроить поле' : 'Добавить поле'}</h3>
    <p className="text-xs text-muted-foreground">Новое поле хранится в карточке пробы. Существующий атрибут сохраняет свой тип.</p>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="space-y-1 text-sm">Источник<SampleSelect aria-label="Источник поля" value={source} options={[{ value: 'card', label: 'Новое поле' }, { value: 'attribute', label: 'Существующий атрибут' }, { value: 'directory', label: 'Справочник' }]} onChange={value => setSource(value as SampleRegistryFieldSource)} /></label>
      <label className="space-y-1 text-sm">Название<Input aria-label="Название поля" value={label} placeholder="Можно оставить название источника" onChange={event => setLabel(event.target.value)} /></label>
      {source === 'card' ? <label className="space-y-1 text-sm">Тип атрибута<SampleSelect aria-label="Тип атрибута" value={type} disabled={Boolean(existing)} options={[{ value: 'text', label: 'Текст' }, { value: 'textarea', label: 'Многострочный текст' }, { value: 'number', label: 'Число' }, { value: 'date', label: 'Дата' }, { value: 'checkbox', label: 'Да / нет' }, { value: 'file', label: 'Документ' }, { value: 'phone', label: 'Телефон' }, { value: 'email', label: 'Электронная почта' }]} onChange={value => setType(value as CatalogAttributeType)} /></label> : source === 'attribute' ? <label className="space-y-1 text-sm">Атрибут<SampleSelect aria-label="Атрибут реестра проб" value={attributeId} emptyLabel="Выберите атрибут" options={attributes.map(item => ({ value: item.field.id, label: `${item.directory.title} → ${item.field.label}` }))} onChange={setAttributeId} /></label> : <label className="space-y-1 text-sm">Справочник<SampleSelect aria-label="Справочник реестра проб" value={directoryId} emptyLabel="Выберите справочник" options={directories.map(item => ({ value: item.id, label: item.title }))} onChange={setDirectoryId} /></label>}
      {fixedSection ? null : <label className="space-y-1 text-sm">Группа карточки<SampleSelect aria-label="Группа поля" value={group} options={groupOptions ?? sampleSchemaGroups(config, true).map(item => ({ value: item.id, label: item.label }))} onChange={value => setGroup(value as typeof group)} /></label>}
      {hideRequired ? null : <label className="flex h-9 items-center gap-2 text-sm"><Checkbox aria-label="Обязательное поле" checked={required} onCheckedChange={checked => setRequired(checked === true)} />Обязательное</label>}
      {allowVisibility ? <label className="flex h-9 items-center gap-2 text-sm"><Checkbox aria-label="Показывать колонку" checked={visible} onCheckedChange={checked => setVisible(checked === true)} />Показывать в таблице</label> : null}
    </div>
    {query.isLoading ? <p className="text-xs">Загрузка атрибутов и справочников…</p> : null}
    {query.isError ? <p role="alert" className="text-sm text-destructive">Не удалось загрузить справочники. <Button type="button" variant="link" onClick={() => void query.refetch()}>Повторить</Button></p> : null}
    {!query.isLoading && directories.length === 0 ? <p className="text-xs text-muted-foreground">Справочников в разделе «Реестр проб» пока нет. Можно добавить самостоятельное поле. Другие справочники можно включить в этот раздел через «Справочники».</p> : null}
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    <div className="flex gap-2"><Button type="button" size="sm" disabled={busy || query.isLoading || query.isError} onClick={() => void save()}>{busy ? 'Сохранение…' : existing ? 'Сохранить поле' : 'Добавить поле'}</Button>{onCancel ? <Button type="button" variant="ghost" size="sm" onClick={onCancel}>Отмена</Button> : null}</div>
  </fieldset>
}
