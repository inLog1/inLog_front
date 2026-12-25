import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import { restrictToVerticalAxis } from '@dnd-kit/modifiers'
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '../../../../shared/lib/utils'
import { Button } from '../../../../shared/ui/button'
import { Input } from '../../../../shared/ui/input'
import { Switch } from '../../../../shared/ui/switch'
import { TabButton } from '../../../../shared/ui/tab-button'
import { inheritAccess } from '../../../../entities/personnel/model/access'
import {
  moveView,
  renameView,
  reorderScheduleViews,
  reorderViews,
  setViewVisible,
  updateScheduleView,
  type ConstructorDraft,
  type DraftFailure,
} from '../../model/constructor-draft'
import { dragId, parseDragId } from './controls'

export function SectionNavEditor({
  draft,
  roles,
  previewRoleClosed,
  onChange,
  onFailure,
}: {
  draft: ConstructorDraft
  roles: Array<{ id: string; displayName: string }>
  previewRoleClosed: boolean
  onChange: (draft: ConstructorDraft) => void
  onFailure: (failure: DraftFailure) => void
}) {
  const { t } = useTranslation()
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const views = draft.sectionViews.filter((view) => view.key !== 'structure').sort((left, right) => left.order - right.order)
  const visible = views.filter((view) => view.visible && (view.key !== 'schedules' || draft.scheduleViews.some((item) => item.visible)))
  const onDragEnd = (event: DragEndEvent) => {
    const active = parseDragId(String(event.active.id))
    const over = event.over ? parseDragId(String(event.over.id)) : null
    if (!active || !over || active.kind !== 'view') return
    onChange(reorderViews(draft, active.id, over.id))
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-auto p-4">
        <header className="mb-3">
          <h2 className="text-sm font-semibold">{t('personnel.constructor.nav-title')}</h2>
          <p className="text-xs text-muted-foreground">{t('personnel.constructor.nav-lead')}</p>
        </header>
        <DndContext sensors={sensors} modifiers={[restrictToVerticalAxis]} onDragEnd={onDragEnd}>
          <div className="min-w-0 overflow-x-auto rounded-md border border-border">
            <table className="w-full min-w-[40rem] border-collapse text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="w-16 px-3 py-2 font-medium">{t('personnel.constructor.nav-order')}</th>
                  <th className="px-3 py-2 font-medium">{t('personnel.constructor.nav-name')}</th>
                  <th className="px-3 py-2 font-medium">{t('personnel.constructor.nav-access')}</th>
                  <th className="px-3 py-2 font-medium">{t('personnel.constructor.nav-visibility')}</th>
                  <th className="px-3 py-2 font-medium">{t('personnel.constructor.nav-actions')}</th>
                </tr>
              </thead>
              <SortableContext items={views.map((view) => dragId('view', view.id))} strategy={verticalListSortingStrategy}>
                <tbody>
                  {views.map((view, index) => (
                    <ViewRow
                      key={view.id}
                      index={index + 1}
                      viewId={view.id}
                      draft={draft}
                      onChange={onChange}
                      onFailure={onFailure}
                    />
                  ))}
                </tbody>
              </SortableContext>
            </table>
          </div>
        </DndContext>
        <section className="mt-4 space-y-2">
          <h3 className="text-sm font-semibold">{t('personnel.constructor.schedule-views')}</h3>
          <p className="text-xs text-muted-foreground">{t('personnel.constructor.schedule-views-lead')}</p>
          {[...draft.scheduleViews].sort((left, right) => left.order - right.order).map((view) => (
            <div key={view.id} className="flex flex-wrap items-center gap-2 rounded-md border border-border px-2 py-2">
              <Input aria-label={t('personnel.tab-label')} value={view.label} maxLength={80} onChange={(event) => onChange(updateScheduleView(draft, view.id, { label: event.target.value }))} />
              <Switch checked={view.visible} aria-label={t('personnel.constructor.nav-visibility')} onCheckedChange={(checked) => onChange(updateScheduleView(draft, view.id, { visible: checked }))} />
              <Button type="button" variant="ghost" size="sm" onClick={() => onChange(reorderScheduleViews(draft, view.id, neighborId(draft, view.id, -1)))}>{t('personnel.move-up')}</Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => onChange(reorderScheduleViews(draft, view.id, neighborId(draft, view.id, 1)))}>{t('personnel.move-down')}</Button>
              <select
                className="h-8 rounded-md border border-border bg-background px-2 text-xs"
                value={view.access?.mode ?? 'inherit'}
                aria-label={t('personnel.constructor.table-access')}
                onChange={(event) => onChange(updateScheduleView(draft, view.id, { access: event.target.value === 'roles' ? { mode: 'roles', viewRoleIds: view.access?.viewRoleIds ?? [], editRoleIds: [] } : inheritAccess() }))}
              >
                <option value="inherit">{t('personnel.constructor.access-inherit')}</option>
                <option value="roles">{t('personnel.constructor.access-roles')}</option>
              </select>
              {view.access?.mode === 'roles' ? roles.map((role) => (
                <label key={role.id} className="flex items-center gap-1 text-xs">
                  <input
                    type="checkbox"
                    checked={view.access?.viewRoleIds.includes(role.id) ?? false}
                    onChange={(event) => {
                      const current = view.access?.viewRoleIds ?? []
                      const viewRoleIds = event.target.checked ? [...current, role.id] : current.filter((id) => id !== role.id)
                      onChange(updateScheduleView(draft, view.id, { access: { mode: 'roles', viewRoleIds, editRoleIds: [] } }))
                    }}
                  />
                  {role.displayName}
                </label>
              )) : null}
            </div>
          ))}
        </section>
      </div>
      <section className="shrink-0 border-t border-border px-4 py-3">
        <h2 className="text-sm font-semibold">{t('personnel.constructor.preview-nav-title')}</h2>
        <p className="mb-3 text-xs text-muted-foreground">{t('personnel.constructor.preview-nav-note')}</p>
        {previewRoleClosed ? <p className="text-sm text-muted-foreground">{t('personnel.constructor.preview-closed')}</p> : (
          <div className="flex gap-4 overflow-x-auto border-b border-border" role="tablist" aria-label={t('personnel.constructor.preview-nav-title')}>
            {visible.map((view, index) => (
              <TabButton key={view.id} active={index === 0} onClick={() => undefined}>{view.label}</TabButton>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

function ViewRow({
  index,
  viewId,
  draft,
  onChange,
  onFailure,
}: {
  index: number
  viewId: string
  draft: ConstructorDraft
  onChange: (draft: ConstructorDraft) => void
  onFailure: (failure: DraftFailure) => void
}) {
  const { t } = useTranslation()
  const view = draft.sectionViews.find((item) => item.id === viewId)
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: dragId('view', viewId) })
  if (!view) return null
  return (
    <tr ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cn('border-b border-border last:border-b-0', isDragging && 'opacity-70')}>
      <td className="px-3 py-2">
        <button type="button" className="inline-flex items-center gap-1 text-muted-foreground" aria-label={t('personnel.constructor.drag', { name: view.label })} {...attributes} {...listeners}>
          <GripVertical className="h-3.5 w-3.5" />
          <span>{index}</span>
        </button>
      </td>
      <td className="px-3 py-2">
        <Input
          aria-label={t('personnel.tab-label')}
          value={view.label}
          maxLength={80}
          onChange={(event) => onChange(renameView(draft, view.id, event.target.value))}
        />
        {!view.configurable ? <p className="mt-1 text-xs text-muted-foreground">{t('personnel.constructor.nav-empty')}</p> : null}
      </td>
      <td className="px-3 py-2 text-muted-foreground">{t('personnel.constructor.nav-access-inherited')}</td>
      <td className="px-3 py-2">
        <Switch
          checked={view.visible}
          disabled={view.system}
          aria-label={t('personnel.constructor.nav-visibility')}
          onCheckedChange={(checked) => {
            const result = setViewVisible(draft, view.id, checked)
            if (result === 'protected') onFailure(result)
            else onChange(result)
          }}
        />
      </td>
      <td className="px-3 py-2">
        <div className="flex gap-1">
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange(moveView(draft, view.id, -1))}>{t('personnel.move-up')}</Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange(moveView(draft, view.id, 1))}>{t('personnel.move-down')}</Button>
        </div>
      </td>
    </tr>
  )
}

function neighborId(draft: ConstructorDraft, viewId: string, step: number): string {
  const ordered = [...draft.scheduleViews].sort((left, right) => left.order - right.order)
  const index = ordered.findIndex((view) => view.id === viewId)
  return ordered[index + step]?.id ?? viewId
}
