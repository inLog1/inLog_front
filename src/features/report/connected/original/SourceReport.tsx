import {connectSteelReportTabs} from './steel-report-tabs'
import { useEffect, useMemo, useState, type Dispatch, type SetStateAction } from 'react'
import { useDispatch } from 'react-redux'
import { adminApi, useGenerateReportMutation } from '../../../../entities/admin/model/adminSlice'
import type { AdminPanelGroup, AdminPanelNode, AdminPanelNodeTab, AdminPanelReportTable } from '../../../../entities/admin/model/types'
import type { AppDispatch } from '../../../../app/store/store'
import ReportTable from '../../report-details/ui/ReportTable'
import { Button } from '../../../../shared/ui/button'
import { connectedTable, displayLabel, type Scope } from './connected-report-model'
import { buildGraphReport, type GraphReportResult } from './graph-report-model'
import { requiredReportFields } from './report-scope-fields'
import { filterParameterRows, matchesParameterView, parameterViewForNode, reportParameterSelection } from './study-categories'
import { sampleTab } from './sample-tabs'
import { personnelApi } from '../../../../entities/personnel/model/personnelApi'
import { directoryReportValue } from './directory-field-values'
import { refreshReportColumns } from './report-columns'
import { reportNodeFields } from './report-node-fields'
import { hideSpecimenField } from './specimen-table'
import ReportFilters from '../ReportFilters'
import { currentReportFilters, filterReportRows, mergeVisibleReportFilters, type ReportFilters as Filters } from '../report-filters'
import { pivotReport, type ReportView } from './pivot-report-model'
import GroupedReportTable from './GroupedReportTable'
import { reportPathViews, type ReportPathView } from './report-path-views'
import { buildSpecimenPathReport } from './report-path-model'
import ReportPathSwitcher from './ReportPathSwitcher'
import {orderReportColumns} from './report-column-order'
import { downloadReportXlsx } from '../report-xlsx'
import { legacyIndustryNode } from './domain-behavior'

type Selection = { nodes: AdminPanelNode[]; tabs: AdminPanelNodeTab[]; columns: AdminPanelGroup[] }
type TabIssue = { id?: number; name: string; count: number }
type PathPlan = { paths: ReportPathView[]; scopes: Scope[]; filterFields: AdminPanelGroup[]; views: ReportView[]; hiddenKeys: string[] }
const emptyResult: GraphReportResult = { rows: [], columns: [], unlinked: [] }
const distinct = <T,>(items: T[], key: (item: T) => string) => {
  const seen = new Set<string>()
  return items.filter(item => { const id = key(item); if (seen.has(id)) return false; seen.add(id); return true })
}
function reportFailureReason(error: unknown): string {
  if (error instanceof Error && error.message) return error.message
  if (error && typeof error === 'object') {
    const detail = (error as { data?: { detail?: unknown }; error?: unknown }).data?.detail
    if (typeof detail === 'string' && detail) return detail
    const message = (error as { error?: unknown }).error
    if (typeof message === 'string' && message) return message
    try { return JSON.stringify(error) } catch { /* use the generic fallback */ }
  }
  return String(error || 'Причина не указана.')
}

