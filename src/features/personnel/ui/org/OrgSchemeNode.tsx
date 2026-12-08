import { memo } from 'react'
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import { useTranslation } from 'react-i18next'
import { Briefcase, ChevronLeft, ChevronRight, GripVertical, MoreHorizontal, Users } from 'lucide-react'
import { personInitials } from '../../../../entities/personnel/model/registry'
import type { SchemePerson } from '../../model/org-scheme'
import { Avatar, AvatarFallback, AvatarImage } from '../../../../shared/ui/avatar'
import { Button } from '../../../../shared/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../../../../shared/ui/dropdown-menu'
import { Popover, PopoverContent, PopoverTrigger } from '../../../../shared/ui/popover'

export type SchemeNodeData = {
  kind: 'department' | 'workplace'
  recordId: string
  name: string
  code: string
  typeLabel: string
  staffCount: number | null
  occupancy: number | null
  showStaff: boolean
  showOccupancy: boolean
  headcountVisible: boolean
  count: number
  directCount: number
  hasChildren: boolean
  collapsed: boolean
  highlighted: boolean
  editing: boolean
  people: SchemePerson[]
  canUpdate: boolean
  canCreate: boolean
  parentName: string
  readOnly: boolean
  onToggle: (key: string) => void
  onOpen: (id: string) => void
  onOpenEmployee: (id: string) => void
  onEdit: () => void
  onAdd: () => void
  onMove: () => void
}

export type SchemeFlowNode = Node<SchemeNodeData, 'scheme'>

function openAfterMenu(action: () => void) {
  window.setTimeout(action, 0)
}

export const OrgSchemeNode = memo(function OrgSchemeNode({ id, data }: NodeProps<SchemeFlowNode>) {
  const { t } = useTranslation()
  const workplace = data.kind === 'workplace'
  const metrics = [
    data.showStaff && data.staffCount != null ? `${t('orgStructure.canvas.staff')} ${data.staffCount}` : '',
    data.showOccupancy && data.occupancy != null ? `${data.occupancy}%` : '',
  ].filter(Boolean)
  return (
    <article
      className={`flex h-full w-full flex-col rounded-xl border bg-card px-3 py-2.5 text-card-foreground shadow-sm ${data.highlighted ? 'border-primary ring-2 ring-primary/30' : 'border-border'} ${workplace ? 'border-dashed' : ''}`}
    >
      <Handle type="target" position={Position.Left} isConnectable={false} className="!size-2 !border-0 !bg-transparent" />
      <Handle type="source" position={Position.Right} isConnectable={false} className="!size-2 !border-0 !bg-transparent" />
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 flex-1 truncate text-[11px] font-medium text-muted-foreground">
          {workplace ? <Briefcase className="mr-1 inline size-3" /> : null}
          {[data.code, data.typeLabel].filter(Boolean).join(' · ') || data.typeLabel || t('orgStructure.canvas.department')}
        </p>
        <div className="flex shrink-0 items-center gap-0.5">
          {data.headcountVisible ? (
            <Popover>
              <PopoverTrigger asChild>
                <Button type="button" size="sm" variant="ghost" className="nodrag nopan h-7 gap-1 px-2 text-primary" aria-label={t('orgStructure.canvas.employees')}>
                  <Users className="size-3.5" />
                  {data.count}
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="nodrag nopan w-80 p-0">
                <EmployeeList data={data} />
              </PopoverContent>
            </Popover>
          ) : null}
          {data.readOnly ? null : (
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="nodrag nopan size-7"
                  aria-label={t('orgStructure.actions')}
                  onPointerDown={(event) => event.stopPropagation()}
                >
                  <MoreHorizontal className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="nodrag nopan"
                onPointerDown={(event) => event.stopPropagation()}
                onCloseAutoFocus={(event) => event.preventDefault()}
              >
                {workplace ? null : <DropdownMenuItem onSelect={() => data.onOpen(data.recordId)}>{t('orgStructure.open')}</DropdownMenuItem>}
                {data.canUpdate ? <DropdownMenuItem onSelect={() => openAfterMenu(data.onEdit)}>{t('orgStructure.edit')}</DropdownMenuItem> : null}
                {data.canCreate || data.canUpdate ? (
                  <DropdownMenuItem onSelect={() => openAfterMenu(data.onAdd)}>
                    {workplace
                      ? (data.parentName ? t('orgStructure.canvas.add-in-parent', { name: data.parentName }) : t('orgStructure.add'))
                      : t('orgStructure.add-child')}
                  </DropdownMenuItem>
                ) : null}
                {data.canUpdate && !workplace ? <DropdownMenuItem onSelect={() => openAfterMenu(data.onMove)}>{t('orgStructure.move')}</DropdownMenuItem> : null}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {data.editing ? (
            <button type="button" className="scheme-drag flex size-7 cursor-grab items-center justify-center rounded-md text-muted-foreground hover:bg-accent active:cursor-grabbing" aria-label={t('orgStructure.canvas.drag', { name: data.name })}>
              <GripVertical className="size-4" />
            </button>
          ) : null}
        </div>
      </div>
      <button type="button" className="nodrag nopan mt-1 min-h-10 flex-1 text-left" onClick={() => { if (!workplace) data.onOpen(data.recordId) }}>
        <span className="line-clamp-3 break-words text-sm font-medium leading-snug">{data.name}</span>
      </button>
      {metrics.length > 0 ? <p className="truncate text-[11px] text-muted-foreground">{metrics.join(' · ')}</p> : null}
      {data.hasChildren ? (
        <div className="mt-1 flex justify-end">
          <Button type="button" size="sm" variant="ghost" className="nodrag nopan h-7 px-2" aria-expanded={!data.collapsed} onClick={() => data.onToggle(id)}>
            {data.collapsed ? <ChevronRight className="size-4" /> : <ChevronLeft className="size-4" />}
            {data.collapsed ? t('orgStructure.canvas.expand') : t('orgStructure.canvas.collapse')}
          </Button>
        </div>
      ) : null}
    </article>
  )
})

function EmployeeList({ data }: { data: SchemeNodeData }) {
  const { t } = useTranslation()
  const nested = data.kind === 'department' && data.directCount !== data.count
  return (
    <div>
      <div className="border-b border-border px-3 py-2">
        <p className="text-sm font-medium">{t('orgStructure.canvas.employees')}</p>
        <p className="text-xs text-muted-foreground">
          {nested
            ? `${t('orgStructure.canvas.direct')} ${data.directCount} · ${t('orgStructure.canvas.with-children')} ${data.count}`
            : `${t('orgStructure.canvas.direct')} ${data.count}`}
        </p>
      </div>
      {data.people.length === 0 ? (
        <p className="px-3 py-3 text-sm text-muted-foreground">{t('orgStructure.canvas.no-employees')}</p>
      ) : (
        <ul className="max-h-64 overflow-y-auto py-1">
          {data.people.map((person) => {
            const place = [person.position, person.workplaceName, person.departmentName].filter(Boolean).join(' · ')
            return (
              <li key={person.id}>
                <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-accent" onClick={() => data.onOpenEmployee(person.id)}>
                  <Avatar className="size-8">
                    {person.photo ? <AvatarImage src={person.photo} alt="" /> : null}
                    <AvatarFallback className="text-xs">{personInitials(person.name)}</AvatarFallback>
                  </Avatar>
                  <span className="min-w-0">
                    <span className="block truncate text-sm">{person.name}</span>
                    {place ? <span className="block truncate text-xs text-muted-foreground">{place}</span> : null}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
