import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  closestCenter,
  pointerWithin,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
} from '@dnd-kit/core'
import { restrictToVerticalAxis } from '@dnd-kit/modifiers'
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  ArrowUp,
  ArrowDown,
  Asterisk,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  GripVertical,
  MoreHorizontal,
  Plus,
  Rows3,
  Search,
  Square,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { PersonnelBlock, PersonnelField, PersonnelTab } from '../../../../entities/personnel/model/types'
import { blockIsShown, tabIsShown } from '../../../../entities/personnel/model/structure'
import { cn } from '../../../../shared/lib/utils'
import { Button } from '../../../../shared/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../../../../shared/ui/dropdown-menu'
import { Input } from '../../../../shared/ui/input'
import {
  canDeleteBlock,
  canDeleteField,
  canDeleteTab,
  canDuplicateBlock,
  canDuplicateField,
  canDuplicateTab,
  canHideBlock,
  canHideField,
  canHideTab,
  deleteBlock,
  deleteField,
  deleteTab,
  duplicateBlock,
  duplicateField,
  duplicateTab,
  fieldIsShown,
  hideBlock,
  hideField,
  hideTab,
  listHidden,
  listArchived,
  moveBlockStep,
  moveFieldStep,
  moveTab,
  reorderBlocks,
  reorderFields,
  placeField,
  updateTab,
  updateBlock,
  updateField,
  reorderTabs,
  restoreBuiltin,
  restoreHidden,
  restoreArchived,
  type ConstructorDraft,
  type DraftFailure,
  type HiddenEntry,
} from '../../model/constructor-draft'
import { IconTip } from './chrome'
import { dragId, parseDragId } from './controls'
import type { CardSelection } from './PropertiesPanel'

function confirmDelete(message: string): boolean {
  return typeof window === 'undefined' || window.confirm(message)
}

const sameKind: CollisionDetection = (args) => {
  const kind = String(args.active.id).split('|')[0] ?? ''
  const candidates = args.droppableContainers.filter((container) => {
    const target = String(container.id).split('|')[0]
    return target === kind || (kind === 'field' && target === 'block')
  })
  const scoped = { ...args, droppableContainers: candidates }
  const hits = pointerWithin(scoped)
  if (hits.length) return hits.sort((a, b) => Number(String(b.id).startsWith('field|')) - Number(String(a.id).startsWith('field|')))
  return closestCenter({ ...scoped, droppableContainers: candidates.filter((container) => String(container.id).startsWith(kind + '|')) })
}

