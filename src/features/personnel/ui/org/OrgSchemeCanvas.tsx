import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Background,
  BackgroundVariant,
  Position,
  ReactFlow,
  getNodesBounds,
  useReactFlow,
  useViewport,
  useViewportStore,
  type Edge,
  type OnNodesChange,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { useTheme } from 'next-themes'
import { useTranslation } from 'react-i18next'
import { Maximize2, Minimize2, Minus, Plus, Scan, Search, X } from 'lucide-react'
import { toast } from 'sonner'
import { schemeNodeKey, type OrgSchemeLayout, type OrgSchemePosition } from '../../../../entities/personnel/model/org-scheme'
import { personnelError, useSaveOrgSchemeLayoutMutation, type OrgStructureSnapshot } from '../../../../entities/personnel'
import type { OrgStructureConfig } from '../../../../entities/personnel/model/org-structure'
import { useUnsavedSource } from '../../../../shared/session/unsaved-work'
import { Button } from '../../../../shared/ui/button'
import { Input } from '../../../../shared/ui/input'
import { cn } from '../../../../shared/lib/utils'
import {
  SCHEME_NODE_HEIGHT,
  SCHEME_NODE_WIDTH,
  buildSchemeItems,
  defaultCollapsed,
  expandAncestors,
  peopleAtWorkplace,
  peopleInDepartment,
  positionsEqual,
  resolveSchemePositions,
  schemeEdges,
  schemeEmployees,
  schemeAddParentId,
  searchScheme,
  visibleSchemeItems,
  type SchemeItem,
  type SchemeSearchHit,
} from '../../model/org-scheme'
import { OrgSchemeNode, type SchemeFlowNode, type SchemeNodeData } from './OrgSchemeNode'

const nodeTypes = { scheme: OrgSchemeNode }
const FIT = { padding: 0.18, maxZoom: 1, minZoom: 0.72, duration: 0 }

type StructureAction =
  | { mode: 'create'; parentId: string | null }
  | { mode: 'edit'; nodeId: string }
  | { mode: 'move'; nodeId: string }
  | { mode: 'edit-workplace'; workplaceId: string }

