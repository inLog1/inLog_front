import type { AdminPanelGroup, AdminPanelNodeTab } from '../../../../entities/admin/model/types'
import type { Scope } from './connected-report-model'
import { displayLabel } from './connected-report-model'
import { buildGraphReport } from './graph-report-model'
import { pivotReport, type ReportView } from './pivot-report-model'
import { filterParameterRows } from './study-categories'
import { linkedId } from './record-links'
import type { ReportPathView } from './report-path-views'
import { reportTabMode } from './report-tab-mode'
import { legacyIndustryNode } from './domain-behavior'

export function buildSpecimenPathReport(path: ReportPathView, allScopes: Scope[], filterFields: AdminPanelGroup[], allViews: ReportView[]) {
  const allowedNodes = new Set(path.nodes.map(node => node.id))
  const tabIds = new Set(path.tabs.map(tab => tab.id))
  const views = allViews.filter(view => tabIds.has(view.id))
  const excludedObjects = new Set(allScopes.filter(scope => legacyIndustryNode(scope.node) && ['Core', 'Fluids'].includes(scope.node.name_en) && !allowedNodes.has(scope.node.id)).flatMap(scope => Object.values(scope.data).flatMap(items => items.map(item => item.id))))
  const scopes = allScopes.filter(scope => allowedNodes.has(scope.node.id)).map(scope => {
    if (legacyIndustryNode(scope.node) && scope.node.name_en === 'Study results' && allViews.length) {
      const discriminator = scope.fields.find(field => field.name_en === 'Parameter')
      const data = discriminator ? views.length ? filterParameterRows(scope.data, displayLabel(discriminator), views.map(view => view.name)) : Object.fromEntries(Object.keys(scope.data).map(key => [key, []])) : scope.data
      return { ...scope, data }
    }
    if (legacyIndustryNode(scope.node) && scope.node.name_en === 'Studies') {
      const object = scope.fields.find(field => field.name_en === 'Object ID')
      const excluded = new Set(object ? (scope.data[displayLabel(object)] ?? []).filter(item => { const id = linkedId(item.value); return id != null && excludedObjects.has(id) }).map(item => item.id) : [])
      const category = scope.fields.find(field => field.name_en === 'Category')
      const chosen = path.tabs.filter(tab => tab.group === scope.node.id)
      if (category && chosen.length && reportTabMode(scope.node) === 'paths') {
        const allowed = new Set(chosen.flatMap(tab => [tab.name_ru, tab.name_en]))
        for (const item of scope.data[displayLabel(category)] ?? []) if (!allowed.has(item.value)) excluded.add(item.id)
      }
      return { ...scope, data: Object.fromEntries(Object.entries(scope.data).map(([key, rows]) => [key, rows.filter(row => !excluded.has(row.id))])) }
    }
    const selectedRecords = new Set(scope.fields.filter(field=>field.structure_element && tabIds.has(field.structure_element)).flatMap(field=>(scope.data['#tab-'+field.id]??[]).map(row=>row.id)))
    const excluded = new Set(scope.fields.filter(field=>field.structure_element && field.demo_relation_target_id != null && !tabIds.has(field.structure_element)).flatMap(field=>(scope.data['#tab-'+field.id]??[]).map(row=>row.id)).filter(id=>!selectedRecords.has(id)))
    if(excluded.size)return {...scope,data:Object.fromEntries(Object.entries(scope.data).map(([key,rows])=>[key,rows.filter(row=>!excluded.has(row.id))]))}
    return scope
  })
  const pathFilterFields = filterFields.filter(field => allowedNodes.has(field.group))
  const baseFields = path.columns.filter(column => !views.some(view => view.group === column.group && view.id === column.parent_tab))
  const graph = buildGraphReport(scopes, baseFields, pathFilterFields)
  const formatHeaders = (columns: typeof graph.columns) => columns.map(column => {
    const field = [...baseFields, ...pathFilterFields].find(item => `${item.group}:${item.structure_element || 0}:${item.id}` === column.key)
    if (!field) return column
    const tab: AdminPanelNodeTab | undefined = path.tabs.find(item => item.id === field.parent_tab)
    const owner = path.nodes.find(item => item.id === (tab?.group ?? field.group))
    const node = path.nodes.find(item => item.id === field.group)
    const linked = path.tabs.find(item => item.id != null && tab?.related_structure_elements?.includes(item.id))
        const linkedOwner = path.nodes.find(item => item.id === linked?.group)
        const heading = legacyIndustryNode(owner) && owner?.name_en === 'Результаты испытаний' && linked && linkedOwner ? linkedOwner.name_ru + ' · ' + linked.name_ru : owner?.name_ru || node?.name_ru || ''
        return { ...column, headers: [heading, tab?.name_ru || '', field.name_ru || field.name_en] }
  })
  graph.columns = formatHeaders(graph.columns)
  if (!path.specimenNodeIds.length) return { result: pivotReport(graph, scopes, path.columns, views), views }
  const anchorScopes = scopes.filter(scope => !(legacyIndustryNode(scope.node) && ['Studies', 'Study results'].includes(scope.node.name_en)))
  const anchors = buildGraphReport(anchorScopes, baseFields, pathFilterFields)
  const specimens = scopes.filter(scope => path.specimenNodeIds.includes(scope.node.id))
  const specimenIds = new Set(specimens.flatMap(scope => Object.values(scope.data).flatMap(rows => rows.map(row => row.id))))
  anchors.rows = anchors.rows.filter(row => specimenIds.has(row.id))
  anchors.columns = graph.columns
  if (path.specimenNodeIds.length === 1) return { result: pivotReport(graph, scopes, path.columns, views, anchors), views }
  // In column mode, sibling specimen views are grouped by their shared sample.
  const sampleBySpecimen = new Map<number, number>()
  for (const scope of specimens) {
    const reference = scope.fields.find(field => field.name_en === 'Sample ID')
    if (!reference) continue
    for (const item of scope.data[displayLabel(reference)] ?? []) {
      const parent = linkedId(item.value)
      if (parent != null) sampleBySpecimen.set(item.id, parent)
    }
  }
  const specimenColumnKeys = new Set([...baseFields, ...pathFilterFields].filter(field => path.specimenNodeIds.includes(field.group)).map(field => `${field.group}:0:${field.id}`))
  const grouped = new Map<number, typeof anchors.rows[number]>()
  for (const row of anchors.rows) {
    const sampleId = sampleBySpecimen.get(row.id)
    if (sampleId == null) continue
    let target = grouped.get(sampleId)
    if (!target) { target = { ...row, id: sampleId, values: {} }; grouped.set(sampleId, target) }
    for (const [key, cell] of Object.entries(row.values)) {
      if (!specimenColumnKeys.has(key)) { if (!target.values[key]?.value && cell.value) target.values[key] = cell; continue }
      if (!cell.value) continue
      const current = target.values[key] ?? { value: '', type: cell.type, items: [] }
      const items = current.items ?? []
      if (!items.some(item => item.id === row.id)) items.push({ id: row.id, value: cell.value })
      target.values[key] = { ...current, value: items.map(item => item.value).join('\n'), items }
    }
  }
  anchors.rows = [...grouped.values()]
  return { result: pivotReport(graph, scopes, path.columns, views, anchors, id => sampleBySpecimen.get(id)), views }
}