export function CardTree({
  draft,
  selection,
  query,
  collapsed,
  occupied,
  onQuery,
  onCollapsed,
  onSelect,
  onChange,
  onFailure,
  onRename,
  onAddTab,
  onAddBlock,
  onAddField,
}: {
  draft: ConstructorDraft
  selection: CardSelection | null
  query: string
  collapsed: Record<string, boolean>
  occupied: ReadonlySet<string>
  onQuery: (value: string) => void
  onCollapsed: (value: Record<string, boolean>) => void
  onSelect: (selection: CardSelection) => void
  onChange: (draft: ConstructorDraft) => void
  onFailure: (failure: DraftFailure) => void
  onRename: (selection: CardSelection) => void
  onAddTab: () => void
  onAddBlock: (tabId: string, kind: 'single' | 'repeating') => void
  onAddField: (tabId: string, blockId: string) => void
}) {
  const { t } = useTranslation()
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const needle = query.trim().toLowerCase()
  const hidden = listHidden(draft)
  const archived = listArchived(draft)
  const tabs = useMemo(
    () => draft.tabs.filter((tab) => tabIsShown(tab)).sort((left, right) => left.order - right.order),
    [draft.tabs],
  )
  const onDragEnd = (event: DragEndEvent) => {
    const active = parseDragId(String(event.active.id))
    const over = event.over ? parseDragId(String(event.over.id)) : null
    if (!active || !over || active.id === over.id) return
    if (active.kind === 'field' && (over.kind === 'field' || over.kind === 'block')) {
      const target = over.kind === 'block' ? draft.blocks.find((item) => item.id === over.id) : draft.fields.find((item) => item.id === over.id)
      if (!target) return
      const blockId = over.kind === 'block' ? target.id : ('blockId' in target ? target.blockId ?? null : null)
      const placed = placeField(draft, active.id, target.tabId, blockId, occupied)
      if (typeof placed === 'string') onFailure(placed)
      else onChange(over.kind === 'field' ? reorderFields(placed, active.id, over.id) : placed)
      return
    }
    if (active.kind !== over.kind) return
    if (active.kind === 'tab') onChange(reorderTabs(draft, active.id, over.id))
    if (active.kind === 'block') onChange(reorderBlocks(draft, active.id, over.id))
  }
  const expandAll = () => onCollapsed({})
  const collapseAll = () => {
    const next: Record<string, boolean> = {}
    for (const tab of draft.tabs) next[tab.id] = true
    for (const block of draft.blocks) next[block.id] = true
    onCollapsed(next)
  }

  return (
    <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border p-3">
        <div className="relative min-w-[12rem] flex-1">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={(event) => onQuery(event.target.value)} placeholder={t('personnel.constructor.search')} aria-label={t('personnel.constructor.search')} className="pl-8" />
        </div>
        <Button type="button" size="sm" onClick={onAddTab}>
          <Plus className="h-4 w-4" />
          {t('personnel.add-tab')}
        </Button>
        <IconTip label={t('personnel.constructor.expand-all')}>
          <Button type="button" size="icon" variant="outline" className="h-8 w-8" aria-label={t('personnel.constructor.expand-all')} onClick={expandAll}>
            <ChevronsUpDown className="h-4 w-4" />
          </Button>
        </IconTip>
        <IconTip label={t('personnel.constructor.collapse-all')}>
          <Button type="button" size="icon" variant="outline" className="h-8 w-8" aria-label={t('personnel.constructor.collapse-all')} onClick={collapseAll}>
            <ChevronsDownUp className="h-4 w-4" />
          </Button>
        </IconTip>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden p-2" aria-label={t('personnel.constructor.tree')}>
        <DndContext sensors={sensors} collisionDetection={sameKind} modifiers={[restrictToVerticalAxis]} onDragEnd={onDragEnd}>
          <SortableContext items={tabs.map((tab) => dragId('tab', tab.id))} strategy={verticalListSortingStrategy}>
            {tabs.map((tab) => (
              <TabBranch
                key={tab.id}
                draft={draft}
                tab={tab}
                needle={needle}
                collapsed={collapsed}
                selection={selection}
                occupied={occupied}
                onCollapsed={onCollapsed}
                onSelect={onSelect}
                onFailure={onFailure}
                onRename={onRename}
                onAddBlock={onAddBlock}
                onAddField={onAddField}
                onChange={onChange}
              />
            ))}
          </SortableContext>
        </DndContext>
        {needle && !tabs.some((tab) => branchMatches(draft, tab, needle)) ? <p className="px-2 py-3 text-sm text-muted-foreground">{t('personnel.constructor.no-search')}</p> : null}
        {hidden.length > 0 ? (
          <HiddenCatalog
            entries={hidden}
            onRestore={(entry) => {
              const result = entry.kind === 'builtin' ? restoreBuiltin(draft, entry.builtinKey ?? entry.id, entry.label) : restoreHidden(draft, entry)
              if (result === 'protected') onFailure(result)
              else {
                onChange(result)
                if (entry.kind === 'tab' || entry.kind === 'builtin') onSelect({ kind: 'tab', id: entry.kind === 'builtin' ? result.tabs.at(-1)?.id ?? entry.id : entry.id })
              }
            }}
          />
        ) : null}
        {archived.length > 0 ? (
          <HiddenCatalog
            title={t('personnel.constructor.archive-title')}
            entries={archived}
            restoreLabel={t('personnel.constructor.restore-archived')}
            onRestore={(entry) => {
              const result = restoreArchived(draft, entry)
              if (result === 'protected') onFailure(result)
              else onChange(result)
            }}
          />
        ) : null}
      </div>
    </div>
  )
}