export function OrgSchemeCanvas({
  organizationId,
  config,
  nodes,
  workplaces,
  employees,
  layout,
  headcountVisible,
  canConfigure,
  canUpdate,
  canCreate,
  readOnly,
  onOpenDepartment,
  onDialog,
  onOpenEmployee,
}: {
  organizationId: number
  config: OrgStructureConfig
  nodes: OrgStructureSnapshot['nodes']
  workplaces: OrgStructureSnapshot['workplaces']
  employees: OrgStructureSnapshot['employees']
  layout: OrgSchemeLayout
  headcountVisible: boolean
  canConfigure: boolean
  canUpdate: boolean
  canCreate: boolean
  readOnly: boolean
  onOpenDepartment: (id: string) => void
  onDialog: (action: StructureAction) => void
  onOpenEmployee: (id: string) => void
}) {
  const { t } = useTranslation()
  const { resolvedTheme } = useTheme()
  const hostRef = useRef<HTMLDivElement>(null)
  const [nativeFull, setNativeFull] = useState(false)
  const [fallbackFull, setFallbackFull] = useState(false)
  const [query, setQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<Map<string, { x: number; y: number }> | null>(null)
  const [baseline, setBaseline] = useState<Map<string, { x: number; y: number }> | null>(null)
  const [collapsed, setCollapsed] = useState<Set<string> | null>(null)
  const [highlight, setHighlight] = useState<string | null>(null)
  const [focus, setFocus] = useState<{ key: string; serial: number } | null>(null)
  const [saveLayout, saveState] = useSaveOrgSchemeLayoutMutation()
  const people = useMemo(() => (headcountVisible ? schemeEmployees(employees) : []), [employees, headcountVisible])
  const items = useMemo(
    () => buildSchemeItems(config, nodes, workplaces, t('orgStructure.canvas.workplace')),
    [config, nodes, t, workplaces],
  )
  const folded = useMemo(() => collapsed ?? defaultCollapsed(items), [collapsed, items])
  const knownKeys = useRef<Set<string> | null>(null)
  useEffect(() => {
    const keys = new Set(items.map((item) => item.key))
    const previous = knownKeys.current
    knownKeys.current = keys
    if (!previous) return
    const added = items.filter((item) => !previous.has(item.key))
    if (added.length === 0) return
    setCollapsed((current) => {
      const next = new Set(current ?? defaultCollapsed(items))
      for (const item of added) {
        let parent = item.parentKey
        const seen = new Set<string>()
        while (parent && !seen.has(parent)) {
          seen.add(parent)
          next.delete(parent)
          parent = items.find((candidate) => candidate.key === parent)?.parentKey ?? null
        }
      }
      return next
    })
    const created = added.find((item) => item.kind === 'department') ?? added[0]
    if (created) setFocus((current) => ({ key: created.key, serial: (current?.serial ?? 0) + 1 }))
  }, [items])
  const visible = useMemo(() => visibleSchemeItems(items, folded), [folded, items])
  const resolved = useMemo(() => resolveSchemePositions(visible, layout.positions), [layout.positions, visible])
  const placed = useMemo(() => {
    if (!draft) return resolved
    const next = new Map(resolved)
    for (const item of visible) {
      const point = draft.get(item.key)
      if (point) next.set(item.key, point)
    }
    return next
  }, [draft, resolved, visible])
  const dirty = editing && baseline != null && draft != null && !positionsEqual(draft, baseline)
  useUnsavedSource(`org-scheme:${organizationId}`, dirty)
  useEffect(() => {
    if (!dirty) return undefined
    const onLeave = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', onLeave)
    return () => window.removeEventListener('beforeunload', onLeave)
  }, [dirty])
  useEffect(() => {
    const onChange = () => setNativeFull(document.fullscreenElement === hostRef.current)
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  const peopleByDepartment = useMemo(() => {
    const map = new Map<string, ReturnType<typeof peopleInDepartment>>()
    if (!headcountVisible) return map
    for (const item of items) {
      if (item.kind === 'department') map.set(item.id, peopleInDepartment(item.id, items, people))
    }
    return map
  }, [headcountVisible, items, people])

  const toggle = useCallback((key: string) => {
    setCollapsed((current) => {
      const next = new Set(current ?? defaultCollapsed(items))
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }, [items])

  const modelNodes = useMemo(() => visible.map((item) => nodeOf(item, {
    placed,
    highlight,
    editing,
    folded,
    headcountVisible,
    canUpdate,
    canCreate,
    parentName: item.kind === 'workplace' ? items.find((candidate) => candidate.key === item.parentKey)?.name ?? '' : '',
    readOnly,
    showStaff: config.metrics.staff,
    showOccupancy: config.metrics.occupancy,
    people: item.kind === 'department' ? peopleByDepartment.get(item.id) ?? [] : peopleAtWorkplace(item.id, people),
    onToggle: toggle,
    onOpen: onOpenDepartment,
    onOpenEmployee,
    onEdit: () => onDialog(item.kind === 'workplace' ? { mode: 'edit-workplace', workplaceId: item.id } : { mode: 'edit', nodeId: item.id }),
    onAdd: () => onDialog({ mode: 'create', parentId: schemeAddParentId(item) }),
    onMove: () => onDialog({ mode: 'move', nodeId: item.id }),
  })), [canCreate, canUpdate, config.metrics.occupancy, config.metrics.staff, editing, folded, headcountVisible, highlight, items, onDialog, onOpenDepartment, onOpenEmployee, people, peopleByDepartment, placed, readOnly, toggle, visible])
  const [flowNodes, setFlowNodes] = useState(modelNodes)
  const [modelSnapshot, setModelSnapshot] = useState(modelNodes)
  const draggingRef = useRef(false)
  if (modelSnapshot !== modelNodes) {
    setModelSnapshot(modelNodes)
    setFlowNodes(mergeSchemeNodes(modelNodes, flowNodes, draggingRef.current))
  }

  const flowEdges = useMemo<Edge[]>(() => schemeEdges(visible).map((edge) => ({
    id: edge.id,
    source: edge.source,
    target: edge.target,
    type: 'smoothstep',
    pathOptions: { borderRadius: 12 },
    style: { stroke: 'var(--muted-foreground)', strokeOpacity: 0.45, strokeWidth: 1.5 },
  })), [visible])

  const commitDragged = useCallback((moved: readonly { id: string; x: number; y: number }[]) => {
    draggingRef.current = false
    setDraft((current) => {
      if (!current || moved.length === 0) return current
      const next = new Map(current)
      let changed = false
      for (const point of moved) {
        const previous = next.get(point.id)
        if (previous && previous.x === point.x && previous.y === point.y) continue
        next.set(point.id, { x: point.x, y: point.y })
        changed = true
      }
      return changed ? next : current
    })
  }, [])
  const onNodeDragStop = useCallback((_event: unknown, node: { id: string; position: { x: number; y: number } }) => {
    commitDragged([{ id: node.id, x: node.position.x, y: node.position.y }])
  }, [commitDragged])
  const onNodesChange: OnNodesChange<SchemeFlowNode> = useCallback((changes) => {
    // While the pointer is down, only the dragged card changes. Its measured size stays on the
    // node, so the canvas does not rebuild every card and hide it until the next measurement.
    setFlowNodes((current) => changes.applyTo(current))
    const positions = changes.getByType('position')
    if (positions.length === 0) return
    const moving = positions.some((change) => change.dragging === true)
    draggingRef.current = moving
    if (moving) return
    commitDragged(positions.flatMap((change) => change.position ? [{ id: change.id, x: change.position.x, y: change.position.y }] : []))
  }, [commitDragged])

  const beginEdit = useCallback(() => {
    const next = new Map<string, { x: number; y: number }>()
    for (const point of layout.positions) next.set(schemeNodeKey(point.kind, point.id), { x: point.x, y: point.y })
    for (const [key, point] of resolved) next.set(key, point)
    setBaseline(new Map(next))
    setDraft(next)
    setEditing(true)
  }, [layout.positions, resolved])
  const cancelEdit = useCallback(() => {
    draggingRef.current = false
    setDraft(null)
    setBaseline(null)
    setEditing(false)
  }, [])
  const save = useCallback(async () => {
    if (!draft || saveState.isLoading) return
    const positions: OrgSchemePosition[] = []
    for (const [key, point] of draft) {
      const index = key.indexOf(':')
      const kind = key.slice(0, index)
      if (kind !== 'department' && kind !== 'workplace') continue
      positions.push({ kind, id: key.slice(index + 1), x: Math.round(point.x), y: Math.round(point.y) })
    }
    try {
      await saveLayout({ organizationId, expectedRevision: layout.revision, positions }).unwrap()
      toast.success(t('orgStructure.canvas.saved'))
      setDraft(null)
      setBaseline(null)
      setEditing(false)
    } catch (caught) {
      const code = personnelError(caught).code
      toast.error(t(code === 'stale_write' ? 'orgStructure.canvas.stale' : 'orgStructure.canvas.save-error'))
    }
  }, [draft, layout.revision, organizationId, saveLayout, saveState.isLoading, t])
  const choose = (hit: SchemeSearchHit) => {
    setCollapsed(expandAncestors(items, hit.key, folded))
    setHighlight(hit.key)
    setFocus((current) => ({ key: hit.key, serial: (current?.serial ?? 0) + 1 }))
    setQuery('')
    setSearchOpen(false)
  }
  const results = searchOpen ? searchScheme(items, people, query) : []
  const fullscreen = nativeFull || fallbackFull
  const toggleFullscreen = useCallback(async () => {
    const host = hostRef.current
    if (!host) return
    if (document.fullscreenElement === host) {
      await document.exitFullscreen()
      return
    }
    if (fallbackFull) {
      setFallbackFull(false)
      return
    }
    try {
      await host.requestFullscreen()
    } catch {
      setFallbackFull(true)
    }
  }, [fallbackFull])
  const editActions = useRef({ beginEdit, cancelEdit, save, toggleFullscreen })
  editActions.current = { beginEdit, cancelEdit, save, toggleFullscreen }
  const barEdit = useCallback(() => { editActions.current.beginEdit() }, [])
  const barCancel = useCallback(() => { editActions.current.cancelEdit() }, [])
  const barSave = useCallback(() => { void editActions.current.save() }, [])
  const barFullscreen = useCallback(() => { void editActions.current.toggleFullscreen() }, [])

  return (
    <div ref={hostRef} className={cn('flex min-h-0 flex-1 flex-col gap-2 bg-background', fullscreen && fallbackFull && 'fixed inset-0 z-50 p-3', nativeFull && 'h-screen p-3')}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground" />
          <Input
            value={query}
            placeholder={t('orgStructure.canvas.search')}
            aria-label={t('orgStructure.canvas.search-label')}
            className="pl-9 pr-9"
            onChange={(event) => { setQuery(event.target.value); setSearchOpen(true) }}
            onFocus={() => setSearchOpen(true)}
            onBlur={() => window.setTimeout(() => setSearchOpen(false), 150)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && results[0]) {
                event.preventDefault()
                choose(results[0])
              }
              if (event.key === 'Escape') setSearchOpen(false)
            }}
          />
          {query ? (
            <button type="button" className="absolute top-2 right-2 rounded p-1 text-muted-foreground hover:bg-accent" aria-label={t('orgStructure.canvas.clear-search')} onClick={() => { setQuery(''); setSearchOpen(false) }}>
              <X className="size-4" />
            </button>
          ) : null}
          {searchOpen && query.trim() ? (
            <div className="absolute top-full right-0 left-0 z-20 mt-1 max-h-72 overflow-y-auto rounded-lg border border-border bg-popover p-1 shadow-lg">
              {results.length === 0 ? <p className="px-3 py-3 text-sm text-muted-foreground">{t('orgStructure.canvas.search-empty')}</p> : results.map((hit) => (
                <button key={`${hit.kind}:${hit.id}:${hit.key}`} type="button" className="flex w-full flex-col rounded-md px-3 py-2 text-left hover:bg-accent" onClick={() => choose(hit)}>
                  <span className="truncate text-sm">{hit.label}</span>
                  <span className="truncate text-xs text-muted-foreground">{t(`orgStructure.canvas.kind-${hit.kind}`)}{hit.description ? ` · ${hit.description}` : ''}</span>
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <Button type="button" size="sm" variant="outline" onClick={() => setCollapsed(new Set())}>{t('orgStructure.canvas.expand-all')}</Button>
        <Button type="button" size="sm" variant="outline" onClick={() => setCollapsed(new Set(items.filter((item) => item.kind === 'department' && item.hasChildren).map((item) => item.key)))}>{t('orgStructure.canvas.collapse-all')}</Button>
      </div>
      {editing ? <p className="text-xs text-muted-foreground">{t('orgStructure.canvas.hint')}</p> : null}
      <div
        role="application"
        aria-label={t('orgStructure.canvas.pan-hint')}
        className={cn(
          'org-scheme relative min-h-[24rem] flex-1 overflow-hidden rounded-xl border border-border bg-card',
          '[&_.react-flow]:bg-transparent [&_.react-flow__node-scheme]:border-0 [&_.react-flow__node-scheme]:bg-transparent [&_.react-flow__node-scheme]:p-0 [&_.react-flow__node-scheme]:shadow-none [&_.react-flow__node.selected]:!shadow-none',
          '[&_.react-flow__attribution]:!right-auto [&_.react-flow__attribution]:!bottom-2 [&_.react-flow__attribution]:!left-2 [&_.react-flow__attribution]:!bg-transparent [&_.react-flow__attribution]:!text-[10px] [&_.react-flow__attribution]:!text-muted-foreground',
          nativeFull && 'h-screen bg-background',
        )}
      >
        <ReactFlow
          className="h-full w-full"
          nodes={flowNodes}
          edges={flowEdges}
          nodeTypes={nodeTypes}
          onNodesChange={onNodesChange}
          onNodeDragStop={onNodeDragStop}
          nodesDraggable={editing}
          nodesConnectable={false}
          edgesReconnectable={false}
          elementsSelectable
          selectNodesOnDrag={false}
          panOnDrag
          panOnScroll={false}
          zoomOnScroll
          zoomOnDoubleClick={false}
          minZoom={0.35}
          maxZoom={1.8}
          forceColorMode={resolvedTheme === 'dark' ? 'dark' : 'light'}
          proOptions={{ hideAttribution: false }}
          fitView={false}
        >
          <Background variant={BackgroundVariant.Dots} gap={20} size={1.2} color="color-mix(in srgb, var(--muted-foreground) 45%, transparent)" />
          <SchemeBridge organizationId={organizationId} focus={focus} itemCount={visible.length} />
          <SchemeZoom />
        </ReactFlow>
        {visible.length === 0 ? (
          <p className="pointer-events-none absolute inset-0 flex items-center justify-center px-6 text-center text-sm text-muted-foreground">{t('orgStructure.canvas.empty')}</p>
        ) : null}
        <SchemeEditBar
          editing={editing}
          dirty={dirty}
          saving={saveState.isLoading}
          canConfigure={canConfigure}
          readOnly={readOnly}
          fullscreen={fullscreen}
          onEdit={barEdit}
          onCancel={barCancel}
          onSave={barSave}
          onToggleFullscreen={barFullscreen}
        />
        <p className="pointer-events-none absolute bottom-3 left-3 z-10 hidden rounded-md bg-background/90 px-2 py-1 text-xs text-muted-foreground sm:block">{t('orgStructure.canvas.pan-hint')}</p>
      </div>
    </div>
  )
}

function mergeSchemeNodes(next: SchemeFlowNode[], prev: SchemeFlowNode[], keepPositions: boolean): SchemeFlowNode[] {
  if (prev.length === 0) return next
  const previous = new Map(prev.map((node) => [node.id, node]))
  return next.map((node) => {
    const old = previous.get(node.id)
    if (!old) return node
    return {
      ...node,
      position: keepPositions ? old.position : node.position,
      measured: old.measured ?? node.measured,
      width: old.width ?? node.width,
      height: old.height ?? node.height,
      selected: old.selected,
      dragging: keepPositions ? old.dragging : undefined,
    }
  })
}

function nodeOf(item: SchemeItem, input: {
  placed: Map<string, { x: number; y: number }>
  highlight: string | null
  editing: boolean
  folded: Set<string>
  headcountVisible: boolean
  canUpdate: boolean
  canCreate: boolean
  parentName: string
  readOnly: boolean
  showStaff: boolean
  showOccupancy: boolean
  people: SchemeNodeData['people']
  onToggle: (key: string) => void
  onOpen: (id: string) => void
  onOpenEmployee: (id: string) => void
  onEdit: () => void
  onAdd: () => void
  onMove: () => void
}): SchemeFlowNode {
  const point = input.placed.get(item.key) ?? { x: 0, y: 0 }
  const count = item.kind === 'department' ? item.aggregatedActual : input.people.length
  return {
    id: item.key,
    type: 'scheme',
    position: point,
    dragHandle: '.scheme-drag',
    sourcePosition: Position.Right,
    targetPosition: Position.Left,
    zIndex: input.highlight === item.key ? 10 : 0,
    width: SCHEME_NODE_WIDTH,
    height: SCHEME_NODE_HEIGHT,
    initialWidth: SCHEME_NODE_WIDTH,
    initialHeight: SCHEME_NODE_HEIGHT,
    measured: { width: SCHEME_NODE_WIDTH, height: SCHEME_NODE_HEIGHT },
    style: { width: SCHEME_NODE_WIDTH, height: SCHEME_NODE_HEIGHT },
    data: {
      kind: item.kind,
      recordId: item.id,
      name: item.name,
      code: item.code,
      typeLabel: item.typeLabel,
      staffCount: item.staffCount,
      occupancy: item.occupancy,
      showStaff: input.showStaff && item.kind === 'department',
      showOccupancy: input.showOccupancy && item.kind === 'department',
      headcountVisible: input.headcountVisible,
      count,
      directCount: item.kind === 'department' ? item.directActual : input.people.length,
      hasChildren: item.hasChildren,
      collapsed: input.folded.has(item.key),
      highlighted: input.highlight === item.key,
      editing: input.editing,
      people: input.people,
      canUpdate: input.canUpdate,
      canCreate: input.canCreate,
      parentName: input.parentName,
      readOnly: input.readOnly,
      onToggle: input.onToggle,
      onOpen: input.onOpen,
      onOpenEmployee: input.onOpenEmployee,
      onEdit: input.onEdit,
      onAdd: input.onAdd,
      onMove: input.onMove,
    },
  }
}

const SchemeEditBar = memo(function SchemeEditBar({
  editing,
  dirty,
  saving,
  canConfigure,
  readOnly,
  fullscreen,
  onEdit,
  onCancel,
  onSave,
  onToggleFullscreen,
}: {
  editing: boolean
  dirty: boolean
  saving: boolean
  canConfigure: boolean
  readOnly: boolean
  fullscreen: boolean
  onEdit: () => void
  onCancel: () => void
  onSave: () => void
  onToggleFullscreen: () => void
}) {
  const { t } = useTranslation()
  return (
    <div className="nopan nodrag absolute top-3 right-3 z-10 flex items-center gap-1 rounded-lg border border-border bg-background p-1 shadow-sm">
      {editing ? (
        <>
          <Button type="button" size="sm" variant="ghost" onClick={onCancel}>{t('orgStructure.canvas.cancel')}</Button>
          <Button type="button" size="sm" disabled={!dirty || saving} onClick={() => void onSave()}>
            {saving ? t('orgStructure.canvas.saving') : t('orgStructure.canvas.save')}
          </Button>
        </>
      ) : null}
      {!editing && canConfigure && !readOnly ? (
        <Button type="button" size="sm" variant="outline" onClick={onEdit}>
          {t('orgStructure.canvas.edit')}
        </Button>
      ) : null}
      <Button type="button" size="icon" variant="ghost" aria-label={fullscreen ? t('orgStructure.canvas.exit-fullscreen') : t('orgStructure.canvas.fullscreen')} onClick={() => void onToggleFullscreen()}>
        {fullscreen ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
      </Button>
    </div>
  )
})

function SchemeBridge({ organizationId, focus, itemCount }: { organizationId: number; focus: { key: string; serial: number } | null; itemCount: number }) {
  const { setCenter, setViewport, getNodes } = useReactFlow()
  const width = useViewportStore((state) => state.width)
  const height = useViewportStore((state) => state.height)
  const fitted = useRef<number | null>(null)
  const seen = useRef(0)
  useEffect(() => {
    if (fitted.current === organizationId || width < 40 || height < 240 || itemCount === 0) return
    const nodes = getNodes()
    if (nodes.length === 0) return
    fitted.current = organizationId
    const bounds = getNodesBounds(nodes)
    const padding = 28
    const zoom = Math.min(1, Math.max(0.72, (height - padding * 2) / Math.max(bounds.height, 1)))
    void setViewport({
      x: padding - bounds.x * zoom,
      y: padding - bounds.y * zoom,
      zoom,
    }, { duration: 0 })
  }, [getNodes, height, itemCount, organizationId, setViewport, width])
  useEffect(() => {
    if (!focus || seen.current === focus.serial) return
    const node = getNodes().find((item) => item.id === focus.key)
    if (!node) return
    seen.current = focus.serial
    void setCenter(node.position.x + SCHEME_NODE_WIDTH / 2, node.position.y + SCHEME_NODE_HEIGHT / 2, { zoom: 1, duration: 280 })
  }, [focus, getNodes, setCenter])
  return null
}

function SchemeZoom() {
  const { t } = useTranslation()
  const { zoomIn, zoomOut, fitView } = useReactFlow()
  const { zoom } = useViewport()
  const percent = zoom < 0.1 ? (zoom * 100).toFixed(1) : String(Math.round(zoom * 100))
  return (
    <div className="nopan nodrag absolute right-3 bottom-3 z-10 flex items-center gap-1 rounded-lg border border-border bg-background p-1 shadow-sm">
      <Button type="button" size="icon" variant="ghost" aria-label={t('orgStructure.canvas.zoom-out')} onClick={() => void zoomOut({ duration: 150 })}>
        <Minus className="size-4" />
      </Button>
      <span className="min-w-12 text-center text-xs text-muted-foreground tabular-nums">{percent}%</span>
      <Button type="button" size="icon" variant="ghost" aria-label={t('orgStructure.canvas.zoom-in')} onClick={() => void zoomIn({ duration: 150 })}>
        <Plus className="size-4" />
      </Button>
      <span className="mx-1 h-5 w-px bg-border" />
      <Button type="button" size="icon" variant="ghost" aria-label={t('orgStructure.canvas.fit')} title={t('orgStructure.canvas.fit')} onClick={() => void fitView({ ...FIT, duration: 200 })}>
        <Scan className="size-4" />
      </Button>
    </div>
  )
}
