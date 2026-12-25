import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical, MoreHorizontal } from 'lucide-react'
import { DIRECTORY_CATALOG_SECTIONS } from '../../../entities/personnel/model/types'
import { Button } from '../../../shared/ui/button'
import { Input } from '../../../shared/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../../shared/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../shared/ui/select'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../../../shared/ui/dropdown-menu'
import { MembershipChoices } from './membership-choices'

export type CatalogGroup = { id: string; label: string; count: number; sections: string[]; protected?: boolean; transferKind?: string }
export type CatalogGroupAction =
  | { type: 'create'; label: string }
  | { type: 'rename'; id: string; label: string }
  | { type: 'reorder'; ids: string[] }
  | { type: 'sections'; id: string; sections: string[] }
  | { type: 'delete'; id: string; target?: string }

export function CatalogGroupTree({ groups, selectedId, section, query, editable, allowCreate = true, onSelect, onAction, onAddField }: {
  groups: CatalogGroup[]; selectedId: string | null; section: string; query: string; editable: boolean; allowCreate?: boolean
  onSelect: (id: string | null) => void; onAction: (action: CatalogGroupAction) => Promise<void>; onAddField: (id: string) => void
}) {
  const { t } = useTranslation()
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [dialog, setDialog] = useState<{ type: 'delete' | 'sections'; group: CatalogGroup } | null>(null)
  const [target, setTarget] = useState('')
  const [sections, setSections] = useState<string[]>([])
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }))
  const shown = groups.filter((group) => group.label.toLowerCase().includes(query.trim().toLowerCase()))
  const run = async (action: CatalogGroupAction) => {
    if (pending) return false
    setPending(true); setError('')
    try { await onAction(action); return true } catch (caught) { setError(caught instanceof Error ? caught.message : t('directories.errors.generic')); return false } finally { setPending(false) }
  }
  const begin = (type: 'delete' | 'sections', group: CatalogGroup) => { setError(''); setTarget(''); setSections(group.sections); setDialog({ type, group }) }
  const reorder = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id || query.trim()) return
    const from = groups.findIndex((group) => group.id === active.id), to = groups.findIndex((group) => group.id === over.id)
    if (from >= 0 && to >= 0) void run({ type: 'reorder', ids: arrayMove(groups, from, to).map((group) => group.id) })
  }
  const create = () => { if (name.trim()) void run({ type: 'create', label: name.trim() }).then((ok) => { if (ok) { setCreating(false); setName('') } }) }
  const remove = (group: CatalogGroup) => {
    const remaining = group.sections.filter((id) => id !== section)
    if (remaining.length) void run({ type: 'sections', id: group.id, sections: remaining }).then((ok) => { if (ok && selectedId === group.id) onSelect(null) })
    else begin('delete', group)
  }
  return <div className="space-y-1">
    {editable && allowCreate ? <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => { setCreating(true); setError('') }}>{t('personnel.group-create')}</Button> : null}
    {creating ? <div className="space-y-2 rounded-md border border-border p-2">
      <Input autoFocus value={name} maxLength={80} disabled={pending} aria-label={t('personnel.group-name')} placeholder={t('personnel.group-name')} onChange={(event) => setName(event.target.value)} onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); setCreating(false) } if (event.key === 'Enter') create() }} />
      <div className="flex flex-wrap gap-2"><Button type="button" size="sm" disabled={pending || !name.trim()} onClick={create}>{t('directories.save')}</Button><Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => setCreating(false)}>{t('directories.cancel')}</Button></div>
    </div> : null}
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={reorder}><SortableContext items={shown.map((group) => group.id)} strategy={verticalListSortingStrategy}>
      {shown.map((group) => <CatalogGroupRow key={group.id} group={group} active={selectedId === group.id} editable={editable && !pending} draggable={editable && !pending && !query.trim()} onSelect={() => onSelect(group.id)} onRename={(label) => run({ type: 'rename', id: group.id, label })} onAdd={() => onAddField(group.id)} onSections={() => begin('sections', group)} onRemove={() => remove(group)} onDelete={() => begin('delete', group)} />)}
    </SortableContext></DndContext>
    {error && !dialog ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    <Dialog open={dialog != null} onOpenChange={(open) => { if (!open && !pending) setDialog(null) }}><DialogContent>
      <DialogHeader><DialogTitle>{t(dialog?.type === 'sections' ? 'personnel.group-sections' : 'personnel.group-delete')}</DialogTitle><DialogDescription>{dialog?.type === 'sections' ? dialog.group.label : t('personnel.group-delete-description', { name: dialog?.group.label })}</DialogDescription></DialogHeader>
      {dialog?.type === 'sections' ? <MembershipChoices labelledBy="catalog-group-membership" value={sections} onChange={setSections} disabled={pending} options={DIRECTORY_CATALOG_SECTIONS.map((id) => ({ value: id, label: t(`directories.sections.${id}`), disabled: dialog.group.protected && dialog.group.sections.includes(id) }))} /> : dialog?.group.count ? <Select value={target} onValueChange={setTarget}><SelectTrigger aria-label={t('personnel.group-transfer')}><SelectValue placeholder={t('personnel.group-transfer')} /></SelectTrigger><SelectContent>{groups.filter((group) => group.id !== dialog.group.id && group.transferKind === dialog.group.transferKind).map((group) => <SelectItem key={group.id} value={group.id}>{group.label}</SelectItem>)}</SelectContent></Select> : null}
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      <DialogFooter><Button type="button" variant="outline" disabled={pending} onClick={() => setDialog(null)}>{t('directories.cancel')}</Button><Button type="button" disabled={pending || !dialog || (dialog.type === 'sections' ? !sections.length : !!dialog.group.count && !target)} onClick={() => { if (!dialog) return; const action: CatalogGroupAction = dialog.type === 'sections' ? { type: 'sections', id: dialog.group.id, sections } : { type: 'delete', id: dialog.group.id, target: target || undefined }; void run(action).then((ok) => { if (ok) { setDialog(null); if (action.type === 'delete') onSelect(null) } }) }}>{t(dialog?.type === 'delete' ? 'personnel.group-delete' : 'directories.save')}</Button></DialogFooter>
    </DialogContent></Dialog>
  </div>
}