function branchMatches(draft: ConstructorDraft, tab: PersonnelTab, needle: string): boolean {
  if (!needle) return true
  if (tab.label.toLowerCase().includes(needle)) return true
  const blocks = draft.blocks.filter((block) => block.tabId === tab.id && blockIsShown(block))
  return blocks.some((block) => block.label.toLowerCase().includes(needle) || draft.fields.some((field) => field.blockId === block.id && fieldIsShown(field) && field.label.toLowerCase().includes(needle)))
    || draft.fields.some((field) => field.tabId === tab.id && !field.blockId && fieldIsShown(field) && field.label.toLowerCase().includes(needle))
}

function TabBranch({
  draft,
  tab,
  needle,
  collapsed,
  selection,
  occupied,
  onCollapsed,
  onSelect,
  onFailure,
  onRename,
  onAddBlock,
  onAddField,
  onChange,
}: {
  draft: ConstructorDraft
  tab: PersonnelTab
  needle: string
  collapsed: Record<string, boolean>
  selection: CardSelection | null
  occupied: ReadonlySet<string>
  onCollapsed: (value: Record<string, boolean>) => void
  onSelect: (selection: CardSelection) => void
  onFailure: (failure: DraftFailure) => void
  onRename: (selection: CardSelection) => void
  onAddBlock: (tabId: string, kind: 'single' | 'repeating') => void
  onAddField: (tabId: string, blockId: string) => void
  onChange: (draft: ConstructorDraft) => void
}) {
  const { t } = useTranslation()
  if (needle && !branchMatches(draft, tab, needle)) return null
  const blocks = draft.blocks.filter((block) => block.tabId === tab.id && blockIsShown(block)).sort((left, right) => left.order - right.order)
  const loose = draft.fields.filter((field) => field.tabId === tab.id && !field.blockId && fieldIsShown(field)).sort((left, right) => left.order - right.order)
  const open = needle ? true : collapsed[tab.id] !== true
  return (
    <div className="mb-1">
      <TreeRow
        id={dragId('tab', tab.id)}
        label={tab.label}
        depth={0}
        selected={selection?.kind === 'tab' && selection.id === tab.id}
        icon={<Square className="h-3.5 w-3.5 fill-muted-foreground text-muted-foreground" aria-hidden />}
        hint={t('personnel.constructor.tab')}
        onLabelChange={(label) => onChange(updateTab(draft, tab.id, { label }))}
        open={open}
        onToggle={() => onCollapsed({ ...collapsed, [tab.id]: open })}
        onSelect={() => onSelect({ kind: 'tab', id: tab.id })}
        menu={[
          { id: 'rename', label: t('personnel.constructor.rename'), onSelect: () => onRename({ kind: 'tab', id: tab.id }) },
          ...(canDuplicateTab(tab) ? [{ id: 'duplicate', label: t('personnel.constructor.duplicate'), onSelect: () => commit(duplicateTab(draft, tab.id, (label) => t('personnel.constructor.copy-name', { name: label })), onChange, onFailure) }] : []),
          { id: 'add-single', label: t('personnel.constructor.add-block'), onSelect: () => onAddBlock(tab.id, 'single') },
          { id: 'add-repeating', label: t('personnel.constructor.add-repeating'), onSelect: () => onAddBlock(tab.id, 'repeating') },
          { id: 'up', label: t('personnel.move-up'), onSelect: () => onChange(moveTab(draft, tab.id, -1)) },
          { id: 'down', label: t('personnel.move-down'), onSelect: () => onChange(moveTab(draft, tab.id, 1)) },
          ...(canHideTab(draft, tab) ? [{ id: 'hide', label: t('personnel.constructor.hide'), onSelect: () => commit(hideTab(draft, tab.id), onChange, onFailure) }] : []),
          ...(canDeleteTab(draft, tab) ? [{ id: 'delete', label: t('personnel.constructor.remove-tab'), onSelect: () => confirmDelete(t('personnel.constructor.delete-confirm')) && commit(deleteTab(draft, tab.id), onChange, onFailure) }] : []),
        ]}
      />
      {open ? (
        <SortableContext items={blocks.map((block) => dragId('block', block.id))} strategy={verticalListSortingStrategy}>
          {blocks.map((block) => (
            <BlockBranch
              key={block.id}
              draft={draft}
              block={block}
              needle={needle}
              tab={tab}
              collapsed={collapsed}
              selection={selection}
              occupied={occupied}
              onCollapsed={onCollapsed}
              onSelect={onSelect}
              onRename={onRename}
              onAddField={onAddField}
              onChange={onChange}
              onFailure={onFailure}
            />
          ))}
        </SortableContext>
      ) : null}
      {open && loose.length > 0 ? (
        <SortableContext items={loose.map((field) => dragId('field', field.id))} strategy={verticalListSortingStrategy}>
          {loose.filter((field) => !needle || field.label.toLowerCase().includes(needle) || tab.label.toLowerCase().includes(needle)).map((field) => (
            <FieldRow key={field.id} draft={draft} field={field} depth={1} selected={selection?.kind === 'field' && selection.id === field.id} occupied={occupied} onSelect={onSelect} onRename={onRename} onChange={onChange} onFailure={onFailure} />
          ))}
        </SortableContext>
      ) : null}
    </div>
  )
}