export default function SourceReport({ organizationId, canGenerate, selectedEntities, allNodes, controlledFilters, onFiltersChange, onEditData, controlledPath, onPathChange, refreshVersion = 0 }: { organizationId: number; canGenerate: boolean; selectedEntities: Selection; allNodes?: AdminPanelNode[]; controlledFilters?: Filters; onFiltersChange?: Dispatch<SetStateAction<Filters>>; onEditData?: () => void; controlledPath?: string | null; onPathChange?: Dispatch<SetStateAction<string | null>>; refreshVersion?: number }) {
  const dispatch = useDispatch<AppDispatch>()
  const [generate] = useGenerateReportMutation()
  const [baseResult, setResult] = useState<GraphReportResult>(emptyResult)
  const [baseFilterColumns, setFilterColumns] = useState<GraphReportResult['columns']>([])
  const [pathPlan, setPathPlan] = useState<PathPlan | null>(null)
  const [localPathId, setLocalPathId] = useState<string | null>(null)
  const activePathId = controlledPath === undefined ? localPathId : controlledPath
  const setActivePathId = onPathChange ?? setLocalPathId
  const [tabIssues, setTabIssues] = useState<TabIssue[]>([])
  const [ruleIssues, setRuleIssues] = useState<string[]>([])
  const [errorDetail, setErrorDetail] = useState('')
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [baseGrouped, setGrouped] = useState(false)
  const [localFilters, setLocalFilters] = useState<Filters>({})
  const filters = controlledFilters ?? localFilters
  const setFilters = onFiltersChange ?? setLocalFilters
  const [revision, setRevision] = useState(0)
  const liveNodes = allNodes ? selectedEntities.nodes.flatMap(node => {
    const latest = allNodes.find(item => item.id === node.id)
    return latest ? [{ ...latest, ...(node.demo_implicit_link ? { demo_implicit_link: true } : {}) }] : []
  }) : selectedEntities.nodes
  const liveTabs = allNodes ? selectedEntities.tabs.flatMap(tab => {
    const latest = allNodes.flatMap(node => node.pre_made_structure_elements ?? []).find(item => item.id === tab.id)
    return latest ? [{ ...tab, ...latest, parent_node: tab.parent_node }] : []
  }) : selectedEntities.tabs
  const nodeKey = JSON.stringify(distinct(liveNodes, node => String(node.id)))
  const tabKey = JSON.stringify(distinct(liveTabs.filter(tab => !!tab.id), tab => String(tab.id)))
  const columnKey = JSON.stringify(distinct(selectedEntities.columns, column => `${column.group}:${column.structure_element || 0}:${column.parent_tab || 0}:${column.id}`))
  const nodes = JSON.parse(nodeKey) as AdminPanelNode[]
  const columns = JSON.parse(columnKey) as AdminPanelGroup[]
  useEffect(() => { if (!onFiltersChange) setLocalFilters({}) }, [nodeKey, tabKey, columnKey, onFiltersChange])
  useEffect(() => { const refresh = () => setRevision(value => value + 1); window.addEventListener('demo-constructor-records-changed', refresh); return () => window.removeEventListener('demo-constructor-records-changed', refresh) }, [])
  useEffect(() => {
    let active = true
    if (!canGenerate || nodes.length === 0 || columns.length === 0) return
    setStatus('loading')
    setErrorDetail('')
    const selectedNodes = JSON.parse(nodeKey) as AdminPanelNode[]
    const selectedTabs = JSON.parse(tabKey) as AdminPanelNodeTab[]
    const selectedColumns = JSON.parse(columnKey) as AdminPanelGroup[]
    const selectedStudyNode = selectedNodes.find(node => legacyIndustryNode(node) && node.name_en === 'Studies')
    const selectedParameterNode = selectedNodes.find(node => legacyIndustryNode(node) && node.name_en === 'Study results')
    const selectedSampleNode = selectedNodes.find(node => legacyIndustryNode(node) && node.name_en === 'Sample')
    const parameterSelection = reportParameterSelection(selectedTabs, selectedStudyNode?.id, selectedParameterNode?.id, selectedSampleNode?.id)
    const views: ReportView[] = selectedTabs.flatMap(tab => {
      const partition = tab.group === selectedParameterNode?.id && parameterViewForNode(tab)
      const linked = (selectedStudyNode?.pre_made_structure_elements ?? []).filter(item => !!item.id && tab.related_structure_elements?.includes(item.id))
      const headers: [string, string] | undefined = linked.length === 1 && selectedStudyNode ? [`${selectedStudyNode.name_ru} · ${linked[0].name_ru}`, `${selectedParameterNode?.name_ru} · ${tab.name_ru}`] : undefined
      return partition && tab.id ? [{ id: tab.id, group: tab.group, name: tab.name_ru || tab.name_en, discriminator: 'Parameter', anchor: 'Object ID', headers, matches: (value: string) => matchesParameterView(partition.value, value) }] : []
    })
    const loadFields = async (args: { organizationId: number; group?: number; structure_element?: number }) => {
      const pending = dispatch(adminApi.endpoints.getAdminPanelGroups.initiate(args))
      try { return await pending.unwrap() } finally { pending.unsubscribe() }
    }
    void (async () => {
      const fields = await Promise.all(selectedNodes.map(node => loadFields({ organizationId, group: node.id })))
      const visible = new Set(selectedNodes.flatMap((node, index) => {
        const own = fields[index].filter(field => !field.structure_element)
        if (legacyIndustryNode(node) && ['Core', 'Fluids'].includes(node.name_en)) return own.filter(field => !(field as AdminPanelGroup & { demo_legacy_measurement?: boolean }).demo_legacy_measurement && !hideSpecimenField(field.name_en)).map(field => field.id)
        if (legacyIndustryNode(node) && ['Studies', 'Study results'].includes(node.name_en)) return own.map(field => field.id)
        return reportNodeFields(own, node, selectedNodes).map(field => field.id)
      }))
      const currentColumns = refreshReportColumns(selectedColumns, fields, selectedTabs).filter(column => !!column.structure_element || visible.has(column.id))
      // Each selected entity can be filtered by its name, even when that name is not a visible report column.
      const filterOnlyFields = selectedNodes.flatMap((node, index) => {
        if (node.demo_implicit_link) return []
        const own = fields[index].filter(field => !field.structure_element)
        const candidate = legacyIndustryNode(node) && node.name_en === 'Core' ? own.find(field => field.name_en === 'Sample type')
          : legacyIndustryNode(node) && node.name_en === 'Fluids' ? own.find(field => field.name_en === 'Fluid type')
          : own.find(field => field.name_en === 'Description' || field.name_en === 'Name' || field.name_ru === 'Название')
        return candidate && !currentColumns.some(column => column.id === candidate.id) ? [candidate] : []
      })
      const scopes: Scope[] = await Promise.all(selectedNodes.map(async (node, index) => {
        const ownFields = fields[index].filter(field => !field.structure_element)
        const views = legacyIndustryNode(node) && node.name_en === 'Study results' ? parameterSelection.views : []
        const requestedViews = legacyIndustryNode(node) && node.name_en === 'Study results' && parameterSelection.requested
        const parameter = requestedViews ? ownFields.find(field => field.name_en === 'Parameter') : undefined
        if (requestedViews && !parameter) throw new Error('Не найдено поле показателя параметра')
        const required = [...requiredReportFields(node, ownFields, selectedNodes), ...ownFields.filter(field=>['ID исходной пробы','ID Труба','Description','Плавки по связям','Партия труб по связи','ID Партия труб','ID партия труб','ID заготовка или слиток','ID Плавка','ID плавка'].includes(field.name_en)), parameter]
        // A fallback field lets us see records even if a custom node has no identifier.
        const fallback = ownFields[0]
        const ids = [...new Set([...required.filter((field): field is AdminPanelGroup => !!field).map(field => field.id),
          ...(fallback ? [fallback.id] : []),
          ...filterOnlyFields.filter(column => column.group === node.id).map(column => column.id),
          ...currentColumns.filter(column => column.group === node.id && !column.structure_element).map(column => column.id)])]
        let data: AdminPanelReportTable = {}
        try {
          if (ids.length) data = await generate({ organizationId, body: [{ group: node.id, fields: ids }] }).unwrap()
        } catch (error) {
          throw new Error(`${node.name_ru || node.name_en}: ${reportFailureReason(error)}`)
        }
        // RTK Query freezes mutation results; clone the table and row arrays before resolving directory labels.
        data = Object.fromEntries(Object.entries(data).map(([key, items]) => [key, [...items]])) as AdminPanelReportTable
        if (parameter && requestedViews) data = views.length ? filterParameterRows(data, displayLabel(parameter), views) : Object.fromEntries(Object.keys(data).map(key => [key, []]))
        const directoryFields = distinct(currentColumns.filter(column => column.group === node.id && column.demo_directory_id), column => String(column.id))
        const directories = await Promise.all([...new Set(directoryFields.map(column => column.demo_directory_id!))].map(async directoryId => {
          const pending = dispatch(personnelApi.endpoints.getDirectory.initiate({ organizationId, directoryId }, { forceRefetch: true }))
          try { return [directoryId, await pending.unwrap()] as const } catch { return [directoryId, null] as const } finally { pending.unsubscribe() }
        }))
        const byId = new Map(directories)
        for (const field of directoryFields) {
          const source = byId.get(field.demo_directory_id!)
          const label = displayLabel(field)
          if (!data[label]) continue
          data[label] = data[label].map(item => {
            return { ...item, value: directoryReportValue(item.value, source) }
          })
        }
        return { node, fields: ownFields, data }
      }))
      const tabResults = await Promise.all(selectedTabs.filter(tab => !(selectedNodes.some(node => node.id === tab.group && legacyIndustryNode(node)) && sampleTab(tab.name_en)) && !(selectedNodes.some(node => node.id === tab.group && legacyIndustryNode(node) && node.name_en === 'Study results') && parameterViewForNode(tab))).map(async tab => {
        const fields = await loadFields({ organizationId, structure_element: tab.id })
        const ids = fields.map(field => field.id)
        let data: AdminPanelReportTable = {}
        try {
          if (ids.length) data = await generate({ organizationId, body: [{ element: tab.id, fields: ids }] }).unwrap()
        } catch (error) {
          throw new Error(`Вкладка «${tab.name_ru || tab.name_en || tab.id}»: ${reportFailureReason(error)}`)
        }
        const directoryFields=fields.filter(field=>field.demo_directory_id)
        if(directoryFields.length){
          const labels=await Promise.all(directoryFields.map(async field=>{
            const pending=dispatch(personnelApi.endpoints.getDirectory.initiate({organizationId,directoryId:field.demo_directory_id!},{forceRefetch:true}))
            try {return [displayLabel(field),await pending.unwrap()] as const}
            catch {return [displayLabel(field),null] as const}
            finally {pending.unsubscribe()}
          }))
          data={...data}
          for(const [key,source] of labels)if(data[key]){
            data[key]=data[key].map(item=>({...item,value:directoryReportValue(item.value,source)}))
          }
        }
        const records = new Set(Object.values(data).flatMap(items => items.map(item => item.id)))
        const source = fields.find(field => field.demo_relation_target_id != null && field.name_en === 'Steel source ID')
          ?? fields.find(field => field.demo_relation_target_id != null)
        return { id: tab.id, name: tab.name_ru || tab.name_en || String(tab.id), count: records.size, tab, source, fields, data }
      }))
      connectSteelReportTabs(scopes, tabResults)
      if (!active) return
      const baseFields = currentColumns.filter(column => !views.some(view => view.group === column.group && view.id === column.parent_tab))
      const graph = buildGraphReport(scopes, baseFields, filterOnlyFields)
      graph.columns = graph.columns.map(column => {
        const field = [...baseFields, ...filterOnlyFields].find(item => `${item.group}:${item.structure_element || 0}:${item.id}` === column.key)
        if (!field) return column
        const tab = selectedTabs.find(item => item.id === field.parent_tab)
        const owner = selectedNodes.find(item => item.id === (tab?.group ?? field.group))
        const node = selectedNodes.find(item => item.id === field.group)
        const linked = selectedTabs.find(item => item.id != null && tab?.related_structure_elements?.includes(item.id))
        const linkedOwner = selectedNodes.find(item => item.id === linked?.group)
        const heading = legacyIndustryNode(owner) && owner?.name_en === 'Результаты испытаний' && linked && linkedOwner ? linkedOwner.name_ru + ' · ' + linked.name_ru : owner?.name_ru || node?.name_ru || ''
        return { ...column, headers: [heading, tab?.name_ru || '', field.name_ru || field.name_en] }
      })
      const report = pivotReport(graph, scopes, currentColumns, views)
      const hiddenKeys = new Set(filterOnlyFields.map(field => `${field.group}:0:${field.id}`))
      const paths = reportPathViews(selectedNodes, selectedTabs, currentColumns)
      setFilterColumns(report.columns)
      setResult({ ...report, columns: orderReportColumns(report.columns.filter(column => !hiddenKeys.has(column.key)),selectedNodes) })
      setPathPlan({ paths, scopes, filterFields: filterOnlyFields, views, hiddenKeys: [...hiddenKeys] })
      setActivePathId(previous => paths.some(path => path.id === previous) ? previous : paths[0]?.id ?? null)
      setGrouped(views.length > 0)
      setTabIssues(tabResults.filter(item => item.count > 0))
      setRuleIssues(parameterSelection.unmatched)
      setStatus('ready')
    })().catch(error => {
      console.error('Не удалось построить связанный отчёт:', error)
      if (active) {
        setErrorDetail(reportFailureReason(error))
        setStatus('error')
      }
    })
    return () => { active = false }
  }, [organizationId, canGenerate, nodeKey, tabKey, columnKey, nodes.length, columns.length, dispatch, generate, revision, refreshVersion])

  const activePath = pathPlan?.paths.find(path => path.id === activePathId) ?? pathPlan?.paths[0]
  const builtPath = useMemo(() => activePath && pathPlan ? buildSpecimenPathReport(activePath, pathPlan.scopes, pathPlan.filterFields, pathPlan.views) : undefined, [activePath, pathPlan])
  const result = useMemo(() => builtPath && pathPlan ? { ...builtPath.result, columns: orderReportColumns(builtPath.result.columns.filter(column => !pathPlan.hiddenKeys.includes(column.key)),activePath?.nodes??[]) } : baseResult, [builtPath, pathPlan, baseResult, activePath])
  const filterColumns = [...(builtPath?.result.columns ?? baseFilterColumns)]
  const searchOrder = ['Марка стали','Плавки по связям','Партия труб по связи','№ партии термообработки','№ трубы','№ пакета']
  const rank = (column: typeof filterColumns[number]) => {
    const index=searchOrder.indexOf(column.headers?.[2]??'')
    return index<0?searchOrder.length:index
  }
  filterColumns.sort((a,b)=>rank(a)-rank(b))
  const grouped = Boolean((builtPath ? builtPath.views.length > 0 : baseGrouped) || result.columns.some(column => column.headers?.[1]))
  const activeTabIssues = activePath ? tabIssues.filter(issue => issue.id != null && activePath.tabs.some(tab => tab.id === issue.id)) : tabIssues
  const filterResult = useMemo(() => ({ ...result, columns: filterColumns }), [result, filterColumns])
  const visibleFilters = useMemo(() => currentReportFilters(filterResult, filters), [filterResult, filters])
  const filteredRows = useMemo(() => filterReportRows(filterResult, visibleFilters), [filterResult, visibleFilters])
  const visibleResult = useMemo(() => {
    const populatedKeys = new Set<string>()
    for (const row of filteredRows) {
      for (const [key, cell] of Object.entries(row.values)) {
        if (cell.value.trim() || cell.items?.some(item => item.value.trim())) populatedKeys.add(key)
      }
    }
    const columns = result.columns.filter(column => populatedKeys.has(column.key))
    const references = nodes.some(node => legacyIndustryNode(node) && node.name_en === 'Результаты испытаний') ? columns.filter(column => column.headers?.[2] === 'ID проба' && column.headers?.[1]) : []
    if (!references.length) return { ...result, rows: filteredRows, columns }
    const sampleId = columns.find(column => column.headers?.[0] === 'Проба' && !column.headers[1] && column.headers[2] === 'ID')
    const referenceKeys = new Set(references.map(column => column.key))
    const visibleColumns = columns.filter(column => !referenceKeys.has(column.key))
    if (sampleId) return { ...result, rows: filteredRows, columns: visibleColumns }
    const reference = references[0]
    const canonical = { ...reference, label: 'Проба · ID проба', headers: ['Проба', '', 'ID проба'] }
    const sampleStart = visibleColumns.findIndex(column => column.headers?.[0] === 'Проба')
    const resultStart = visibleColumns.findIndex(column => column.headers?.[0]?.startsWith('Испытания') || column.headers?.[0] === 'Результаты испытаний')
    visibleColumns.splice(sampleStart >= 0 ? sampleStart : resultStart >= 0 ? resultStart : visibleColumns.length, 0, canonical)
    const rows = filteredRows.map(row => {
      const value = references.map(column => row.values[column.key]).find(cell => cell?.value.trim())
      return value ? {...row,values:{...row.values,[reference.key]:value}} : row
    })
    return { ...result, rows, columns: visibleColumns }
  }, [result, filteredRows, nodeKey])
  const table = useMemo(() => connectedTable(visibleResult, '', ''), [visibleResult])
  const exportXlsx = () => {
    downloadReportXlsx(visibleResult, `inlog-report-${organizationId}-${new Date().toISOString().slice(0,10)}`)
  }
  if (!canGenerate) return <p>Нет прав на формирование отчёта.</p>
  if (nodes.length === 0) return <p className="text-sm text-muted-foreground">Выберите разделы и поля в дереве, затем нажмите «Создать отчет».</p>
  if (columns.length === 0) return <p className="text-sm text-muted-foreground">Выберите поля в дереве и нажмите «Создать отчет».</p>
  if (status === 'error') return <div role="alert" className="space-y-2"><p>Не удалось построить связанный отчёт.</p>{errorDetail ? <p className="text-sm text-muted-foreground">Причина: {errorDetail}</p> : null}<Button variant="outline" size="sm" onClick={() => setRevision(value => value + 1)}>Повторить</Button></div>
  return <div className="space-y-3">
    <ReportPathSwitcher paths={(pathPlan?.paths ?? []).map(path => ({ id: path.id, segments: path.segments, ...(path.id === activePath?.id ? { count: result.rows.length } : {}) }))} selected={activePath?.id ?? ''} onSelect={setActivePathId} />
    <p className="text-sm text-muted-foreground">{activePath?.specimenNodeIds.length === 1 ? 'Одна строка на образец выбранного пути; результаты показаны в отдельных группах колонок.' : grouped ? 'Одна строка на связанную запись; значения выбранных вкладок показаны отдельными группами колонок.' : 'Связанный отчёт: записи родительских разделов сохраняются, даже если дочерних записей пока нет.'}</p>
    <div className="flex flex-wrap items-start gap-3">
      <ReportFilters result={filterResult} filters={visibleFilters} onChange={next => setFilters(previous => mergeVisibleReportFilters(previous, filterResult.columns, next))} filteredCount={filteredRows.length} />
      <Button variant="outline" size="sm" onClick={() => setRevision(value => value + 1)}>Обновить</Button>
      {onEditData && <Button variant="outline" size="sm" onClick={onEditData}>Добавить / изменить данные</Button>}
      <Button variant="outline" size="sm" disabled={status !== 'ready' || !visibleResult.columns.length} onClick={exportXlsx}>Выгрузить XLSX</Button>
    </div>
    {status === 'ready' && result.unlinked.length > 0 && <p role="status" className="text-sm text-destructive">Не включены записи без подходящей однозначной связи с выбранными разделами: {result.unlinked.map(item => `${item.node}: ${item.count}`).join(', ')}. Проверьте связи или выберите связанный раздел.</p>}
    {status === 'ready' && ruleIssues.length > 0 && <p role="status" className="text-sm text-destructive">Не включены вкладки параметров, не связанные с выбранными вкладками исследований или пробы: {ruleIssues.join(', ')}. Выберите соответствующие вкладки или измените связь в конструкторе.</p>}
    {status === 'ready' && activeTabIssues.length > 0 && <p role="status" className="text-sm text-destructive">Не включены записи вкладок без связи с конкретной строкой: {activeTabIssues.map(item => `${item.name}: ${item.count}`).join(', ')}. Связь вкладки с записью пока не задана.</p>}
    {grouped && status === 'ready' ? <GroupedReportTable result={visibleResult} /> : <ReportTable data={table} status={status === 'loading' ? 'loading' : filteredRows.length ? 'ready' : 'empty'} onRefresh={() => setRevision(value => value + 1)} />}
  </div>
}


