import { useState } from 'react'
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { ArrowDown, ArrowUp, GripVertical, Pin, Plus } from 'lucide-react'
import { Button } from '../../../../shared/ui/button'
import { Checkbox } from '../../../../shared/ui/checkbox'
import { Input } from '../../../../shared/ui/input'
import { orderedRegistryFields, registryColumnWidth } from '../model/registry-columns'
import { sampleCatalogLabel } from '../model/catalog-sync'
import type { SampleRegistryConfig, SampleRegistryField } from '../model/registry-config'
import { SampleFieldSourceForm } from './SampleFieldSourceForm'

export function RegistryColumnSettings({ organizationId, config, onChange }: { organizationId: number; config: SampleRegistryConfig; onChange: (config: SampleRegistryConfig) => void }) {
  const columns = orderedRegistryFields(config.fields.filter(field => !field.archived), config.columnOrder)
  const [adding, setAdding] = useState(false)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }))
  const update = (id: string, patch: Partial<SampleRegistryField>) => onChange({ ...config, fields: config.fields.map(field => field.id === id ? { ...field, ...patch } : field) })
  function move(from: number, to: number) {
    if (from < 0 || to < 0 || to >= columns.length) return
    if (Boolean(columns[from].pinned) !== Boolean(columns[to].pinned)) return
    const moved = arrayMove(columns, from, to)
    onChange({ ...config, columnOrder: moved.map(field => field.id) })
  }
  function dragEnd({ active, over }: DragEndEvent) {
    if (over && active.id !== over.id) move(columns.findIndex(field => field.id === active.id), columns.findIndex(field => field.id === over.id))
  }
  return <div className="space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h3 className="text-sm font-semibold">Колонки реестра</h3><p className="mt-1 text-sm text-muted-foreground">Перетаскивайте за ручку или используйте стрелки. Закреплённые колонки располагаются слева. Скрытие колонки не удаляет поле. Новое поле получает тот же идентификатор в карточке, регистрации и каталоге.</p></div>
      <Button type="button" size="sm" variant="outline" aria-expanded={adding} onClick={() => setAdding(value => !value)}><Plus className="mr-1.5 h-4 w-4" />Добавить поле</Button>
    </div>
    {adding ? <SampleFieldSourceForm config={config} organizationId={organizationId} allowVisibility onCancel={() => setAdding(false)} onSave={field => { onChange({ ...config, fields: [...config.fields, field], columnOrder: [...(config.columnOrder ?? config.fields.map(item => item.id)), field.id] }); setAdding(false) }} /> : null}
    <div className="overflow-x-auto rounded-lg border border-border">
      <div className="min-w-[660px]">
        <div className="grid grid-cols-[2rem_minmax(10rem,1fr)_3.5rem_5rem_4.5rem_4rem_5rem_4rem] items-center gap-2 border-b border-border bg-muted/40 p-2 text-xs text-muted-foreground"><span /><span>Поле</span><span>Видно</span><span>Ширина, px</span><span>Закрепить</span><span>Фильтр</span><span>Сортировка</span><span>Порядок</span></div>
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={dragEnd}>
          <SortableContext items={columns.map(field => field.id)} strategy={verticalListSortingStrategy}>
            {columns.map((field, index) => <ColumnRow key={field.id} field={field} canMoveUp={index > 0 && Boolean(columns[index - 1].pinned) === Boolean(field.pinned)} canMoveDown={index + 1 < columns.length && Boolean(columns[index + 1].pinned) === Boolean(field.pinned)} onChange={patch => update(field.id, patch)} onMove={direction => move(index, index + direction)} />)}
          </SortableContext>
        </DndContext>
      </div>
    </div>
    <p className="text-xs text-muted-foreground">Фильтры доступны и для скрытых колонок. Чтобы переместить колонку между закреплённой и обычной группой, нажмите значок закрепления.</p>
    {!columns.some(field => field.visible) ? <p role="status" className="text-sm text-amber-700">Все колонки скрыты. Включите хотя бы одну, чтобы увидеть таблицу и выгрузить данные.</p> : null}
  </div>
}

function ColumnRow({ field, canMoveUp, canMoveDown, onChange, onMove }: { field: SampleRegistryField; canMoveUp: boolean; canMoveDown: boolean; onChange: (patch: Partial<SampleRegistryField>) => void; onMove: (direction: -1 | 1) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: field.id })
  return <div ref={setNodeRef} style={{ transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined, transition, position: 'relative', zIndex: isDragging ? 1 : undefined }} className={`grid grid-cols-[2rem_minmax(10rem,1fr)_3.5rem_5rem_4.5rem_4rem_5rem_4rem] items-center gap-2 border-b border-border bg-card p-2 text-sm last:border-b-0 ${isDragging ? 'shadow-lg' : ''}`}>
    <Button type="button" variant="ghost" size="icon" className="h-7 w-7 touch-none cursor-grab" {...attributes} {...listeners} aria-label={`Перетащить колонку ${field.label}`}><GripVertical className="h-4 w-4" /></Button>
    <span className={`truncate ${field.visible ? '' : 'text-muted-foreground'}`} title={field.sourceLabel}>{sampleCatalogLabel(field)}</span>
    <Checkbox aria-label={`Показывать колонку ${field.label}`} checked={field.visible} onCheckedChange={checked => onChange({ visible: checked === true })} />
    <ColumnWidth key={`${field.id}-${field.width}`} field={field} onChange={onChange} />
    <Button type="button" variant={field.pinned ? 'secondary' : 'ghost'} size="icon" className="h-7 w-7" aria-label={`Закрепить колонку ${field.label}`} aria-pressed={Boolean(field.pinned)} onClick={() => onChange({ pinned: !field.pinned })}><Pin className="h-4 w-4" /></Button>
    <Checkbox aria-label={`Фильтр по полю ${field.label}`} checked={field.filterable} onCheckedChange={checked => onChange({ filterable: checked === true })} />
    <Checkbox aria-label={`Сортировка по полю ${field.label}`} checked={field.sortable} onCheckedChange={checked => onChange({ sortable: checked === true })} />
    <div className="flex">{([-1, 1] as const).map(direction => <Button key={direction} type="button" variant="ghost" size="icon" className="h-7 w-7" disabled={direction === -1 ? !canMoveUp : !canMoveDown} aria-label={`Колонку ${field.label} ${direction === -1 ? 'вверх' : 'вниз'}`} onClick={() => onMove(direction)}>{direction === -1 ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />}</Button>)}</div>
  </div>
}

function ColumnWidth({ field, onChange }: { field: SampleRegistryField; onChange: (patch: Partial<SampleRegistryField>) => void }) {
  const [value, setValue] = useState(String(registryColumnWidth(field)))
  const commit = () => {
    const width = registryColumnWidth({ ...field, width: value ? Number(value) : undefined })
    setValue(String(width)); onChange({ width })
  }
  return <Input aria-label={`Ширина колонки ${field.label}`} type="number" min={64} max={600} step={8} className="h-8" value={value} onChange={event => setValue(event.target.value)} onBlur={commit} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }} />
}