function commit(result: ConstructorDraft | DraftFailure, onChange: (draft: ConstructorDraft) => void, onFailure: (failure: DraftFailure) => void) {
  if (typeof result === 'string') onFailure(result)
  else onChange(result)
}

function BlockBranch({
  draft,
  block,
  tab,
  needle,
  collapsed,
  selection,
  occupied,
  onCollapsed,
  onSelect,
  onRename,
  onAddField,
  onChange,
  onFailure,
}: {
  draft: ConstructorDraft
  block: PersonnelBlock
  tab: PersonnelTab
  needle: string
  collapsed: Record<string, boolean>
  selection: CardSelection | null
  occupied: ReadonlySet<string>
  onCollapsed: (value: Record<string, boolean>) => void
  onSelect: (selection: CardSelection) => void
  onRename: (selection: CardSelection) => void
  onAddField: (tabId: string, blockId: string) => void
  onChange: (draft: ConstructorDraft) => void
  onFailure: (failure: DraftFailure) => void
}) {
  const { t } = useTranslation()
  const fields = draft.fields.filter((field) => field.blockId === block.id && fieldIsShown(field)).sort((left, right) => left.order - right.order)
  const self = block.label.toLowerCase().includes(needle) || tab.label.toLowerCase().includes(needle)
  const matched = fields.filter((field) => !needle || self || field.label.toLowerCase().includes(needle))
  if (needle && !self && matched.length === 0) return null
  const open = needle ? true : collapsed[block.id] !== true
  return (
    <div>
      <TreeRow
        id={dragId('block', block.id)}
        label={block.label}
        depth={1}
        selected={selection?.kind === 'block' && selection.id === block.id}
        icon={block.kind === 'repeating' ? <Rows3 className="h-3.5 w-3.5" /> : <Square className="h-3.5 w-3.5" />}
        hint={t(block.kind === 'repeating' ? 'personnel.constructor.kind-repeating' : 'personnel.constructor.kind-single')}
        onLabelChange={(label) => onChange(updateBlock(draft, block.id, { label }))}
        open={open}
        onToggle={() => onCollapsed({ ...collapsed, [block.id]: open })}
        onSelect={() => onSelect({ kind: 'block', id: block.id })}
        menu={blockMenu(t, draft, block, occupied, onRename, onAddField, onChange, onFailure)}
      />
      {open ? (
        <SortableContext items={fields.map((field) => dragId('field', field.id))} strategy={verticalListSortingStrategy}>
          {matched.map((field) => (
            <FieldRow key={field.id} draft={draft} field={field} depth={2} selected={selection?.kind === 'field' && selection.id === field.id} occupied={occupied} onSelect={onSelect} onRename={onRename} onChange={onChange} onFailure={onFailure} />
          ))}
        </SortableContext>
      ) : null}
    </div>
  )
}