function CatalogGroupRow({ group, active, editable, draggable, onSelect, onRename, onAdd, onSections, onRemove, onDelete }: {
  group: CatalogGroup; active: boolean; editable: boolean; draggable: boolean; onSelect: () => void; onRename: (label: string) => Promise<boolean>; onAdd: () => void; onSections: () => void; onRemove: () => void; onDelete: () => void
}) {
  const { t } = useTranslation()
  const [renaming, setRenaming] = useState(false)
  const [name, setName] = useState(group.label)
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition } = useSortable({ id: group.id, disabled: !draggable })
  return <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={`flex min-w-0 items-center gap-1 rounded-lg pl-4 ${active ? 'bg-primary/10' : ''}`}>
    {editable ? <Button ref={setActivatorNodeRef} type="button" variant="ghost" size="icon" className="h-7 w-6 shrink-0 cursor-grab touch-none" disabled={!draggable} aria-label={t('personnel.group-drag', { name: group.label })} {...attributes} {...listeners}><GripVertical className="h-4 w-4" /></Button> : null}
    {renaming ? <Input autoFocus value={name} maxLength={80} aria-label={t('personnel.group-name')} onChange={(event) => setName(event.target.value)} onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); setRenaming(false) } if (event.key === 'Enter' && name.trim()) void onRename(name.trim()).then((ok) => { if (ok) setRenaming(false) }) }} /> : <button type="button" onClick={onSelect} aria-current={active ? 'true' : undefined} className="min-w-0 flex-1 truncate py-2 text-left text-sm">{group.label}</button>}
    <span className="text-xs text-muted-foreground">{group.count}</span>
    {editable ? <DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" className="h-7 w-7 shrink-0" aria-label={t('personnel.group-actions', { name: group.label })}><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger><DropdownMenuContent onCloseAutoFocus={(event) => { if (renaming) event.preventDefault() }}>
      <DropdownMenuItem onSelect={onAdd}>{t('personnel.constructor.add-field')}</DropdownMenuItem>
      <DropdownMenuItem onSelect={() => { setName(group.label); setRenaming(true) }}>{t('personnel.group-rename')}</DropdownMenuItem>
      <DropdownMenuItem onSelect={onSections}>{t('personnel.group-sections')}</DropdownMenuItem>
      {!group.protected ? <DropdownMenuItem onSelect={onRemove}>{t('personnel.group-unlink')}</DropdownMenuItem> : null}
      {!group.protected ? <DropdownMenuItem onSelect={onDelete}>{t('personnel.group-delete')}</DropdownMenuItem> : null}
    </DropdownMenuContent></DropdownMenu> : null}
  </div>
}
