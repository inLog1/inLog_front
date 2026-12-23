import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../../../../shared/ui/button'
import { Input } from '../../../../shared/ui/input'
import { sampleSchemaGroups, AUTO_FIELDS } from '../model/sample-schema'
import type { SampleRegistryConfig, SampleRegistryField } from '../model/registry-config'
import { SampleSelect } from './SampleSelect'

export function SampleSchemaSettings({ config, onChange, onEditSource }: { config: SampleRegistryConfig; onChange: (next: SampleRegistryConfig) => void; onEditSource: (field: SampleRegistryField) => void }) {
  const groups = sampleSchemaGroups(config, true)
  const [search, setSearch] = useState('')
  const matches = (field: SampleRegistryField) => `${field.label} ${field.sourceLabel ?? ''}`.toLocaleLowerCase('ru').includes(search.trim().toLocaleLowerCase('ru'))
  const update = (id: string, patch: Partial<SampleRegistryField>) => onChange({ ...config, fields: config.fields.map(field => field.id === id ? { ...field, ...patch } : field) })
  function move(field: SampleRegistryField, direction: -1 | 1) {
    const group = groups.find(group => group.id === field.section)!
    const index = group.fields.findIndex(item => item.id === field.id)
    const target = group.fields[index + direction]
    if (!target) return
    const fields = [...config.fields]
    const from = fields.findIndex(item => item.id === field.id)
    const to = fields.findIndex(item => item.id === target.id)
    ;[fields[from], fields[to]] = [fields[to], fields[from]]
    onChange({ ...config, columnOrder: config.columnOrder ?? config.fields.map(field => field.id), fields })
  }
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center gap-3"><Input aria-label="Поиск полей карточки" placeholder="Найти поле по названию или источнику" className="h-9 sm:max-w-sm" value={search} onChange={event => setSearch(event.target.value)} /><p className="text-xs text-muted-foreground">Колонки таблицы — в разделе «Реестр проб».</p></div>
    {!groups.some(group => group.fields.some(matches)) && <p role="status" className="py-4 text-sm text-muted-foreground">Поля не найдены. Измените запрос.</p>}
    {groups.map(group => <section key={group.id} className="space-y-2" aria-label={`Поля группы ${group.label}`}>
      {group.fields.some(matches) && <h3 className="rounded-md bg-muted/60 px-3 py-2 text-sm font-semibold">{group.label} <span className="font-normal text-muted-foreground">· {group.fields.filter(matches).length}</span></h3>}
      {group.fields.map((field, index) => matches(field) ? <div key={field.id} className="space-y-1 rounded-lg border border-border bg-card p-2.5">
        <div className="flex flex-wrap items-start gap-2">
          <div className="min-w-0 basis-full space-y-1 lg:min-w-40 lg:basis-0 lg:flex-1"><Input className="h-9" aria-label={`Название поля ${field.label}`} value={field.label} onChange={event => update(field.id, { label: event.target.value, customLabel: true })} onBlur={() => { if (!field.label.trim()) update(field.id, { label: field.sourceName || field.id }) }} /><p className="break-words text-xs text-muted-foreground">{field.sourceLabel || (field.system ? 'Системное поле' : field.attributeId || field.directoryId || field.constructorFieldId ? 'Внешний источник' : 'Поле карточки')}{field.archived ? ' · архив' : ''}{field.visible ? '' : ' · колонка скрыта'}</p></div>
          <SampleSelect aria-label={`Группа поля ${field.label}`} className="min-w-0 max-w-full flex-1 lg:w-44 lg:flex-none" value={field.section} options={groups.map(group => ({ value: group.id, label: group.label }))} onChange={section => update(field.id, { section })} />
          <label className="flex h-9 items-center gap-2 text-sm"><input type="checkbox" aria-label={`Обязательное поле ${field.label}`} disabled={AUTO_FIELDS.includes(field.id)} checked={!AUTO_FIELDS.includes(field.id) && (field.requiredOverride ?? Boolean(field.required))} onChange={event => update(field.id, { requiredOverride: event.target.checked })} />Обязательно</label>
          <div className="flex gap-1">{([-1, 1] as const).map(direction => <Button key={direction} type="button" variant="ghost" size="icon" disabled={!group.fields[index + direction]} aria-label={`Поле ${field.label} ${direction === -1 ? 'вверх' : 'вниз'}`} onClick={() => move(field, direction)}>{direction === -1 ? <ArrowUp className="h-4 w-4" /> : <ArrowDown className="h-4 w-4" />}</Button>)}{!field.system ? <>{field.archived ? <Button type="button" size="sm" variant="outline" onClick={() => update(field.id, { archived: false })}>Восстановить</Button> : <Button type="button" size="sm" variant="outline" onClick={() => update(field.id, { archived: true, visible: false })}>Архивировать</Button>}<Button type="button" variant="ghost" size="icon" aria-label={`Удалить поле ${field.label}`} onClick={() => { if (window.confirm(`Удалить неиспользуемое поле «${field.label}»? Источник справочника не удаляется.`)) onChange({ ...config, fields: config.fields.filter(item => item.id !== field.id), columnOrder: config.columnOrder?.filter(id => id !== field.id) }) }}><Trash2 className="h-4 w-4 text-destructive" /></Button></> : null}</div>
        </div>
        {!field.system && !field.constructorFieldId ? <Button type="button" size="sm" variant="link" className="h-auto p-0" onClick={() => onEditSource(field)}>Настроить источник и тип</Button> : null}
        {field.id === 'code' ? <p className="text-xs text-muted-foreground">Формируется автоматически; значение нельзя менять вручную.</p> : field.id === 'photo' ? <p className="text-xs text-muted-foreground">Фото можно добавить при регистрации или позже. Сохранение без фото разрешено.</p> : ['location', 'receivedAt'].includes(field.id) ? <p className="text-xs text-muted-foreground">Обязательность применяется после поступления; при запланированном отборе поле можно оставить пустым.</p> : field.id === 'inspectionNote' ? <p className="text-xs text-muted-foreground">При ограничениях и несоответствии замечание обязательно независимо от этой настройки.</p> : null}
      </div> : null)}
    </section>)}
  </div>
}