function FieldRow({
  draft,
  field,
  depth,
  selected,
  occupied,
  onSelect,
  onRename,
  onChange,
  onFailure,
}: {
  draft: ConstructorDraft
  field: PersonnelField
  depth: number
  selected: boolean
  occupied: ReadonlySet<string>
  onSelect: (selection: CardSelection) => void
  onRename: (selection: CardSelection) => void
  onChange: (draft: ConstructorDraft) => void
  onFailure: (failure: DraftFailure) => void
}) {
  const { t } = useTranslation()
  return (
    <TreeRow
      id={dragId('field', field.id)}
      label={field.label}
      depth={depth}
      selected={selected}
      icon={null}
      hint={t(`personnel.types.${field.type}`)}
      onLabelChange={(label) => onChange(updateField(draft, field.id, { label }))}
      required={field.required}
      onSelect={() => onSelect({ kind: 'field', id: field.id })}
      menu={[
        ...(!field.origin || field.origin.type !== 'attribute' ? [{ id: 'rename', label: t('personnel.constructor.rename'), onSelect: () => onRename({ kind: 'field', id: field.id }) }] : []),
        ...(canDuplicateField(field) ? [{ id: 'duplicate', label: t('personnel.constructor.duplicate'), onSelect: () => commit(duplicateField(draft, field.id, (label) => t('personnel.constructor.copy-name', { name: label })), onChange, onFailure) }] : []),
        { id: 'up', label: t('personnel.move-up'), onSelect: () => onChange(moveFieldStep(draft, field.id, -1)) },
        { id: 'down', label: t('personnel.move-down'), onSelect: () => onChange(moveFieldStep(draft, field.id, 1)) },
        ...(canHideField(field) ? [{ id: 'hide', label: t('personnel.constructor.hide'), onSelect: () => commit(hideField(draft, field.id), onChange, onFailure) }] : []),
        ...(canDeleteField(field) ? [{ id: 'delete', label: t('personnel.constructor.remove-field'), onSelect: () => confirmDelete(t('personnel.constructor.delete-confirm')) && commit(deleteField(draft, field.id, occupied), onChange, onFailure) }] : []),
      ]}
    />
  )
}

function blockMenu(
  t: (key: string, options?: Record<string, string>) => string,
  draft: ConstructorDraft,
  block: PersonnelBlock,
  occupied: ReadonlySet<string>,
  onRename: (selection: CardSelection) => void,
  onAddField: (tabId: string, blockId: string) => void,
  onChange: (draft: ConstructorDraft) => void,
  onFailure: (failure: DraftFailure) => void,
) {
  return [
    { id: 'rename', label: t('personnel.constructor.rename'), onSelect: () => onRename({ kind: 'block', id: block.id }) },
    ...(canDuplicateBlock(block) ? [{ id: 'duplicate', label: t('personnel.constructor.duplicate'), onSelect: () => commit(duplicateBlock(draft, block.id, (label) => t('personnel.constructor.copy-name', { name: label })), onChange, onFailure) }] : []),
    { id: 'add', label: t('personnel.constructor.add-field'), onSelect: () => onAddField(block.tabId, block.id) },
    { id: 'up', label: t('personnel.move-up'), onSelect: () => onChange(moveBlockStep(draft, block.id, -1)) },
    { id: 'down', label: t('personnel.move-down'), onSelect: () => onChange(moveBlockStep(draft, block.id, 1)) },
    ...(canHideBlock(draft, block) ? [{ id: 'hide', label: t('personnel.constructor.hide'), onSelect: () => commit(hideBlock(draft, block.id), onChange, onFailure) }] : []),
    ...(canDeleteBlock(draft, block) ? [{ id: 'delete', label: t('personnel.constructor.remove-block'), onSelect: () => confirmDelete(t('personnel.constructor.delete-confirm')) && commit(deleteBlock(draft, block.id, occupied), onChange, onFailure) }] : []),
  ]
}

type MenuItem = { id: string; label: string; onSelect: () => void }

