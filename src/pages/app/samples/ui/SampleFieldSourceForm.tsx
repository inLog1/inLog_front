import { useState } from 'react'
import { useGetDirectoriesQuery } from '../../../../entities/personnel/model/personnelApi'
import type { CatalogAttributeType } from '../../../../entities/personnel/model/types'
import { sampleFieldType } from '../model/catalog-fields'
import { type SampleRegistryConfig, type SampleRegistryField, type SampleRegistryFieldSource } from '../model/registry-config'
import { sampleSchemaGroups } from '../model/sample-schema'
import { Input } from '../../../../shared/ui/input'
import { Button } from '../../../../shared/ui/button'

export function SampleFieldSourceForm({ organizationId, config, existing, onSave, onCancel }: { organizationId: number; config: SampleRegistryConfig; existing?: SampleRegistryField; onSave: (field: SampleRegistryField) => void; onCancel?: () => void }) {
  const query = useGetDirectoriesQuery({ organizationId }, { refetchOnMountOrArgChange: true })
  const [source, setSource] = useState<SampleRegistryFieldSource>(existing?.attributeId ? 'attribute' : existing?.source === 'constructor' ? 'card' : existing?.source ?? 'card')
  const [label, setLabel] = useState(existing?.label ?? '')
  const [type, setType] = useState<CatalogAttributeType>(existing?.type === 'document' ? 'file' : existing?.type === 'number' || existing?.type === 'date' || existing?.type === 'checkbox' || existing?.type === 'phone' || existing?.type === 'email' ? existing.type : 'text')
  const [group, setGroup] = useState(existing?.section ?? 'receipt')
  const [attributeId, setAttributeId] = useState(existing?.attributeId ?? '')
  const [directoryId, setDirectoryId] = useState(existing?.directoryId ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const directories = (query.data?.directories ?? []).filter(directory => !directory.archived && directory.sections?.includes('samples'))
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
        binding = { type: sampleFieldType(type) }
      } else if (source === 'attribute') {
        if (!attribute) throw new Error('Выберите атрибут реестра проб.')
        title ||= attribute.field.label
        binding = { attributeId, attributeDirectoryId: attribute.directory.id, type: sampleFieldType(attribute.field.type), required: attribute.field.required, constraints: attribute.field.constraints, sourceName: attribute.field.label, customLabel: title !== attribute.field.label, sourceState: 'active', sourceLabel: `${attribute.directory.title} → ${attribute.field.label}` }
      } else {
        if (!directory) throw new Error('Выберите справочник реестра проб.')
        title ||= directory.title
        binding = { directoryId, type: 'select', sourceName: directory.title, customLabel: title !== directory.title, sourceState: 'active', constraints: undefined, sourceLabel: `Справочник: ${directory.title}` }
      }
      const current = config
      if (binding.attributeId && current.fields.some(field => field.id !== existing?.id && field.attributeId === binding.attributeId)) throw new Error('Этот атрибут уже добавлен в карточку пробы.')
      onSave({ ...existing, id: existing?.id ?? `custom-${crypto.randomUUID()}`, label: title, section: group, type: 'text', source, visible: existing?.visible ?? true, filterable: existing?.filterable ?? true, sortable: existing?.sortable ?? true, attributeId: undefined, attributeDirectoryId: undefined, directoryId: undefined, required: false, ...binding })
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
      <label className="space-y-1 text-sm">Источник<select aria-label="Источник поля" className="h-9 w-full rounded-md border bg-card px-2" value={source} onChange={event => setSource(event.target.value as SampleRegistryFieldSource)}><option value="card">Новое поле</option><option value="attribute">Существующий атрибут</option><option value="directory">Справочник</option></select></label>
      <label className="space-y-1 text-sm">Название<Input aria-label="Название поля" value={label} placeholder="Можно оставить название источника" onChange={event => setLabel(event.target.value)} /></label>
      {source === 'card' ? <label className="space-y-1 text-sm">Тип атрибута<select aria-label="Тип атрибута" className="h-9 w-full rounded-md border bg-card px-2" value={type} onChange={event => setType(event.target.value as CatalogAttributeType)}><option value="text">Текст</option><option value="textarea">Многострочный текст</option><option value="number">Число</option><option value="date">Дата</option><option value="checkbox">Да / нет</option><option value="file">Документ</option><option value="phone">Телефон</option><option value="email">Электронная почта</option></select></label> : source === 'attribute' ? <label className="space-y-1 text-sm">Атрибут<select aria-label="Атрибут реестра проб" className="h-9 w-full rounded-md border bg-card px-2" value={attributeId} onChange={event => setAttributeId(event.target.value)}><option value="">Выберите атрибут</option>{attributes.map(item => <option key={item.field.id} value={item.field.id}>{item.directory.title} → {item.field.label}</option>)}</select></label> : <label className="space-y-1 text-sm">Справочник<select aria-label="Справочник реестра проб" className="h-9 w-full rounded-md border bg-card px-2" value={directoryId} onChange={event => setDirectoryId(event.target.value)}><option value="">Выберите справочник</option>{directories.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>}
      <label className="space-y-1 text-sm">Группа карточки<select aria-label="Группа поля" className="h-9 w-full rounded-md border bg-card px-2" value={group} onChange={event => setGroup(event.target.value as typeof group)}>{sampleSchemaGroups(config).map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
    </div>
    {query.isLoading ? <p className="text-xs">Загрузка атрибутов и справочников…</p> : null}
    {query.isError ? <p role="alert" className="text-sm text-destructive">Не удалось загрузить справочники. <Button type="button" variant="link" onClick={() => void query.refetch()}>Повторить</Button></p> : null}
    {!query.isLoading && directories.length === 0 ? <p className="text-xs text-muted-foreground">Справочников в разделе «Реестр проб» пока нет. Можно добавить самостоятельное поле. Другие справочники можно включить в этот раздел через «Справочники».</p> : null}
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    <div className="flex gap-2"><Button type="button" size="sm" disabled={busy || query.isLoading || query.isError} onClick={() => void save()}>{busy ? 'Сохранение…' : existing ? 'Сохранить поле' : 'Добавить поле'}</Button>{onCancel ? <Button type="button" variant="ghost" size="sm" onClick={onCancel}>Отмена</Button> : null}</div>
  </fieldset>
}
