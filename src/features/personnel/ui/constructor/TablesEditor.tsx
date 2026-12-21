import { useState } from 'react'
import {
  DndContext,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import { restrictToVerticalAxis } from '@dnd-kit/modifiers'
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { inheritAccess } from '../../../../entities/personnel/model/access'
import { PERSONNEL_TABLE_IDS, requiredColumn, type PersonnelTableId } from '../../../../entities/personnel/model/table-config'
import type { PersonnelAccessRule } from '../../../../entities/personnel/model/types'
import { cn } from '../../../../shared/lib/utils'
import { Input } from '../../../../shared/ui/input'
import { Switch } from '../../../../shared/ui/switch'
import {
  renameTableColumn,
  reorderTableColumns,
  setTableAccess,
  setTableColumnVisible,
  setTableFilter,
  type ConstructorDraft,
} from '../../model/constructor-draft'
import { RegistryEditor } from './RegistryEditor'

const GROUPS: Array<{ id: string; tables: PersonnelTableId[] }> = [
  { id: 'registry', tables: ['registry'] },
  { id: 'schedules', tables: ['schedule.training', 'schedule.attestation', 'schedule.medical'] },
  { id: 'rest', tables: ['admissions', 'courses', 'documents'] },
]

export function TablesEditor({
  organizationId,
  draft,
  roles,
  tableId,
  onTable,
  onChange,
}: {
  organizationId: number
  draft: ConstructorDraft
  roles: Array<{ id: string; displayName: string }>
  tableId: PersonnelTableId
  onTable: (tableId: PersonnelTableId) => void
  onChange: (draft: ConstructorDraft) => void
}) {
  const { t } = useTranslation()
  const table = draft.tableConfigs.find((item) => item.tableId === tableId)
  return (
    <div className="flex min-h-0 min-w-0 flex-1">
      <aside className="w-56 shrink-0 overflow-auto border-r border-border p-3">
        <p className="mb-2 text-xs font-medium text-muted-foreground">{t('personnel.constructor.tables-list')}</p>
        {GROUPS.map((group) => (
          <div key={group.id} className="mb-3">
            {group.id !== 'registry' ? <p className="mb-1 text-xs text-muted-foreground">{t(`personnel.constructor.table-groups.${group.id}`)}</p> : null}
            {group.tables.map((id) => (
              <button
                key={id}
                type="button"
                className={cn('block w-full rounded-md px-2 py-1.5 text-left text-sm', tableId === id ? 'bg-primary text-primary-foreground' : 'hover:bg-muted')}
                onClick={() => onTable(id)}
              >
                {t(`personnel.constructor.tables.${id}`)}
              </button>
            ))}
          </div>
        ))}
        <p className="mt-4 text-xs text-muted-foreground">{t('personnel.constructor.org-structure-note')}</p>
      </aside>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-auto">
        {tableId === 'registry' ? <RegistryEditor organizationId={organizationId} draft={draft} onChange={onChange} /> : null}
        {table && tableId !== 'registry' ? (
          <div className="min-h-0 flex-1 overflow-auto">
            <ColumnSettings tableId={tableId} columns={table.columns} onChange={onChange} draft={draft} />
          </div>
        ) : null}
        {table ? (
          <div className="grid gap-4 border-t border-border p-4 lg:grid-cols-2">
            <section>
              <h3 className="mb-2 text-sm font-semibold">{t('personnel.constructor.filters')}</h3>
              {table.filters.map((filter) => (
                <label key={filter.id} className="flex items-center justify-between gap-3 py-1 text-sm">
                  {t(`personnel.constructor.filter-names.${filter.id}`)}
                  <Switch checked={filter.enabled} onCheckedChange={(checked) => onChange(setTableFilter(draft, tableId, filter.id, checked))} aria-label={t(`personnel.constructor.filter-names.${filter.id}`)} />
                </label>
              ))}
            </section>
            <section>
              <h3 className="mb-2 text-sm font-semibold">{t('personnel.constructor.table-access')}</h3>
              <p className="mb-2 text-xs text-muted-foreground">{t('personnel.constructor.table-access-note')}</p>
              <AccessSelect
                rule={table.access ?? inheritAccess()}
                roles={roles}
                onChange={(access) => onChange(setTableAccess(draft, tableId, access))}
              />
            </section>
          </div>
        ) : null}
      </div>
    </div>
  )
}

function ColumnSettings({
  tableId,
  columns,
  draft,
  onChange,
}: {
  tableId: string
  columns: ConstructorDraft['tableConfigs'][number]['columns']
  draft: ConstructorDraft
  onChange: (draft: ConstructorDraft) => void
}) {
  const { t } = useTranslation()
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))
  const ordered = [...columns].sort((left, right) => left.order - right.order)
  const onDragEnd = (event: DragEndEvent) => {
    if (!event.over) return
    onChange(reorderTableColumns(draft, tableId, String(event.active.id), String(event.over.id)))
  }
  return (
    <DndContext sensors={sensors} modifiers={[restrictToVerticalAxis]} onDragEnd={onDragEnd}>
      <div className="p-4">
        <h3 className="mb-2 text-sm font-semibold">{t('personnel.constructor.columns')}</h3>
        <SortableContext items={ordered.map((column) => column.id)} strategy={verticalListSortingStrategy}>
          <div className="space-y-1">
            {ordered.map((column) => (
              <ColumnRow
                key={column.id}
                column={column}
                locked={requiredColumn(tableId, column.id)}
                onVisible={(visible) => {
                  const next = setTableColumnVisible(draft, tableId, column.id, visible)
                  if (next !== 'protected') onChange(next)
                }}
                onLabel={(label) => onChange(renameTableColumn(draft, tableId, column.id, label))}
              />
            ))}
          </div>
        </SortableContext>
      </div>
    </DndContext>
  )
}