function TreeRow({
  id,
  label,
  depth,
  selected,
  icon,
  hint,
  required,
  open,
  onToggle,
  onSelect,
  menu,
  onLabelChange,
}: {
  id: string
  label: string
  depth: number
  selected: boolean
  icon: ReactNode
  hint?: string
  required?: boolean
  open?: boolean
  onToggle?: () => void
  onSelect: () => void
  menu: MenuItem[]
  onLabelChange: (label: string) => void
}) {
  const { t } = useTranslation()
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(label)
  const inputRef = useRef<HTMLInputElement>(null)
  const cancelled = useRef(false)
  const renaming = useRef(false)
  useEffect(() => {
    if (editing) { inputRef.current?.focus({ preventScroll: true }); inputRef.current?.select() }
  }, [editing])
  const finish = () => {
    if (!cancelled.current && name.trim()) onLabelChange(name.trim())
    setEditing(false)
  }
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id })
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn('flex h-9 min-w-0 items-center gap-1 rounded-md pr-1', selected ? 'bg-primary/15' : 'hover:bg-muted/70', isDragging && 'opacity-70')}
      data-selected={selected ? 'true' : 'false'}
    >
      <span className="shrink-0" style={{ width: depth * 16 }} />
      {onToggle ? (
        <button type="button" className="flex h-7 w-5 items-center justify-center text-muted-foreground" aria-label={open ? t('personnel.constructor.collapse') : t('personnel.constructor.expand')} onClick={onToggle}>
          {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        </button>
      ) : <span className="w-5" />}
      <button type="button" className="flex h-7 w-5 cursor-grab items-center justify-center text-muted-foreground" aria-label={t('personnel.constructor.drag', { name: label })} {...attributes} {...listeners}>
        <GripVertical className="h-3.5 w-3.5" />
      </button>
      {editing ? <Input ref={inputRef} data-tree-rename className="h-7 min-w-0 flex-1" aria-label={t('personnel.constructor.rename')} value={name} maxLength={id.startsWith('field|') ? 120 : 80} onChange={(event) => setName(event.target.value)} onBlur={finish} onKeyDown={(event) => {
        if (event.key === 'Enter') { event.preventDefault(); finish() }
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); cancelled.current = true; setEditing(false) }
      }} /> : <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm" onClick={onSelect}>
        {icon ? <span className="shrink-0 text-muted-foreground">{icon}</span> : null}
        <span className="truncate">{label}</span>
        {required ? <Asterisk className="h-3 w-3 shrink-0 text-primary" aria-label={t('personnel.required')} /> : null}
      </button>}
      {hint ? <span className="ml-auto shrink-0 text-[11px] text-muted-foreground">{hint}</span> : null}
      {(['up', 'down'] as const).map((direction) => {
        const action = menu.find((item) => item.id === direction)
        return action ? <Button key={direction} type="button" variant="ghost" size="icon" className="h-7 w-7 shrink-0" aria-label={action.label + ': ' + label} onClick={action.onSelect}>{direction === 'up' ? <ArrowUp className="h-3.5 w-3.5" /> : <ArrowDown className="h-3.5 w-3.5" />}</Button> : null
      })}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="ghost" size="icon" className="h-7 w-7 shrink-0" aria-label={t('personnel.constructor.row-actions', { name: label })}>
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="z-[80]" onCloseAutoFocus={(event) => { if (renaming.current) { event.preventDefault(); renaming.current = false } }}>
          {menu.filter((item) => item.id !== 'up' && item.id !== 'down').map((item) => <DropdownMenuItem key={item.id} onSelect={item.id === 'rename' ? () => { renaming.current = true; cancelled.current = false; setName(label); setEditing(true) } : item.onSelect}>{item.label}</DropdownMenuItem>)}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

function HiddenCatalog({
  title,
  entries,
  restoreLabel,
  onRestore,
}: {
  title?: string
  entries: HiddenEntry[]
  restoreLabel?: string
  onRestore: (entry: HiddenEntry) => void
}) {
  const { t } = useTranslation()
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-3">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">{title ?? t('personnel.constructor.hidden-title')}</h2>
      </div>
      {entries.length === 0 ? <p className="text-sm text-muted-foreground">{t('personnel.constructor.hidden-empty')}</p> : null}
      <ul className="grid gap-2">
        {entries.map((entry) => (
          <li key={`${entry.kind}-${entry.id}`} className="flex items-center gap-2 rounded-md border border-border px-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm">{entry.label}</p>
              <p className="truncate text-xs text-muted-foreground">
                {t(`personnel.constructor.kinds.${entry.kind}`)}
                {entry.parent ? ` · ${entry.parent}` : ''}
              </p>
              {entry.parentHidden ? <p className="text-xs text-muted-foreground">{t('personnel.constructor.parent-hidden')}</p> : null}
            </div>
            <Button type="button" size="sm" variant="outline" onClick={() => onRestore(entry)}>{restoreLabel ?? t('personnel.constructor.restore')}</Button>
          </li>
        ))}
      </ul>
    </div>
  )
}
