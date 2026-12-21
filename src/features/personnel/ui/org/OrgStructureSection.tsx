import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Building2, Briefcase, ChevronDown, ChevronRight, Download, Layers, MoreHorizontal, Network, Plus, Search, Settings, Users } from 'lucide-react'
import { toast } from 'sonner'
import {
  csvDocument,
  personnelError,
  useArchiveOrgNodeMutation,
  useArchiveOrgWorkplaceMutation,
  useCreateOrgNodeMutation,
  useCreateOrgWorkplaceMutation,
  useDeleteDirectoryRecordMutation,
  useGetOrgStructureQuery,
  useUpdateOrgNodeMutation,
  useUpdateOrgWorkplaceMutation,
  type OrgStructureSnapshot,
} from '../../../../entities/personnel'
import { ensureOrgRegistry, type OrgColumn, type OrgFilterId, type OrgHeadcountMode, type OrgIconKey, type OrgStructureConfig } from '../../../../entities/personnel/model/org-structure'
import { Button } from '../../../../shared/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../../../shared/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../../../../shared/ui/dropdown-menu'
import { Input } from '../../../../shared/ui/input'
import { PageState } from '../../../../shared/ui/page'
import { TabButton } from '../../../../shared/ui/tab-button'
import { departmentsForExport, headcountValue, tableColumns, visibleDepartmentIds } from '../../model/org-registry'
import { buildSchemeItems, peopleInDepartment, schemeEmployees } from '../../model/org-scheme'
import { AddEmployeeDialog } from '../AddEmployeeDialog'
import { EditEmployeeDialog } from '../EditEmployeeDialog'
import { OrgDepartmentPanel } from './OrgDepartmentPanel'
import { OrgSchemeCanvas } from './OrgSchemeCanvas'
import { OrgStructureImport } from './OrgStructureImport'
import { HeadcountText, OrgStructureSettings, columnText, columnTitle } from './OrgStructureSettings'

const ICONS: Record<OrgIconKey, typeof Building2> = {
  building: Building2,
  layers: Layers,
  users: Users,
  briefcase: Briefcase,
}
const selectClass = 'flex h-9 w-full rounded-md border border-border bg-transparent px-3 text-sm'

type NodeRow = OrgStructureSnapshot['nodes'][number]
type Seat = OrgStructureSnapshot['workplaces'][number]
type DialogState =
  | { mode: 'create'; parentId: string | null }
  | { mode: 'edit'; nodeId: string }
  | { mode: 'move'; nodeId: string }
  | { mode: 'workplace'; departmentId: string }
  | { mode: 'edit-workplace'; workplaceId: string }

