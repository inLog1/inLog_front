import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { FetchBaseQueryError } from '@reduxjs/toolkit/query'
import type { AdminPanelField, AdminPanelGroup, AdminPanelNode, AdminPanelNodeTab } from '../../../entities/admin/model/types'
import {
  useDeleteReportTemplateMutation,
  useGetReportTemplatesQuery,
  useSaveReportTemplateMutation,
  useUpdateReportTemplateMutation,
  type ReportTemplateDto,
  type ReportTemplateFilterDto,
} from '../../../entities/admin/model/adminSlice'
import { useHasOrganizationGrant } from '../../org-project-selector/model/useWorkspaceSection'
import { toast } from 'sonner'
import ReportTemplateToolbar from './ReportTemplateToolbar'
import type { ReportFilters } from './report-filters'
import { filterIsActive } from './report-filters'
import { ReportDataEditor } from './ReportDataEditor'
import SourceReport from './original/SourceReport'
import { reportSelectionNodes } from './original/report-selection'

export type Selection = { nodes: AdminPanelNode[]; tabs: AdminPanelNodeTab[]; columns: AdminPanelGroup[] }

function messageOf(error: unknown, fallback: string): string {
  const data = (error as FetchBaseQueryError | undefined)?.data
  if (data && typeof data === 'object' && 'detail' in data && typeof data.detail === 'string') return data.detail
  return fallback
}

function filtersToList(filters: ReportFilters): ReportTemplateFilterDto[] {
  return Object.entries(filters).flatMap(([columnId, filter]) => {
    if (!filterIsActive(filter)) return []
    const item: ReportTemplateFilterDto = { columnId, kind: filter.kind }
    if (filter.presence) item.presence = filter.presence
    if (filter.text) item.text = filter.text
    if (filter.from) item.from = filter.from
    if (filter.to) item.to = filter.to
    if (filter.values) item.values = filter.values
    return [item]
  })
}

function filtersFromList(list: ReportTemplateFilterDto[]): ReportFilters {
  const next: ReportFilters = {}
  for (const filter of list) {
    next[filter.columnId] = {
      kind: filter.kind,
      presence: filter.presence,
      text: filter.text,
      from: filter.from,
      to: filter.to,
      values: filter.values,
    }
  }
  return next
}

const FIELD_TYPES = new Set<AdminPanelGroup['type']>(['string', 'integer', 'decimal', 'date', 'file', 'dropdown'])

function asReportColumn(field: AdminPanelField): AdminPanelGroup | null {
  if (!FIELD_TYPES.has(field.type as AdminPanelGroup['type'])) return null
  return { ...field, type: field.type as AdminPanelGroup['type'], parent_node: field.group }
}

function resolveTemplate(template: ReportTemplateDto, allNodes: AdminPanelNode[]) {
  const tabs = allNodes.flatMap((node) => (node.pre_made_structure_elements ?? []).map((tab) => ({ ...tab, parent_node: node.id })))
  const fields = allNodes.flatMap((node) => [
    ...(node.structure_element_fields ?? []),
    ...(node.pre_made_structure_elements ?? []).flatMap((tab) => tab.structure_element_fields ?? []),
  ])
  const liveNodes = template.nodeIds.flatMap((id) => allNodes.find((node) => node.id === id) ?? [])
  const liveTabs = template.tabIds.flatMap((id) => tabs.find((tab) => tab.id === id) ?? [])
  const liveFields = template.fieldIds.flatMap((id) => {
    const field = fields.find((item) => item.id === id)
    const column = field ? asReportColumn(field) : null
    return column ? [column] : []
  })
  const liveFieldIds = new Set(liveFields.map((field) => field.id))
  const filters = filtersFromList(template.filters.filter((filter) => {
    const fieldId = Number(filter.columnId.split(':').at(-1))
    return Number.isInteger(fieldId) && liveFieldIds.has(fieldId)
  }))
  const missing = template.nodeIds.length + template.tabIds.length + template.fieldIds.length - liveNodes.length - liveTabs.length - liveFields.length
  const droppedFilters = template.filters.length - Object.keys(filters).length
  return { selection: { nodes: liveNodes, tabs: liveTabs, columns: liveFields }, filters, missing, droppedFilters }
}

