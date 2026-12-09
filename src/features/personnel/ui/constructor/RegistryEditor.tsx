import { useMemo, useState } from 'react'
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import { restrictToVerticalAxis } from '@dnd-kit/modifiers'
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical, Plus, Search, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useGetEmployeesQuery } from '../../../../entities/personnel'
import { blockIsShown, tabIsShown } from '../../../../entities/personnel/model/structure'
import { COLUMN_FIO, COLUMN_STATE, type PersonnelField } from '../../../../entities/personnel/model/types'
import { cn } from '../../../../shared/lib/utils'
import { Button } from '../../../../shared/ui/button'
import { Input } from '../../../../shared/ui/input'
import { RegistryColumnPreview } from '../PersonnelRegistry'
import {
  addColumn,
  columnAllowed,
  fieldIsShown,
  lockedColumn,
  moveColumn,
  removeColumn,
  reorderColumns,
  type ConstructorDraft,
} from '../../model/constructor-draft'
import { IconTip } from './chrome'
import { dragId, parseDragId } from './controls'

export function RegistryEditor({
  organizationId,
  draft,
  onChange,
}: {
  organizationId: number
  draft: ConstructorDraft
  onChange: (draft: ConstructorDraft) => void
}) {
  const { t } = useTranslation()
  const employees = useGetEmployeesQuery({ organizationId, archived: false, q: '' })
  const [query, setQuery] = useState('')
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const needle = query.trim().toLowerCase()
  const chosen = useMemo(() => new Set(draft.columns), [draft.columns])
  const groups = useMemo(() => groupFields(draft, needle), [draft, needle])
  const onDragEnd = (event: DragEndEvent) => {
    const active = parseDragId(String(event.active.id))
    const over = event.over ? parseDragId(String(event.over.id)) : null
    if (!active) return
    if (active.kind === 'add') {
      onChange(addColumn(draft, active.id, over?.kind === 'col' ? over.id : null))
      return
    }
    if (active.kind === 'col' && over?.kind === 'col') onChange(reorderColumns(draft, active.id, over.id))
  }

  return (
    <DndContext sensors={sensors} modifiers={[restrictToVerticalAxis]} onDragEnd={onDragEnd}>
      <div className="flex min-w-0 shrink-0 flex-col">
        <div className="grid grid-cols-1 md:grid-cols-2">
          <section className="flex h-72 min-w-0 flex-col border-b border-border md:border-b-0 md:border-r">
            <header className="shrink-0 space-y-2 border-b border-border p-3">
              <h2 className="text-sm font-semibold">{t('personnel.constructor.available-fields')}</h2>
              <p className="text-xs text-muted-foreground">{t('personnel.constructor.available-hint')}</p>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('personnel.constructor.field-search')} aria-label={t('personnel.constructor.field-search')} className="pl-8" />
              </div>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto p-2">
              {groups.map((group) => (
                <div key={group.id} className="mb-3">
                  <p className="px-2 py-1 text-xs font-medium text-muted-foreground">{group.label}</p>
                  {group.fields.map((field) => (
                    <AvailableField
                      key={field.id}
                      field={field}
                      added={chosen.has(field.id)}
                      onAdd={() => onChange(addColumn(draft, field.id))}
                    />
                  ))}
                </div>
              ))}
              {groups.length === 0 ? <p className="px-2 py-3 text-sm text-muted-foreground">{t('personnel.constructor.no-search')}</p> : null}
            </div>
          </section>
          <ColumnList draft={draft} onChange={onChange} />
        </div>
        <section className="max-h-48 shrink-0 overflow-hidden border-t border-border">
          <header className="px-3 py-2">
            <h2 className="text-sm font-semibold">{t('personnel.constructor.preview-registry-title')}</h2>
            <p className="text-xs text-muted-foreground">{t('personnel.constructor.preview-registry-note')}</p>
          </header>
          <div className="max-h-40 overflow-auto px-3 pb-3">
            <RegistryColumnPreview organizationId={organizationId} fields={draft.fields} columns={draft.columns} rows={(employees.data?.employees ?? []).slice(0, 4)} />
            {!employees.isLoading && (employees.data?.employees.length ?? 0) === 0 ? (
              <p className="py-2 text-xs text-muted-foreground">{t('personnel.constructor.sample-note')}</p>
            ) : null}
          </div>
        </section>
      </div>
    </DndContext>
  )
}

function groupFields(draft: ConstructorDraft, needle: string) {
  const tabs = draft.tabs.filter((tab) => tabIsShown(tab)).sort((left, right) => left.order - right.order)
  return tabs.flatMap((tab) => {
    const blocks = draft.blocks.filter((block) => block.tabId === tab.id && blockIsShown(block) && block.kind !== 'repeating').sort((left, right) => left.order - right.order)
    const sections = blocks.map((block) => ({
      id: block.id,
      label: `${tab.label} · ${block.label}`,
      fields: draft.fields.filter((field) => field.blockId === block.id && columnAllowed(draft, field.id) && (!needle || field.label.toLowerCase().includes(needle))).sort((left, right) => left.order - right.order),
    }))
    const loose = draft.fields.filter((field) => field.tabId === tab.id && !field.blockId && fieldIsShown(field) && columnAllowed(draft, field.id) && (!needle || field.label.toLowerCase().includes(needle)))
    if (loose.length > 0) sections.push({ id: `${tab.id}-loose`, label: tab.label, fields: loose })
    return sections.filter((section) => section.fields.length > 0)
  })
}