function ColumnRow({
  column,
  locked,
  onVisible,
  onLabel,
}: {
  column: { id: string; visible: boolean; label: string }
  locked: boolean
  onVisible: (visible: boolean) => void
  onLabel: (label: string) => void
}) {
  const { t } = useTranslation()
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: column.id })
  const [custom, setCustom] = useState(column.label !== '')
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className="flex items-center gap-2 rounded-md border border-border px-2 py-1.5">
      <button type="button" className="text-muted-foreground" aria-label={t('personnel.constructor.drag', { name: column.label || t(`personnel.records.columns.${column.id}`) })} {...attributes} {...listeners}>
        <GripVertical className="h-4 w-4" />
      </button>
      <Switch checked={column.visible} disabled={locked} onCheckedChange={onVisible} aria-label={t('personnel.constructor.nav-visibility')} />
      {custom ? (
        <Input value={column.label} aria-label={t('personnel.records.columns.' + column.id)} onChange={(event) => onLabel(event.target.value)} />
      ) : (
        <button type="button" className="flex-1 text-left text-sm" onClick={() => setCustom(true)}>{t(`personnel.records.columns.${column.id}`)}</button>
      )}
    </div>
  )
}

function AccessSelect({
  rule,
  roles,
  onChange,
}: {
  rule: PersonnelAccessRule
  roles: Array<{ id: string; displayName: string }>
  onChange: (rule: PersonnelAccessRule) => void
}) {
  const { t } = useTranslation()
  return (
    <div className="space-y-2">
      <select
        className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm"
        value={rule.mode}
        onChange={(event) => onChange(event.target.value === 'roles' ? { mode: 'roles', viewRoleIds: rule.viewRoleIds, editRoleIds: rule.editRoleIds } : inheritAccess())}
      >
        <option value="inherit">{t('personnel.constructor.access-inherit')}</option>
        <option value="roles">{t('personnel.constructor.access-roles')}</option>
      </select>
      {rule.mode === 'roles' ? roles.map((role) => (
        <label key={role.id} className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={rule.viewRoleIds.includes(role.id)}
            onChange={(event) => {
              const viewRoleIds = event.target.checked ? [...rule.viewRoleIds, role.id] : rule.viewRoleIds.filter((id) => id !== role.id)
              onChange({ mode: 'roles', viewRoleIds, editRoleIds: rule.editRoleIds.filter((id) => viewRoleIds.includes(id)) })
            }}
          />
          {role.displayName}
        </label>
      )) : null}
    </div>
  )
}

export function tableIds(): readonly PersonnelTableId[] {
  return PERSONNEL_TABLE_IDS
}