export function OrgStructureSection({
  organizationId,
  previewConfig = null,
  organizationName = '',
}: {
  organizationId: number
  previewConfig?: OrgStructureConfig | null
  organizationName?: string
}) {
  const { t } = useTranslation()
  const query = useGetOrgStructureQuery({ organizationId })
  const [settings, setSettings] = useState(false)
  const [view, setView] = useState<'table' | 'scheme'>('scheme')
  const [queryText, setQueryText] = useState('')
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [selected, setSelected] = useState<string | null>(null)
  const [foldRequest, setFoldRequest] = useState<{ mode: 'expand' | 'collapse'; serial: number } | null>(null)
  const [dialog, setDialog] = useState<DialogState | null>(null)
  const [importOpen, setImportOpen] = useState(false)
  const [employeeId, setEmployeeId] = useState<string | null>(null)
  const [creatingEmployee, setCreatingEmployee] = useState(false)
  const [filterValues, setFilterValues] = useState<Partial<Record<OrgFilterId, string>>>({})
  const seededOrg = useRef<number | null>(null)
  const data = query.data
  const rawConfig = previewConfig ?? data?.config ?? null
  const config = rawConfig ? ensureOrgRegistry(rawConfig) : null
  const readOnly = previewConfig != null

  useEffect(() => {
    if (!data || seededOrg.current === organizationId) return
    seededOrg.current = organizationId
    const root = data.nodes.find((node) => !node.archived && !node.parentId)
    setSelected(root?.id ?? null)
  }, [data, organizationId])

  if (query.isLoading) return <PageState kind="loading" description={t('orgStructure.loading')} />
  if (query.isError || !data || !config) {
    return <PageState kind="error" description={t(`orgStructure.errors.${personnelError(query.error).code}`, { defaultValue: t('orgStructure.errors.generic') })} />
  }
  if (!data.permissions.read && !previewConfig) {
    return <PageState kind="empty" description={t('orgStructure.errors.forbidden')} />
  }

  const nodes = data.nodes.filter((node) => !node.archived)
  const seats = data.workplaces.filter((seat) => !seat.archived)
  const needle = config.registry.searchVisible ? queryText.trim().toLowerCase() : ''
  const activeFilters = config.registry.filters.map((filter) => ({ id: filter.id, value: filterValues[filter.id] ?? '' }))
  const filtering = needle.length > 0 || activeFilters.some((filter) => filter.value.trim() !== '')
  const kept = visibleDepartmentIds(nodes, needle, activeFilters)
  const shownNodes = kept ? nodes.filter((node) => kept.has(node.id)) : nodes
  const shownIds = new Set(shownNodes.map((node) => node.id))
  const shownSeats = kept ? seats.filter((seat) => seat.departmentId != null && shownIds.has(seat.departmentId)) : seats
  const columns = tableColumns(config)
  const selectedNode = selected ? nodes.find((node) => node.id === selected) ?? null : null
  const departmentPeople = selectedNode && data.headcountVisible
    ? peopleInDepartment(selectedNode.id, buildSchemeItems(config, nodes, seats, t('orgStructure.canvas.workplace')), schemeEmployees(data.employees))
    : []
  const expandAll = () => {
    setExpanded({})
    setFoldRequest((current) => ({ mode: 'expand', serial: (current?.serial ?? 0) + 1 }))
  }
  const collapseAll = () => {
    const next: Record<string, boolean> = {}
    for (const node of nodes) {
      const hasChildren = nodes.some((item) => item.parentId === node.id) || seats.some((seat) => seat.departmentId === node.id)
      if (hasChildren) next[node.id] = false
    }
    setExpanded(next)
    setFoldRequest((current) => ({ mode: 'collapse', serial: (current?.serial ?? 0) + 1 }))
  }
  const exportTable = () => {
    const headcountHeader = data.headcountVisible
      ? [config.registry.headcount === 'direct' ? t('orgStructure.settings.col-employees') : t('orgStructure.settings.employees-total')]
      : []
    const header = [...columns.map((column) => columnTitle(t, column.id, column.label)), ...headcountHeader]
    const body = departmentsForExport(shownNodes, null).map((node) => {
      const cells = columns.map((column) => columnText(t, config, node, column.id))
      if (!data.headcountVisible) return cells
      const value = headcountValue(config.registry.headcount, node.directActual, node.aggregatedActual)
      const text = value.direct == null
        ? String(value.total)
        : t('orgStructure.settings.direct-cell', { total: value.total, direct: value.direct })
      return [...cells, text]
    })
    const blob = new Blob([`\uFEFF${csvDocument(header, body)}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'org-structure.csv'
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <section className="flex h-[calc(100dvh-12rem)] min-h-[28rem] min-w-0 flex-col gap-3">
      <div className="flex shrink-0 flex-wrap items-end justify-between gap-x-6 gap-y-2 border-b border-border">
        <div className="flex shrink-0 gap-6" role="tablist" aria-label={t('orgStructure.title')}>
          <TabButton active={view === 'table'} onClick={() => setView('table')}>{t('orgStructure.table')}</TabButton>
          <TabButton active={view === 'scheme'} onClick={() => setView('scheme')}>{t('orgStructure.scheme')}</TabButton>
        </div>
        <div className="ml-auto flex shrink-0 flex-wrap items-center justify-end gap-2 pb-2">
          {data.permissions.configure && !readOnly ? (
            <Button type="button" variant="outline" onClick={() => setSettings(true)}>
              <Settings className="size-4" />
              {t('orgStructure.configure')}
            </Button>
          ) : null}
          {data.permissions.create && !readOnly ? (
            <Button type="button" variant="outline" onClick={() => setImportOpen(true)}>{t('orgStructure.import')}</Button>
          ) : null}
          {data.permissions.create && !readOnly ? (
            <Button type="button" onClick={() => setDialog({ mode: 'create', parentId: null })}>
              <Plus className="size-4" />
              {t('orgStructure.add')}
            </Button>
          ) : null}
        </div>
      </div>
      <div className="flex min-h-0 min-w-0 flex-1 gap-3">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {config.registry.searchVisible ? (
              <label className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground" />
                <Input value={queryText} placeholder={t('orgStructure.search')} aria-label={t('orgStructure.search')} className="pl-9" onChange={(event) => setQueryText(event.target.value)} />
              </label>
            ) : null}
            {config.registry.exportEnabled ? (
              <Button type="button" size="sm" variant="outline" onClick={exportTable}>
                <Download className="size-4" />
                {t('personnel.export')}
              </Button>
            ) : null}
            <div className="ml-auto flex shrink-0 gap-2">
              <Button type="button" size="sm" variant="outline" onClick={expandAll}>{t('orgStructure.canvas.expand-all')}</Button>
              <Button type="button" size="sm" variant="outline" onClick={collapseAll}>{t('orgStructure.canvas.collapse-all')}</Button>
            </div>
          </div>
          {config.registry.filters.length > 0 ? (
            <div className="flex shrink-0 flex-wrap gap-2">
              {config.registry.filters.map((filter) => (
                <FilterControl
                  key={filter.id}
                  id={filter.id}
                  value={filterValues[filter.id] ?? ''}
                  nodes={nodes}
                  types={config.nodeTypes}
                  onChange={(value) => setFilterValues((current) => ({ ...current, [filter.id]: value }))}
                />
              ))}
            </div>
          ) : null}
          <div className={view === 'scheme' ? 'flex min-h-0 min-w-0 flex-1 flex-col' : 'min-h-0 min-w-0 flex-1 overflow-auto'}>
          {view === 'table' ? (
            <TreeTable
              config={config}
              nodes={shownNodes}
              seats={shownSeats}
              columns={columns}
              expanded={filtering ? {} : expanded}
              selected={selected}
              readOnly={readOnly}
              headcountVisible={data.headcountVisible}
              headcountMode={config.registry.headcount}
              permissions={data.permissions}
              onToggle={(id) => setExpanded((current) => ({ ...current, [id]: current[id] === false }))}
              onSelect={(id) => setSelected(id)}
              onDialog={setDialog}
            />
          ) : (
            <OrgSchemeCanvas
              key={organizationId}
              organizationId={organizationId}
              config={config}
              nodes={shownNodes}
              workplaces={shownSeats}
              employees={data.employees}
              layout={data.schemeLayout}
              headcountVisible={data.headcountVisible}
              canConfigure={data.permissions.configure}
              canUpdate={data.permissions.update}
              canCreate={data.permissions.create}
              readOnly={readOnly}
              forceExpand={filtering}
              foldRequest={foldRequest}
              onOpenDepartment={(id) => setSelected(id)}
              onDialog={setDialog}
              onOpenEmployee={(id) => { if (data.permissions.personnel) setEmployeeId(id) }}
            />
          )}
          </div>
        </div>
        {selectedNode ? (
          <div className="flex w-[22rem] max-w-[42%] shrink-0 self-stretch">
            <OrgDepartmentPanel
              key={selectedNode.id}
              name={selectedNode.name}
              people={departmentPeople}
              headcountVisible={data.headcountVisible}
              canAdd={data.permissions.personnel && !readOnly}
              onClose={() => setSelected(null)}
              onOpenEmployee={(id) => { if (data.permissions.personnel) setEmployeeId(id) }}
              onAddEmployee={() => setCreatingEmployee(true)}
            />
          </div>
        ) : null}
      </div>
      {employeeId && data.permissions.personnel ? (
        <EditEmployeeDialog
          open
          organizationId={organizationId}
          organizationName={organizationName}
          employeeId={employeeId}
          onOpenChange={(open) => { if (!open) setEmployeeId(null) }}
          onSaved={() => setEmployeeId(null)}
        />
      ) : null}
      {creatingEmployee && data.permissions.personnel && !readOnly ? (
        <AddEmployeeDialog
          open
          targets={[{ id: organizationId, name: organizationName }]}
          preferredOrganizationId={organizationId}
          onOpenChange={(open) => { if (!open) setCreatingEmployee(false) }}
          onCreated={() => setCreatingEmployee(false)}
        />
      ) : null}
      {importOpen && !readOnly ? <OrgStructureImport organizationId={organizationId} onClose={() => setImportOpen(false)} /> : null}
      {dialog && !readOnly ? (
        <NodeDialog
          key={`${dialog.mode}:${'nodeId' in dialog ? dialog.nodeId : ''}:${'parentId' in dialog ? dialog.parentId ?? '' : ''}:${'workplaceId' in dialog ? dialog.workplaceId : ''}:${'departmentId' in dialog ? dialog.departmentId : ''}`}
          organizationId={organizationId}
          data={data}
          config={config}
          dialog={dialog}
          onClose={() => setDialog(null)}
        />
      ) : null}
      <Dialog open={settings} onOpenChange={setSettings}>
        <DialogContent className="flex h-[min(920px,calc(100%-2rem))] max-h-[calc(100%-2rem)] w-[min(1200px,calc(100%-1.5rem))] max-w-none min-w-0 flex-col gap-0 overflow-hidden p-0">
          <DialogHeader className="shrink-0 px-6 py-4 pr-12">
            <DialogTitle>{t('orgStructure.settings.title')}</DialogTitle>
            <DialogDescription/>
          </DialogHeader>
          {settings ? <OrgStructureSettings organizationId={organizationId} data={data} onClose={() => setSettings(false)} /> : null}
        </DialogContent>
      </Dialog>
    </section>
  )
}

function TreeTable({
  config, nodes, seats, columns, expanded, selected, readOnly, headcountVisible, headcountMode, permissions, onToggle, onSelect, onDialog,
}: {
  config: OrgStructureConfig
  nodes: NodeRow[]
  seats: Seat[]
  columns: OrgColumn[]
  expanded: Record<string, boolean>
  selected: string | null
  readOnly: boolean
  headcountVisible: boolean
  headcountMode: OrgHeadcountMode
  permissions: OrgStructureSnapshot['permissions']
  onToggle: (id: string) => void
  onSelect: (id: string) => void
  onDialog: (dialog: DialogState) => void
}) {
  const { t } = useTranslation()
  const roots = nodes.filter((node) => !node.parentId || !nodes.some((item) => item.id === node.parentId))
  const rows = flatten(nodes, seats, roots.map((node) => node.id), expanded, null, 0)
  if (rows.length === 0) return <PageState kind="empty" description={t('orgStructure.empty')} />
  return (
    <div className="min-w-0 overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full min-w-max text-sm">
        <thead>
          <tr className="border-b border-border text-left text-muted-foreground">
            {columns.map((column) => <th key={column.id} className="px-3 py-2 font-medium">{columnTitle(t, column.id, column.label)}</th>)}
            {headcountVisible ? (
              <th className="whitespace-nowrap px-3 py-2 font-medium">
                {headcountMode === 'direct' ? t('orgStructure.settings.col-employees') : t('orgStructure.settings.employees-total')}
              </th>
            ) : null}
            <th className="whitespace-nowrap px-3 py-2 font-medium">{t('orgStructure.actions')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => row.kind === 'node' ? (
            <tr key={row.node.id} className={selected === row.node.id ? 'bg-muted/60' : undefined}>
              {columns.map((column) => (
                <td key={column.id} className="px-3 py-2">
                  {column.id === 'name' ? (
                    <button type="button" className="flex max-w-72 items-start gap-1 text-left" style={{ paddingLeft: row.depth * 16 }} onClick={() => onSelect(row.node.id)}>
                      <span className="inline-flex size-5 items-center justify-center" onClick={(event) => { event.stopPropagation(); onToggle(row.node.id) }}>
                        {row.hasChildren ? (expanded[row.node.id] === false ? <ChevronRight className="size-4" /> : <ChevronDown className="size-4" />) : null}
                      </span>
                      <NodeIcon icon={config.nodeTypes.find((type) => type.id === row.node.kindId)?.iconKey ?? 'building'} />
                      <span className={`break-words ${row.node.archived ? 'text-muted-foreground line-through' : ''}`}>{row.node.name}</span>
                    </button>
                  ) : columnText(t, config, row.node, column.id)}
                </td>
              ))}
              {headcountVisible ? (
                <td className="whitespace-nowrap px-3 py-2">
                  <HeadcountText mode={headcountMode} direct={row.node.directActual} total={row.node.aggregatedActual} hidden={false} />
                </td>
              ) : null}
              <td className="px-3 py-2">
                {readOnly ? null : (
                  <RowMenu
                    label={row.node.name}
                    canUpdate={permissions.update}
                    canAdd={permissions.create || permissions.update}
                    canWorkplace={permissions.workplaces && workplaceAllowed(config, row.node.kindId)}
                    canArchive={permissions.archive}
                    canDelete={permissions.delete}
                    archived={row.node.archived}
                    onOpen={() => onSelect(row.node.id)}
                    onEdit={() => onDialog({ mode: 'edit', nodeId: row.node.id })}
                    onAdd={() => onDialog({ mode: 'create', parentId: row.node.id })}
                    onWorkplace={() => onDialog({ mode: 'workplace', departmentId: row.node.id })}
                    onMove={() => onDialog({ mode: 'move', nodeId: row.node.id })}
                    onArchive={() => {
                      if (row.node.childDepartments > 0 || row.node.workplaceCount > 0) {
                        toast.error(t('orgStructure.errors.active_children'))
                        return
                      }
                      onDialog({ mode: 'edit', nodeId: row.node.id })
                    }}
                    onDelete={() => {
                      if (row.node.childDepartments > 0 || row.node.workplaceCount > 0) {
                        toast.error(t('orgStructure.errors.active_children'))
                        return
                      }
                      if (row.node.employeeCount > 0) {
                        toast.error(t('orgStructure.errors.in_use'))
                        return
                      }
                      onDialog({ mode: 'edit', nodeId: row.node.id })
                    }}
                  />
                )}
              </td>
            </tr>
          ) : (
            <tr key={row.seat.id}>
              <td className="px-3 py-2" style={{ paddingLeft: row.depth * 16 + 28 }} colSpan={Math.max(columns.length - 1, 1)}>
                <span className="inline-flex items-center gap-2"><Briefcase className="size-4 text-muted-foreground" />{row.seat.name}</span>
              </td>
              <td />
              {headcountVisible ? <td /> : null}
              <td className="px-3 py-2">
                {readOnly || !permissions.update ? null : (
                  <Button type="button" size="sm" variant="ghost" onClick={() => onDialog({ mode: 'edit-workplace', workplaceId: row.seat.id })}>{t('orgStructure.edit')}</Button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function RowMenu({
  label, canUpdate, canAdd, canWorkplace, canArchive, canDelete, archived, onOpen, onEdit, onAdd, onWorkplace, onMove, onArchive, onDelete,
}: {
  label: string
  canUpdate: boolean
  canAdd: boolean
  canWorkplace: boolean
  canArchive: boolean
  canDelete: boolean
  archived: boolean
  onOpen: () => void
  onEdit: () => void
  onAdd: () => void
  onWorkplace: () => void
  onMove: () => void
  onArchive: () => void
  onDelete: () => void
}) {
  const { t } = useTranslation()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" size="icon" variant="ghost" aria-label={t('orgStructure.actions')}>
          <MoreHorizontal className="size-4" />
          <span className="sr-only">{label}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={onOpen}>{t('orgStructure.open')}</DropdownMenuItem>
        {canUpdate ? <DropdownMenuItem onSelect={onEdit}>{t('orgStructure.edit')}</DropdownMenuItem> : null}
        {canAdd && !archived ? <DropdownMenuItem onSelect={onAdd}>{t('orgStructure.add-child')}</DropdownMenuItem> : null}
        {canWorkplace && !archived ? <DropdownMenuItem onSelect={onWorkplace}>{t('orgStructure.workplace')}</DropdownMenuItem> : null}
        {canUpdate ? <DropdownMenuItem onSelect={onMove}>{t('orgStructure.move')}</DropdownMenuItem> : null}
        {canArchive ? <DropdownMenuItem onSelect={onArchive}>{archived ? t('orgStructure.restore') : t('orgStructure.archive')}</DropdownMenuItem> : null}
        {canDelete && !archived ? <DropdownMenuItem onSelect={onDelete}>{t('orgStructure.delete')}</DropdownMenuItem> : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function assignedDepartments(person: OrgStructureSnapshot['employees'][number]): string[] {
  return person.departmentIds ?? (person.departmentId ? [person.departmentId] : [])
}

function assignedWorkplaces(person: OrgStructureSnapshot['employees'][number]): string[] {
  return person.workplaceIds ?? (person.workplaceId ? [person.workplaceId] : [])
}

function NodeDialog({
  organizationId, data, config, dialog, onClose,
}: {
  organizationId: number
  data: OrgStructureSnapshot
  config: OrgStructureConfig
  dialog: DialogState
  onClose: () => void
}) {
  const { t } = useTranslation()
  const node = 'nodeId' in dialog ? data.nodes.find((item) => item.id === dialog.nodeId) ?? null : null
  const seat = dialog.mode === 'edit-workplace' ? data.workplaces.find((item) => item.id === dialog.workplaceId) ?? null : null
  const parent = dialog.mode === 'create' ? data.nodes.find((item) => item.id === dialog.parentId) ?? null : null
  const [name, setName] = useState(node?.name ?? seat?.name ?? '')
  const code = node?.code ?? ''
  const [staff, setStaff] = useState(node?.staffCount == null ? '' : String(node.staffCount))
  const allowed = dialog.mode === 'create' ? allowedTypes(config, parent?.kindId ?? null) : config.nodeTypes
  const [kindId, setKindId] = useState(dialog.mode === 'create' ? (allowed[0]?.id ?? '') : (node?.kindId ?? ''))
  const [parentId, setParentId] = useState(
    dialog.mode === 'move'
      ? node?.parentId ?? ''
      : dialog.mode === 'edit-workplace'
        ? seat?.departmentId ?? ''
        : dialog.mode === 'create'
          ? dialog.parentId ?? ''
          : node?.parentId ?? '',
  )
  const [workplaceKind, setWorkplaceKind] = useState(dialog.mode === 'workplace')
  const [attributes, setAttributes] = useState<Record<string, string>>(node?.attributes ?? {})
  const [error, setError] = useState('')
  const [createNode, createState] = useCreateOrgNodeMutation()
  const [updateNode, updateState] = useUpdateOrgNodeMutation()
  const [archiveNode, archiveState] = useArchiveOrgNodeMutation()
  const [removeNode, removeState] = useDeleteDirectoryRecordMutation()
  const [createSeat, createSeatState] = useCreateOrgWorkplaceMutation()
  const [updateSeat, updateSeatState] = useUpdateOrgWorkplaceMutation()
  const [archiveSeat, archiveSeatState] = useArchiveOrgWorkplaceMutation()
  const busy = createState.isLoading || updateState.isLoading || archiveState.isLoading || removeState.isLoading || createSeatState.isLoading || updateSeatState.isLoading || archiveSeatState.isLoading
  const fields = config.fields.filter((field) => field.typeId === kindId && !field.archived)
  const parents = moveParents(config, data.nodes, node)

  const fail = (caught: unknown) => {
    const parsed = personnelError(caught)
    const reasons = parsed.reasons.length > 0 ? ` (${parsed.reasons.join(', ')})` : ''
    setError(`${t(`orgStructure.errors.${parsed.code}`, { defaultValue: t('orgStructure.errors.generic') })}${reasons}`)
    const preferred = parsed.code === 'workplace_department' ? 'org-parent' : 'org-name'
    const field = document.querySelector<HTMLElement>(`[data-field="${preferred}"]`)
      ?? document.querySelector<HTMLElement>('[data-field="org-name"]')
    field?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    field?.querySelector<HTMLElement>('input, select, textarea')?.focus()
  }

  const save = async () => {
    if (busy) return
    setError('')
    const staffCount = staff.trim() === '' ? null : Number(staff)
    if (staffCount != null && (!Number.isInteger(staffCount) || staffCount < 0)) {
      setError(t('orgStructure.errors.invalid_value'))
      return
    }
    const attributePayload = Object.fromEntries(fields.map((field) => [field.id, attributes[field.id] ?? '']))
    try {
      if (dialog.mode === 'workplace' || workplaceKind) {
        const departmentId = dialog.mode === 'workplace' ? dialog.departmentId : parentId || null
        await createSeat({ organizationId, name: name.trim(), departmentId }).unwrap()
      } else if (dialog.mode === 'edit-workplace' && seat) {
        await updateSeat({ workplaceId: seat.id, organizationId, expectedRevision: seat.revision, name: name.trim(), departmentId: parentId || null }).unwrap()
      } else if (dialog.mode === 'create') {
        await createNode({ organizationId, name: name.trim(), code: code.trim(), parentId: parentId || null, kindId, staffCount, attributes: attributePayload }).unwrap()
      } else if (node) {
        await updateNode({
          nodeId: node.id,
          organizationId,
          expectedRevision: node.revision,
          name: name.trim(),
          code: code.trim(),
          parentId: dialog.mode === 'move' ? (parentId || null) : node.parentId,
          kindId: kindId || null,
          staffCount,
          attributes: attributePayload,
        }).unwrap()
      }
      toast.success(t('orgStructure.saved'))
      onClose()
    } catch (caught) {
      fail(caught)
    }
  }

  const archive = async (archived: boolean) => {
    if (!node || busy) return
    try {
      await archiveNode({ nodeId: node.id, organizationId, expectedRevision: node.revision, archived }).unwrap()
      toast.success(t('orgStructure.saved'))
      onClose()
    } catch (caught) {
      fail(caught)
    }
  }

  const remove = async () => {
    if (!node || busy) return
    try {
      await removeNode({ organizationId, directoryId: data.departmentDirectoryId, recordId: node.id, expectedRevision: node.revision }).unwrap()
      toast.success(t('orgStructure.saved'))
      onClose()
    } catch (caught) {
      fail(caught)
    }
  }

  const title = dialog.mode === 'create' ? t('orgStructure.add') : dialog.mode === 'move' ? t('orgStructure.move') : dialog.mode === 'workplace' ? t('orgStructure.workplace') : t('orgStructure.edit')
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="max-h-[calc(100%-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {dialog.mode === 'create' ? <DialogDescription>{t('orgStructure.add-lead')}</DialogDescription> : null}
        </DialogHeader>
        <form className="grid gap-3" onSubmit={(event) => { event.preventDefault(); void save() }}>
          {dialog.mode !== 'move' ? (
            <div data-field="org-name" className="grid gap-1">
              <FieldLabel htmlFor="org-name" label={dialog.mode === 'workplace' || dialog.mode === 'edit-workplace' ? t('orgStructure.workplace-name') : t('orgStructure.name')} required />
              <Input
                id="org-name"
                value={name}
                placeholder={dialog.mode === 'workplace' || dialog.mode === 'edit-workplace' || workplaceKind ? undefined : t('orgStructure.name-placeholder')}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
          ) : null}
          {dialog.mode === 'create' || dialog.mode === 'edit' ? (
            <>
              <label className="grid gap-1 text-sm font-medium">
                <span>
                  {t('orgStructure.type')}
                  {dialog.mode === 'create' ? <span className="ml-1 text-destructive" aria-hidden="true">*</span> : null}
                  {dialog.mode === 'create' ? <span className="sr-only">{t('orgStructure.required-hint')}</span> : null}
                </span>
                <select className={selectClass} value={workplaceKind ? 'workplace' : kindId} onChange={(event) => {
                  if (event.target.value === 'workplace') setWorkplaceKind(true)
                  else { setWorkplaceKind(false); setKindId(event.target.value) }
                }}>
                  {dialog.mode === 'edit' && !node?.kindId ? <option value="">{t('orgStructure.type-unset')}</option> : null}
                  {(dialog.mode === 'create' ? allowed : config.nodeTypes).map((type) => <option key={type.id} value={type.id}>{type.label}</option>)}
                  {dialog.mode === 'create' && parent && (!parent.kindId || config.nodeTypes.find((type) => type.id === parent.kindId)?.allowWorkplaces) ? <option value="workplace">{t('orgStructure.kind-workplace')}</option> : null}
                </select>
              </label>
              {!workplaceKind ? (
                <label className="grid gap-1 text-sm font-medium">
                  {t('orgStructure.staff')}
                  <Input inputMode="numeric" value={staff} onChange={(event) => setStaff(event.target.value)} />
                </label>
              ) : null}
              {fields.map((field) => (
                <label key={field.id} className="grid gap-1 text-sm font-medium" data-field={field.id}>
                  <span>
                    {field.label}
                    {field.required ? <span className="ml-1 text-destructive" aria-hidden="true">*</span> : null}
                    {field.required ? <span className="sr-only">{t('orgStructure.required-hint')}</span> : null}
                  </span>
                  {field.kind === 'directory' ? (
                    <select className={selectClass} value={attributes[field.id] ?? ''} onChange={(event) => setAttributes({ ...attributes, [field.id]: event.target.value })}>
                      <option value="" />
                      {(data.directories.find((item) => item.key === field.directoryKey)?.records ?? []).filter((record) => !record.archived).map((record) => (
                        <option key={record.id} value={record.id}>{record.label}</option>
                      ))}
                    </select>
                  ) : (
                    <Input value={attributes[field.id] ?? ''} onChange={(event) => setAttributes({ ...attributes, [field.id]: event.target.value })} />
                  )}
                </label>
              ))}
            </>
          ) : null}
          {dialog.mode === 'move' || dialog.mode === 'edit-workplace' ? (
            <label className="grid gap-1 text-sm font-medium" data-field="org-parent">
              {t('orgStructure.parent')}
              <select className={selectClass} value={parentId ?? ''} onChange={(event) => setParentId(event.target.value)}>
                {node && config.nodeTypes.find((type) => type.id === node.kindId)?.allowRoot ? <option value="">{t('orgStructure.root')}</option> : null}
                {(dialog.mode === 'edit-workplace' ? data.nodes.filter((item) => !item.archived && workplaceAllowed(config, item.kindId)) : parents).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
          ) : null}
          {node && (node.childDepartments > 0 || node.workplaceCount > 0) ? <p className="text-sm text-muted-foreground">{t('orgStructure.block-children')}</p> : null}
          {node && node.employeeCount > 0 ? <p className="text-sm text-muted-foreground">{t('orgStructure.block-employees')}</p> : null}
          {seat && (parentId || '') !== (seat.departmentId ?? '') ? <WorkplaceMismatch data={data} workplaceId={seat.id} departmentId={parentId} /> : null}
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>{t('orgStructure.cancel')}</Button>
            {node && data.permissions.archive && node.childDepartments === 0 && node.workplaceCount === 0 ? (
              <Button type="button" variant="outline" disabled={busy} onClick={() => void archive(!node.archived)}>
                {node.archived ? t('orgStructure.restore') : t('orgStructure.archive')}
              </Button>
            ) : null}
            {node && data.permissions.delete && node.childDepartments === 0 && node.workplaceCount === 0 && node.employeeCount === 0 ? (
              <Button type="button" variant="destructive" disabled={busy} onClick={() => void remove()}>{t('orgStructure.delete')}</Button>
            ) : null}
            {seat && data.permissions.archive && (seat.archived || !data.employees.some((person) => assignedWorkplaces(person).includes(seat.id))) ? (
              <Button type="button" variant="outline" disabled={busy} onClick={() => void archiveSeat({ workplaceId: seat.id, organizationId, expectedRevision: seat.revision, archived: !seat.archived }).unwrap().then(() => { toast.success(t('orgStructure.saved')); onClose() }).catch(fail)}>
                {seat.archived ? t('orgStructure.restore') : t('orgStructure.archive')}
              </Button>
            ) : null}
            {seat && !seat.archived && data.employees.some((person) => assignedWorkplaces(person).includes(seat.id)) ? <p className="text-sm text-muted-foreground">{t('orgStructure.block-workplace-use')}</p> : null}
            <Button type="submit" disabled={busy}>{t('orgStructure.save')}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function FieldLabel({ htmlFor, label, required }: { htmlFor: string; label: string; required?: boolean }) {
  const { t } = useTranslation()
  return (
    <label htmlFor={htmlFor} className="text-sm font-medium">
      {label}
      {required ? <span className="ml-1 text-destructive" aria-hidden="true">*</span> : null}
      {required ? <span className="sr-only">{t('orgStructure.required-hint')}</span> : null}
    </label>
  )
}

function FilterControl({
  id, value, nodes, types, onChange,
}: {
  id: OrgFilterId
  value: string
  nodes: NodeRow[]
  types: OrgStructureConfig['nodeTypes']
  onChange: (value: string) => void
}) {
  const { t } = useTranslation()
  const label = t(`orgStructure.settings.filter-${id}`)
  if (id === 'name' || id === 'code') {
    return <Input value={value} placeholder={label} aria-label={label} className="h-9 w-56" onChange={(event) => onChange(event.target.value)} />
  }
  const options = id === 'type'
    ? types.map((type) => ({ id: type.id, label: type.label }))
    : nodes.map((node) => ({ id: node.id, label: node.name }))
  return (
    <select className={`${selectClass} w-56`} aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">{label}</option>
      {options.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
    </select>
  )
}

function NodeIcon({ icon }: { icon: OrgIconKey }) {
  const Icon = ICONS[icon] ?? Network
  return <Icon className="size-4 text-muted-foreground" />
}

function WorkplaceMismatch({ data, workplaceId, departmentId }: { data: OrgStructureSnapshot; workplaceId: string; departmentId: string }) {
  const { t } = useTranslation()
  const names = data.employees
    .filter((person) => assignedWorkplaces(person).includes(workplaceId) && assignedDepartments(person).some((id) => id !== departmentId))
    .map((person) => person.name)
  if (names.length === 0) return null
  return <p className="text-sm text-muted-foreground">{t('orgStructure.workplace-mismatch', { names: names.join(', ') })}</p>
}

function allowedTypes(config: OrgStructureConfig, parentKindId: string | null) {
  if (!parentKindId) return config.nodeTypes.filter((type) => type.allowRoot)
  // A child department can contain every department type, including its own.
  return config.nodeTypes
}

function descendants(nodes: NodeRow[], id: string): Set<string> {
  const set = new Set<string>()
  for (const node of nodes) {
    if (node.parentId !== id) continue
    set.add(node.id)
    for (const nested of descendants(nodes, node.id)) set.add(nested)
  }
  return set
}

function workplaceAllowed(config: OrgStructureConfig, kindId: string | null) {
  if (!kindId) return true
  return config.nodeTypes.find((type) => type.id === kindId)?.allowWorkplaces === true
}

function moveParents(config: OrgStructureConfig, nodes: NodeRow[], node: NodeRow | null): NodeRow[] {
  if (!node) return []
  const blocked = descendants(nodes, node.id)
  blocked.add(node.id)
  const type = node.kindId ? config.nodeTypes.find((item) => item.id === node.kindId) : null
  return nodes.filter((item) => {
    if (item.archived || blocked.has(item.id)) return false
    if (!type) return true
    return Boolean(item.kindId && type.parentTypeIds.includes(item.kindId))
  })
}

type FlatRow = { kind: 'node'; node: NodeRow; depth: number; hasChildren: boolean } | { kind: 'seat'; seat: Seat; depth: number }

function flatten(nodes: NodeRow[], seats: Seat[], ids: string[], expanded: Record<string, boolean>, visible: Set<string> | null, depth: number): FlatRow[] {
  const rows: FlatRow[] = []
  for (const id of ids) {
    const node = nodes.find((item) => item.id === id)
    if (!node || (visible && !visible.has(node.id))) continue
    const childIds = nodes.filter((item) => item.parentId === node.id).map((item) => item.id)
    const ownSeats = seats.filter((seat) => seat.departmentId === node.id)
    rows.push({ kind: 'node', node, depth, hasChildren: childIds.length > 0 || ownSeats.length > 0 })
    if (expanded[node.id] === false) continue
    rows.push(...flatten(nodes, seats, childIds, expanded, visible, depth + 1))
    for (const seat of ownSeats) rows.push({ kind: 'seat', seat, depth: depth + 1 })
  }
  return rows
}