export default function ConnectedReport({ organizationId, canGenerate, selectedEntities, allNodes, onSelection }: { organizationId: number; canGenerate: boolean; selectedEntities: Selection; allNodes: AdminPanelNode[]; onSelection: (selection: Selection) => void }) {
  const { t, i18n } = useTranslation()
  const canRead = useHasOrganizationGrant('constructor.records', 'read', organizationId)
  const canCreate = useHasOrganizationGrant('constructor.records', 'create', organizationId)
  const canUpdate = useHasOrganizationGrant('constructor.records', 'update', organizationId)
  const canDelete = useHasOrganizationGrant('constructor.records', 'delete', organizationId)
  const templates = useGetReportTemplatesQuery({ organizationId })
  const [createTemplate] = useSaveReportTemplateMutation()
  const [updateTemplate] = useUpdateReportTemplateMutation()
  const [removeTemplate] = useDeleteReportTemplateMutation()
  const [choice, setChoice] = useState('')
  const [error, setError] = useState('')
  const [filters, setFilters] = useState<ReportFilters>({})
  const [path, setPath] = useState<string | null>(null)
  const [editorOpen, setEditorOpen] = useState(false)
  const [revision, setRevision] = useState(0)
  const [busy, setBusy] = useState(false)
  const saved = templates.data?.templates ?? []
  const selected = saved.find((item) => item.id === choice)
  const selection = useMemo(() => ({ ...selectedEntities, nodes: reportSelectionNodes(allNodes, selectedEntities.nodes, selectedEntities.tabs) }), [allNodes, selectedEntities])
  const automaticLinks = selection.nodes.filter(node => node.demo_implicit_link)
  const bodyFrom = (title: string) => ({
    title: title.trim(),
    nodeIds: selectedEntities.nodes.map((node) => node.id),
    tabIds: selectedEntities.tabs.flatMap((tab) => tab.id == null ? [] : [tab.id]),
    fieldIds: selectedEntities.columns.map((column) => column.id),
    filters: filtersToList(filters),
    pathId: path,
  })
  const fail = (caught: unknown) => messageOf(caught, t('report-templates.failed'))
  const create = async (name: string) => {
    if (!canGenerate || selectedEntities.columns.length === 0 || selectedEntities.nodes.length === 0) return t('report-templates.need-fields')
    setBusy(true)
    try {
      const created = await createTemplate({ organizationId, body: bodyFrom(name) }).unwrap()
      setChoice(created.id)
      setError('')
      toast.success(t('report-templates.saved'))
      return null
    } catch (caught) {
      return fail(caught)
    } finally {
      setBusy(false)
    }
  }
  const rename = async (name: string) => {
    if (!selected) return t('report-templates.failed')
    setBusy(true)
    try {
      const updated = await updateTemplate({ organizationId, templateId: selected.id, body: { ...bodyFrom(name), revision: selected.revision } }).unwrap()
      setChoice(updated.id)
      setError('')
      toast.success(t('report-templates.updated'))
      return null
    } catch (caught) {
      return fail(caught)
    } finally {
      setBusy(false)
    }
  }
  const update = async () => {
    if (!selected) return t('report-templates.failed')
    if (selectedEntities.columns.length === 0 || selectedEntities.nodes.length === 0) return t('report-templates.need-fields')
    setBusy(true)
    try {
      await updateTemplate({ organizationId, templateId: selected.id, body: { ...bodyFrom(selected.title), revision: selected.revision } }).unwrap()
      setError('')
      toast.success(t('report-templates.updated'))
      return null
    } catch (caught) {
      return fail(caught)
    } finally {
      setBusy(false)
    }
  }
  const remove = async () => {
    if (!selected) return t('report-templates.failed')
    setBusy(true)
    try {
      await removeTemplate({ organizationId, templateId: selected.id }).unwrap()
      setChoice('')
      setError('')
      toast.success(t('report-templates.deleted'))
      return null
    } catch (caught) {
      return fail(caught)
    } finally {
      setBusy(false)
    }
  }
  const apply = () => {
    if (!selected || !canGenerate) return
    const resolved = resolveTemplate(selected, allNodes)
    if (resolved.selection.columns.length === 0 || resolved.selection.nodes.length === 0) {
      setFilters({})
      setPath(null)
      onSelection({ nodes: [], tabs: [], columns: [] })
      setError(t('report-templates.stale-empty'))
      return
    }
    setFilters(resolved.filters)
    setPath(selected.pathId)
    const notes = [
      resolved.missing ? t('report-templates.stale-missing', { count: resolved.missing }) : '',
      resolved.droppedFilters ? t('report-templates.stale-filters', { count: resolved.droppedFilters }) : '',
    ].filter(Boolean)
    setError(notes.join(' '))
    onSelection(resolved.selection)
  }
  return <div className="space-y-4">
    {templates.isError ? <p role="alert" className="text-sm text-destructive">{t('report-templates.load-failed')}</p> : null}
    <ReportTemplateToolbar
      items={saved.map((item) => ({ id: item.id, title: item.title }))}
      choice={choice}
      onChoice={setChoice}
      canGenerate={canGenerate}
      canSave={selectedEntities.columns.length > 0 && selectedEntities.nodes.length > 0}
      busy={busy || templates.isFetching}
      onApply={apply}
      onCreate={create}
      onRename={rename}
      onUpdate={update}
      onDelete={remove}
    />
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    {automaticLinks.length > 0 && <p role="status" className="text-sm text-muted-foreground">{t('report-templates.automatic-links', {
      names: automaticLinks.map(node => i18n.language.startsWith('ru') ? node.name_ru || node.name_en : node.name_en || node.name_ru).join(' · '),
    })}</p>}
    <SourceReport organizationId={organizationId} canGenerate={canGenerate} selectedEntities={selection} allNodes={allNodes} controlledFilters={filters} onFiltersChange={setFilters} controlledPath={path} onPathChange={setPath} onEditData={canRead ? () => setEditorOpen(true) : undefined} refreshVersion={revision} />
    <ReportDataEditor open={editorOpen} onOpenChange={(open) => { setEditorOpen(open); if (!open) setRevision((value) => value + 1) }} organizationId={organizationId} nodes={allNodes} access={{ recordsRead: canRead, recordsCreate: canCreate, recordsUpdate: canUpdate, recordsDelete: canDelete }} onRecordsChanged={() => setRevision((value) => value + 1)} />
  </div>
}