function AvailableField({ field, added, onAdd }: { field: PersonnelField; added: boolean; onAdd: () => void }) {
  const { t } = useTranslation()
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: dragId('add', field.id), disabled: added })
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform) }} className={cn('flex h-9 items-center gap-2 rounded-md px-2 text-sm', added ? 'text-muted-foreground' : 'hover:bg-muted/70', isDragging && 'z-10 opacity-80')}>
      <button type="button" className="text-muted-foreground disabled:opacity-40" aria-label={t('personnel.constructor.drag', { name: field.label })} disabled={added} {...attributes} {...listeners}>
        <GripVertical className="h-3.5 w-3.5" />
      </button>
      <span className="min-w-0 flex-1 truncate">{field.label}</span>
      <span className="shrink-0 text-[11px] text-muted-foreground">{t(`personnel.types.${field.type}`)}</span>
      {added ? <span className="text-[11px] text-muted-foreground">{t('personnel.constructor.already-added')}</span> : (
        <IconTip label={t('personnel.constructor.add-column')}>
          <Button type="button" size="icon" variant="ghost" className="h-7 w-7" aria-label={t('personnel.constructor.add-column')} onClick={onAdd}>
            <Plus className="h-4 w-4" />
          </Button>
        </IconTip>
      )}
    </div>
  )
}

function ColumnList({ draft, onChange }: { draft: ConstructorDraft; onChange: (draft: ConstructorDraft) => void }) {
  const { t } = useTranslation()
  const { setNodeRef, isOver } = useDroppable({ id: dragId('list', 'columns') })
  const columns = draft.columns
  return (
    <section className="flex h-72 min-w-0 flex-col">
      <header className="flex shrink-0 items-start justify-between gap-3 border-b border-border p-3">
        <div>
          <h2 className="text-sm font-semibold">{t('personnel.constructor.registry-columns')}</h2>
          <p className="text-xs text-muted-foreground">{t('personnel.constructor.registry-hint')}</p>
        </div>
        <p className="shrink-0 text-xs text-muted-foreground">{t('personnel.constructor.column-count', { count: columns.length })}</p>
      </header>
      <div ref={setNodeRef} className={cn('min-h-0 flex-1 overflow-y-auto p-2', isOver && 'bg-primary/5')}>
        <SortableContext items={columns.map((column) => dragId('col', column))} strategy={verticalListSortingStrategy}>
          {columns.map((column) => (
            <ColumnRow key={column} draft={draft} columnId={column} onChange={onChange} />
          ))}
        </SortableContext>
        <p className="mx-2 mt-3 rounded-md border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">{t('personnel.constructor.drop-column')}</p>
      </div>
    </section>
  )
}

function ColumnRow({ draft, columnId, onChange }: { draft: ConstructorDraft; columnId: string; onChange: (draft: ConstructorDraft) => void }) {
  const { t } = useTranslation()
  const locked = lockedColumn(columnId)
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: dragId('col', columnId), disabled: locked })
  const field = draft.fields.find((item) => item.id === columnId)
  const label = columnId === COLUMN_FIO ? t('personnel.table.employee') : columnId === COLUMN_STATE ? t('personnel.columns-state') : field?.label ?? columnId
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cn('flex h-9 items-center gap-2 rounded-md px-2 text-sm', isDragging && 'opacity-70')}>
      <button type="button" className="text-muted-foreground disabled:opacity-40" disabled={locked} aria-label={t('personnel.constructor.drag', { name: label })} {...attributes} {...listeners}>
        <GripVertical className="h-3.5 w-3.5" />
      </button>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {locked ? <span className="text-[11px] text-muted-foreground">{t('personnel.constructor.column-locked')}</span> : (
        <>
          <Button type="button" variant="ghost" size="sm" className="h-7 px-2" onClick={() => onChange(moveColumn(draft, columnId, -1))}>{t('personnel.move-up')}</Button>
          <Button type="button" variant="ghost" size="sm" className="h-7 px-2" onClick={() => onChange(moveColumn(draft, columnId, 1))}>{t('personnel.move-down')}</Button>
          <IconTip label={t('personnel.constructor.remove-column')}>
            <Button type="button" size="icon" variant="ghost" className="h-7 w-7" aria-label={t('personnel.constructor.remove-column')} onClick={() => onChange(removeColumn(draft, columnId))}>
              <X className="h-4 w-4" />
            </Button>
          </IconTip>
        </>
      )}
    </div>
  )
}
