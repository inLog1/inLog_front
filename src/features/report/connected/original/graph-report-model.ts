import type { AdminPanelGroup, AdminPanelReportTable } from '../../../../entities/admin/model/types'
import {withSteelHeatNumbers} from './steel-heat-report'
import { linkedId } from './record-links'
import { displayLabel, identifyField, type ConnectedResult, type ConnectedRow, type Scope } from './connected-report-model'
import { findRelationField, parentReferenceNames } from './relation-field'
import { ancestorWell } from './hierarchy'
import { relationLabel } from './relation-label'
import { reportFilterKind } from './report-filter-kind'
import { legacyIndustryNode } from './domain-behavior'

type Cell = { value: string; type: string }
type RecordRow = { id: number; cells: Record<string, Cell> }
type Path = { rows: Map<number, RecordRow>; leafId: number }

const referenceNames = new Set(['field id', 'well pad id', 'well id', 'wellbore id', 'research id', 'sample id', 'source sample id', 'fluid id', 'id месторождения', 'id куста', 'id скважины', 'id ствола', 'id исследования', 'id пробы', 'id исходного образца', 'id флюида'])
export function referenceField(fields: AdminPanelGroup[], parent?: { id?: number; name_en: string; name_ru: string }, source?: { demo_behavior_profile?: string }): AdminPanelGroup | undefined {
  const automatic = parent?.id && fields.find(field => !field.structure_element && field.demo_relation_target_id === parent.id)
  if (automatic) return automatic
  if (source?.demo_behavior_profile === 'generic') return undefined
  if (parentReferenceNames(parent)) return findRelationField(fields, parent)
  const matching = fields.filter(field => !field.structure_element && (referenceNames.has((field.name_en || '').trim().toLowerCase()) || referenceNames.has((field.name_ru || '').trim().toLowerCase())))
  return matching.length === 1 ? matching[0] : undefined
}
function records(data: AdminPanelReportTable): RecordRow[] {
  const rows = new Map<number, RecordRow>()
  for (const [name, items] of Object.entries(data)) for (const item of items) {
    const row = rows.get(item.id) ?? { id: item.id, cells: {} }
    row.cells[name] = { value: item.value, type: item.type }
    rows.set(item.id, row)
  }
  return [...rows.values()]
}
const val = (row: RecordRow | undefined, field: AdminPanelGroup | undefined) => row && field ? row.cells[displayLabel(field)]?.value ?? '' : ''
function uniqueFields(selected: AdminPanelGroup[]) {
  const seen = new Set<string>()
  return selected.filter(field => { const key = `${field.group}:${field.structure_element || 0}:${field.id}`; if (seen.has(key)) return false; seen.add(key); return true })
}
export type GraphReportResult = ConnectedResult & { unlinked: { node: string; count: number }[] }
export function buildGraphReport(scopes: Scope[], selectedColumns: AdminPanelGroup[], filterOnlyFields: AdminPanelGroup[] = []): GraphReportResult {
  const sampleScope=scopes.find(scope=>legacyIndustryNode(scope.node)&&scope.node.name_en==='Проба')
  const sourceField=sampleScope?.fields.find(field=>field.name_en==='ID исходной пробы')
  const sourceBySample=new Map((sourceField&&sampleScope?.data[displayLabel(sourceField)]||[]).flatMap(cell=>{
    const source=linkedId(cell.value)
    return source==null?[]:[[cell.id,source] as const]
  }))
  if(sampleScope&&sourceBySample.size){
    const product=sampleScope.fields.find(field=>field.name_en==='ID Труба')
    if(product){
      const key=displayLabel(product)
      const own=sampleScope.data[key]??[]
      const bySample=new Map(own.map(cell=>[cell.id,cell]))
      const derived=[...sourceBySample].flatMap(([id,parent])=>{
        const cell=bySample.get(parent)
        return !bySample.get(id)?.value&&cell?[{...cell,id}]:[]
      })
      scopes=scopes.map(scope=>scope===sampleScope?{...scope,data:{...scope.data,[key]:[...own.filter(cell=>cell.value||!sourceBySample.has(cell.id)),...derived]}}:scope)
    }
  }
  scopes = withSteelHeatNumbers(scopes)
  const scopeMap = new Map(scopes.map(scope => [scope.node.id, scope]))
  const logicalParent = (scope: Scope) => {
    const parent = scopeMap.get(scope.node.parent)
    const alternate = (scope.node.related_groups ?? []).flatMap(id => scopeMap.get(id) ?? [])
    const usesWell = legacyIndustryNode(scope.node) && (scope.node.name_en === 'Sample' && (parent?.node.name_en === 'Wellbore' || !parent && alternate.some(item => item.node.name_en === 'Well')) || ['Studies', 'Study results'].includes(scope.node.name_en) && scope.fields.some(field => field.name_en === 'Well ID'))
    const well = usesWell ? ancestorWell(scopes.map(item => item.node), parent?.node) : undefined
    if (usesWell) return well && scopeMap.get(well.id) || alternate.find(item => item.node.name_en === 'Well')
    if (parent && (!(scope.node.related_groups?.length) || scope.node.related_groups.includes(parent.node.id))) return parent
    if (!alternate.length) {
      const references = scope.fields.flatMap(field => {
        const target = field.demo_relation_target_id == null ? undefined : scopeMap.get(field.demo_relation_target_id)
        return target && target.node.id !== scope.node.id && target.node.organization === scope.node.organization &&
          !field.structure_element && field.demo_relation_target_tab_id == null &&
          (field.relation_target_ids?.length ?? 0) <= 1 ? [target] : []
      })
      if (references.length === 1) return references[0]
    }
    return alternate.sort((a, b) => {
      const depth = (node: typeof a.node) => { let result = 0, current = scopeMap.get(node.id); const visited = new Set<number>(); while (current && !visited.has(current.node.id)) { visited.add(current.node.id); result++; current = scopeMap.get(current.node.parent) } return result }
      return depth(b.node) - depth(a.node)
    })[0]
  }
  const rows = new Map(scopes.map(scope => [scope.node.id, records(scope.data)]))
  const seen = new Map(scopes.map(scope => [scope.node.id, new Set<number>()]))
  const identities = new Map(scopes.map(scope => [scope.node.id, identifyField(scope.fields, 'identifier', 'идентификатор')]))
  const descriptions = new Map(scopes.map(scope => [scope.node.id, identifyField(scope.fields, 'description', 'описание') ?? scope.fields.find(field => !field.structure_element && (field.name_en === 'Name' || field.name_ru === 'Название'))]))
  const links = new Map(scopes.map(scope => [scope.node.id, referenceField(scope.fields, logicalParent(scope)?.node, scope.node)]))
  const studies = scopes.filter(scope => legacyIndustryNode(scope.node) && (scope.node.name_en === 'Studies' || scope.node.name_ru === 'Исследования'))
  const selectedStudyIds = new Set(selectedColumns.filter(field => !field.structure_element).map(field => field.group))
  const studyObjects = new Map(studies.map(scope => [scope.node.id, scope.fields.find(field => field.name_en === 'Object ID' || field.name_ru === 'Объект исследования')]))
  const studySamples = new Map(studies.map(scope => [scope.node.id, scope.fields.find(field => field.name_en === 'Sample ID' || field.name_ru === 'ID пробы')]))
  const studyTarget = (scope: Scope, row: RecordRow) => linkedId(val(row, studyObjects.get(scope.node.id))) ?? linkedId(val(row, studySamples.get(scope.node.id)))
  const resultScopes = scopes.filter(scope => legacyIndustryNode(scope.node) && scope.node.name_en === 'Study results')
  const resultStudies = new Map(resultScopes.map(scope => [scope.node.id, scope.fields.find(field => field.name_en === 'Research ID' || field.name_ru === 'ID исследования')]))
  const resultObjects = new Map(resultScopes.map(scope => [scope.node.id, scope.fields.find(field => field.name_en === 'Object ID')]))
  const resultSamples = new Map(resultScopes.map(scope => [scope.node.id, scope.fields.find(field => field.name_en === 'Sample ID')]))
  const coreSources = new Map(scopes.filter(scope => legacyIndustryNode(scope.node) && scope.node.name_en === 'Core').map(scope => [scope.node.id, scope.fields.find(field => field.name_en === 'Source sample ID')]))
  const samples = scopes.filter(scope => legacyIndustryNode(scope.node) && scope.node.name_en === 'Sample')
  const wells = scopes.filter(scope => legacyIndustryNode(scope.node) && scope.node.name_en === 'Well')
  const wellFields = new Map(wells.map(scope => [scope.node.id, scope.fields.find(field => field.name_en === 'Field ID')]))
  const wellPads = new Map(wells.map(scope => [scope.node.id, scope.fields.find(field => field.name_en === 'Well pad ID')]))
  const boreholes = scopes.filter(scope => legacyIndustryNode(scope.node) && scope.node.name_en === 'Wellbore')
  const sampleBoreholes = new Map(samples.map(scope => [scope.node.id, scope.fields.find(field => field.name_en === 'Wellbore ID' || field.name_ru === 'ID ствола')]))
  const resolveRow = (scope: Scope, reference: string): RecordRow | undefined => {
    if (!reference) return undefined
    const id = linkedId(reference), identity = identities.get(scope.node.id)
    const matches = (rows.get(scope.node.id) ?? []).filter(row => id != null ? row.id === id : val(row, identity) === reference)
    return matches.length === 1 ? matches[0] : undefined
  }
  const candidateObjectIds = new Set(scopes.filter(scope => !studies.includes(scope)).flatMap(scope => (rows.get(scope.node.id) ?? []).map(row => row.id)))
  const resultTarget = (scope: Scope, row: RecordRow) => {
    const object = linkedId(val(row, resultObjects.get(scope.node.id)))
    const sample = linkedId(val(row, resultSamples.get(scope.node.id)))
    return object != null && candidateObjectIds.has(object) ? object : sample != null && candidateObjectIds.has(sample) ? sample : null
  }
  const children = new Map<number, Scope[]>()
  for (const scope of scopes) if (logicalParent(scope)) {
    const parentId = logicalParent(scope)!.node.id
    const list = children.get(parentId) ?? []
    list.push(scope)
    children.set(parentId, list)
  }
  const treeRoots = scopes.filter(scope => !scope.node.parent)
  // A user may start the report at any entity. If no tree root was selected,
  // start at the top of the selected connected subgraph instead.
  const roots = treeRoots.length ? treeRoots : scopes.filter(scope => !logicalParent(scope) && !scope.node.demo_implicit_link)
  const matches = (child: Scope, parent: Scope, parentRow: RecordRow) => {
    const field = links.get(child.node.id), identity = identities.get(parent.node.id)
    if (!field) return []
    const parentLabel = val(parentRow, identity)
    const uniqueLabel = !!parentLabel && (rows.get(parent.node.id) ?? []).filter(row => val(row, identity) === parentLabel).length === 1
    return (rows.get(child.node.id) ?? []).filter(row => {
      const reference = val(row, field)
      const id = linkedId(reference)
      if (samples.includes(child) && parent.node.name_en === 'Well') {
        const related = child.node.related_groups ?? []
        const directAllowed = related.length ? related.includes(parent.node.id) : child.node.parent === parent.node.id
        if (reference && !directAllowed) return false
        if (reference) return id != null ? id === parentRow.id : uniqueLabel && reference === parentLabel
        const ref = val(row, sampleBoreholes.get(child.node.id))
        const boreholeScope = boreholes.find(item => item.node.parent === parent.node.id && !!resolveRow(item, ref))
        const viaAllowed = boreholeScope && (related.length ? related.includes(boreholeScope.node.id) : child.node.parent === boreholeScope.node.id)
        if (!viaAllowed) return false
        const borehole = boreholeScope && resolveRow(boreholeScope, ref)
        return !!boreholeScope && resolveRow(parent, val(borehole, links.get(boreholeScope.node.id)))?.id === parentRow.id
      }
      return id != null ? id === parentRow.id : uniqueLabel && reference === parentLabel
    })
  }
  const traverse = (scope: Scope, row: RecordRow, path: Map<number, RecordRow>, active: Set<number>): Path[] => {
    if (active.has(scope.node.id)) return []
    const nextActive = new Set(active).add(scope.node.id)
    const nextPath = new Map(path).set(scope.node.id, row)
    seen.get(scope.node.id)?.add(row.id)
    const branches = (children.get(scope.node.id) ?? []).flatMap(child => {
      const matched = matches(child, scope, row).filter(item => {
        if (samples.includes(child)) {
          const reference = val(item, sampleBoreholes.get(child.node.id))
          if (!reference) return true
          // A sample with a borehole must be reached through that borehole, never through a conflicting well.
          return false
        }
        if (studies.includes(child)) {
          const object = studyTarget(child, item)
          return object == null || !candidateObjectIds.has(object)
        }
        if (resultScopes.includes(child)) {
          if (resultTarget(child, item) != null) return false
          if (linkedId(val(item, resultObjects.get(child.node.id))) != null || linkedId(val(item, resultSamples.get(child.node.id))) != null) return true
          const studyId = linkedId(val(item, resultStudies.get(child.node.id)))
          return studyId == null || !studies.some(study => (rows.get(study.node.id) ?? []).some(record => record.id === studyId))
        }
        return true
      })
      return matched.flatMap(item => traverse(child, item, nextPath, nextActive))
    })
    if (legacyIndustryNode(scope.node) && ['Field', 'Field (example)'].includes(scope.node.name_en)) for (const well of wells) {
      const pad = scopeMap.get(well.node.parent)
      if (!pad || pad.node.parent !== scope.node.id) continue
      for (const record of rows.get(well.node.id) ?? []) {
        if (!val(record, wellPads.get(well.node.id)) && resolveRow(scope, val(record, wellFields.get(well.node.id)))?.id === row.id) branches.push(...traverse(well, record, nextPath, nextActive))
      }
    }
    for (const child of scopes) {
      if (child.node.id === scope.node.id || logicalParent(child)?.node.id === scope.node.id) continue
      const ancestorLink = child.fields.find(field => !field.structure_element && field.demo_relation_target_id === scope.node.id)
      if (!ancestorLink) continue
      const direct = links.get(child.node.id)
      for (const record of rows.get(child.node.id) ?? []) {
        if (!val(record, direct) && linkedId(val(record, ancestorLink)) === row.id) branches.push(...traverse(child, record, nextPath, nextActive))
      }
    }
    if (boreholes.includes(scope)) for (const sample of samples) {
      const parentScope = logicalParent(sample)
      const parentRow = parentScope && nextPath.get(parentScope.node.id)
      if (!parentScope || !parentRow || scope.node.parent !== parentScope.node.id) continue
      for (const record of matches(sample, parentScope, parentRow)) {
        if (resolveRow(scope, val(record, sampleBoreholes.get(sample.node.id)))?.id === row.id) branches.push(...traverse(sample, record, nextPath, nextActive))
      }
    }
    for (const study of studies) {
      const parentScope = logicalParent(study)
      const parentRow = parentScope && nextPath.get(parentScope.node.id)
      if (!parentScope || !parentRow || scope.node.id === study.node.id) continue
      for (const record of matches(study, parentScope, parentRow)) {
        if (studyTarget(study, record) === row.id) branches.push(...traverse(study, record, nextPath, nextActive))
      }
    }
    for (const result of resultScopes) {
      if (result.node.id === scope.node.id) continue
      const parentScope = logicalParent(result)
      const parentRow = parentScope && nextPath.get(parentScope.node.id)
      if (!parentScope || !parentRow) continue
      for (const record of matches(result, parentScope, parentRow)) {
        if (resultTarget(result, record) === row.id) branches.push(...traverse(result, record, nextPath, nextActive))
      }
    }
    if (studies.includes(scope)) for (const result of resultScopes) {
      const parentScope = logicalParent(result)
      const parentRow = parentScope && nextPath.get(parentScope.node.id)
      if (!parentScope || !parentRow) continue
      for (const record of matches(result, parentScope, parentRow)) {
        if (linkedId(val(record, resultObjects.get(result.node.id))) == null && linkedId(val(record, resultSamples.get(result.node.id))) == null && linkedId(val(record, resultStudies.get(result.node.id))) === row.id) branches.push(...traverse(result, record, nextPath, nextActive))
      }
    }
    if (branches.length) return branches
    if (scope.node.demo_implicit_link) return []
    if (studies.includes(scope) && !selectedStudyIds.has(scope.node.id)) return []
    return [{ rows: nextPath, leafId: row.id }]
  }
  let paths = roots.flatMap(scope => (rows.get(scope.node.id) ?? []).flatMap(row => traverse(scope, row, new Map(), new Set())))
  const targetFor = (scope: Scope, field: AdminPanelGroup): Scope | undefined => {
    if (field.demo_relation_target_id != null) return scopeMap.get(field.demo_relation_target_id)
    if (!legacyIndustryNode(scope.node)) return undefined
    const names: Record<string, string[]> = {
      'Field ID': ['Field', 'Field (example)'], 'Well pad ID': ['Well pad'], 'Well ID': ['Well'], 'Wellbore ID': ['Wellbore'],
      'Sample ID': ['Sample'], 'Research ID': ['Studies'], 'Source sample ID': ['Core'], 'Fluid ID': ['Fluids'],
    }
    const candidates = names[field.name_en]
    if (!candidates) return undefined
    let cursor: Scope | undefined = field.name_en === 'Source sample ID' ? scope : scopeMap.get(scope.node.parent)
    const visited = new Set<number>()
    while (cursor && !visited.has(cursor.node.id)) {
      if (candidates.includes(cursor.node.name_en)) return cursor
      visited.add(cursor.node.id)
      cursor = scopeMap.get(cursor.node.parent)
    }
    return scopes.find(item => candidates.includes(item.node.name_en))
  }
  const relationDisplay = (scope: Scope, field: AdminPanelGroup, reference: string): string | undefined => {
    const target = targetFor(scope, field)
    if (!target) return linkedId(reference) != null && (field.demo_relation_target_id != null || legacyIndustryNode(scope.node) && referenceNames.has((field.name_en || '').trim().toLowerCase())) ? 'Связанный раздел не выбран' : undefined
    const id = linkedId(reference), identity = identities.get(target.node.id)
    const matches = (rows.get(target.node.id) ?? []).filter(row => id != null ? row.id === id : !!reference && val(row, identity) === reference)
    if (matches.length !== 1) return id != null ? 'Связанная запись не найдена' : reference
    const label = val(matches[0], identity) || String(matches[0].id)
    return relationLabel(label, target.node.name_ru || target.node.name_en, val(matches[0], descriptions.get(target.node.id)))
  }
  const selected = uniqueFields([...selectedColumns, ...filterOnlyFields])
  const columns = selected.flatMap(field => {
    const scope = scopeMap.get(field.group)
    if (!scope) return []
    const tab = field.structure_element ? ` / Вкладка ${field.structure_element}` : ''
    return [{ key: `${field.group}:${field.structure_element || 0}:${field.id}`, label: `${scope.node.name_ru || scope.node.name_en}${tab} · ${field.name_ru || field.name_en}`, filterKind: reportFilterKind(field) }]
  })
  // A junction entity (for example a batch composition) connects records in
  // both directions. Expand each matching junction separately, never choose an
  // arbitrary billet when a batch contains several of them.
  const junctions = scopes.filter(scope => {
    const own = scope.fields.filter(field => !field.structure_element)
    return new Set(own.flatMap(field => field.demo_relation_target_id == null ? [] : [field.demo_relation_target_id])).size >= 2
      && own.every(field => field.demo_relation_target_id != null || field.name_en?.toLowerCase() === 'identifier')
  })
  const enrich = (path: Path): Path[] => {
    const resolved = new Map(path.rows)
    for (let pass = 0; pass < scopes.length; pass++) {
      let added = false
      for (const target of scopes) {
        if (resolved.has(target.node.id)) continue
        const references = [...resolved].flatMap(([nodeId, row]) =>
          (scopeMap.get(nodeId)?.fields ?? []).filter(field => !field.structure_element && field.demo_relation_target_id === target.node.id)
            .map(field => linkedId(val(row, field))).filter((id): id is number => id != null))
        const unique = [...new Set(references)]
        if (unique.length !== 1) continue
        const record = (rows.get(target.node.id) ?? []).find(row => row.id === unique[0])
        if (record) { resolved.set(target.node.id, record); added = true }
      }
      if (!added) break
    }
    for (const junction of junctions) {
      if (resolved.has(junction.node.id)) continue
      const links = junction.fields.filter(field => field.demo_relation_target_id != null)
      const known = links.filter(field => resolved.has(field.demo_relation_target_id!))
      if (!known.length) continue
      const matches = (rows.get(junction.node.id) ?? []).filter(record => known.every(field =>
        resolveRow(scopeMap.get(field.demo_relation_target_id!)!, val(record, field))?.id === resolved.get(field.demo_relation_target_id!)?.id))
      if (matches.length) return matches.flatMap(record => enrich({ ...path, rows: new Map(resolved).set(junction.node.id, record) }))
    }
    for (const [nodeId, record] of resolved) seen.get(nodeId)?.add(record.id)
    return [{ ...path, rows: resolved }]
  }
  const expanded = paths.flatMap(enrich)
  paths = expanded.filter((path, index) => !expanded.some((other, otherIndex) =>
    otherIndex !== index && other.rows.size >= path.rows.size
      && (other.rows.size > path.rows.size || otherIndex < index)
      && [...path.rows].every(([nodeId, record]) => other.rows.get(nodeId)?.id === record.id)))
  const steelSample = scopes.find(scope => legacyIndustryNode(scope.node) && scope.node.name_en === 'Проба')
  const steelResult = scopes.find(scope => legacyIndustryNode(scope.node) && scope.node.name_en === 'Результаты испытаний')
  const groupBySteelSample = steelSample && steelResult && selectedColumns.some(field => field.group === steelResult.node.id)
  const selectedSteelTabKeys = groupBySteelSample ? selectedColumns.filter(field => field.group === steelResult.node.id && field.structure_element).map(field => '#tab-'+field.id) : []
  const primaryId = (id:number) => sourceBySample.get(id) ?? id
  const measuredSamples = new Set(selectedSteelTabKeys.length ? paths.flatMap(path => {
    const sample = path.rows.get(steelSample!.node.id)
    const result = path.rows.get(steelResult!.node.id)
    return sample && result && selectedSteelTabKeys.some(key => result.cells[key]?.value) ? [primaryId(sample.id)] : []
  }) : [])
  const bySample = new Map<string, ConnectedRow[]>()
  const tabColumnKeys = new Set(selected.filter(field => !!field.structure_element).map(field => `${field.group}:${field.structure_element}:${field.id}`))
  const steelProduct = scopes.find(scope=>legacyIndustryNode(scope.node)&&scope.node.name_en==='Изделие / заготовка')
  const connectedRows: ConnectedRow[] = paths.flatMap(path => {
    const resolvedRows=new Map(path.rows)
    // Some linked sections are independent roots in the tree. Follow their explicit
    // record references so their columns appear alongside the selected product.
    for(let pass=0;pass<scopes.length;pass++){
      let added=false
      for(const target of scopes){
        if(resolvedRows.has(target.node.id))continue
        const references=[...resolvedRows].flatMap(([nodeId,row])=>{
          const owner=scopeMap.get(nodeId)
          return (owner?.fields??[]).filter(field=>!field.structure_element&&field.demo_relation_target_id===target.node.id)
            .map(field=>linkedId(val(row,field))).filter((id):id is number=>id!=null)
        })
        const unique=[...new Set(references)]
        if(unique.length!==1)continue
        const linked=(rows.get(target.node.id)??[]).find(row=>row.id===unique[0])
        if(!linked)continue
        resolvedRows.set(target.node.id,linked)
        seen.get(target.node.id)?.add(linked.id)
        added=true
      }
      if(!added)break
    }
    const sample = groupBySteelSample ? path.rows.get(steelSample.node.id) : undefined
    if (groupBySteelSample && (!sample || !path.rows.has(steelResult.node.id) || (selectedSteelTabKeys.length > 0 && !measuredSamples.has(primaryId(sample.id))))) return []
    const values: ConnectedRow['values'] = {}
    for (const field of selected) {
      if (field.structure_element && !scopes.some(item => item.fields.some(column => column.id === field.id))) continue
      const scope = scopeMap.get(field.group)
      if (!scope) continue
      const pathRecord = resolvedRows.get(scope.node.id)
      const record = sample && scope.node.id===steelSample?.node.id && field.name_en!=='Registry parent sample' ? (rows.get(scope.node.id)??[]).find(row=>row.id===primaryId(sample.id)) ?? pathRecord : pathRecord
      const cell = record?.cells[field.structure_element ? '#tab-'+field.id : displayLabel(field)]
      let displayed = cell?.value ?? ''
      if (displayed) displayed = relationDisplay(scope, field, displayed) ?? displayed
      if ((field.id === studyObjects.get(scope.node.id)?.id || field.id === resultObjects.get(scope.node.id)?.id) && displayed) {
        const objectId = linkedId(displayed)
        const objectScope = scopes.find(item => (rows.get(item.node.id) ?? []).some(record => record.id === objectId))
        const objectRow = objectScope && (rows.get(objectScope.node.id) ?? []).find(record => record.id === objectId)
        const objectName = objectScope && val(objectRow, identities.get(objectScope.node.id))
        displayed = objectName ? `${objectScope!.node.name_ru || objectScope!.node.name_en}: ${objectName}` : objectId != null ? `Объект №${objectId}` : displayed
      }
      if (field.id === resultSamples.get(scope.node.id)?.id && displayed) {
        const sampleId = linkedId(displayed)
        const sampleScope = samples.find(item => (rows.get(item.node.id) ?? []).some(record => record.id === sampleId))
        const sampleRow = sampleScope && (rows.get(sampleScope.node.id) ?? []).find(record => record.id === sampleId)
        const sampleName = sampleScope && val(sampleRow, identities.get(sampleScope.node.id))
        if (sampleName) displayed = sampleName
      }
      if (field.id === coreSources.get(scope.node.id)?.id && displayed) {
        const sourceId = linkedId(displayed)
        const source = (rows.get(scope.node.id) ?? []).find(item => item.id === sourceId)
        const sourceName = val(source, identities.get(scope.node.id))
        if (sourceName) displayed = sourceName
      }
      values[`${field.group}:${field.structure_element || 0}:${field.id}`] = { value: displayed, type: cell?.type ?? field.type }
    }
    const fieldNode = scopes.find(scope => ['field (example)', 'field'].includes((scope.node.name_en || '').trim().toLowerCase()) || ['месторождение (пример)', 'месторождение'].includes((scope.node.name_ru || '').trim().toLowerCase()))?.node
    const padNode = scopes.find(scope => ['well pad'].includes((scope.node.name_en || '').trim().toLowerCase()) || ['куст'].includes((scope.node.name_ru || '').trim().toLowerCase()))?.node
    const reportRow = { id: sample ? primaryId(sample.id) : path.leafId, field: fieldNode ? val(resolvedRows.get(fieldNode.id), identities.get(fieldNode.id)) : '', pad: padNode ? val(resolvedRows.get(padNode.id), identities.get(padNode.id)) : '', unresolved: false, recordIds: Object.fromEntries([...resolvedRows].map(([nodeId,row])=>[nodeId,nodeId===steelSample?.node.id?primaryId(row.id):row.id])), values }
    if (!sample) return [reportRow]
    const groupKey = `${primaryId(sample.id)}:${steelProduct ? resolvedRows.get(steelProduct.node.id)?.id ?? 'none' : 'none'}`
    const grouped = bySample.get(groupKey) ?? []
    const previous = grouped.find(row => Object.entries(values).every(([key, cell]) => !tabColumnKeys.has(key) || !cell.value || !row.values[key]?.value || row.values[key].value === cell.value))
    if (!previous) {
      grouped.push(reportRow)
      bySample.set(groupKey, grouped)
      return [reportRow]
    }
    for (const [key, cell] of Object.entries(values)) {
      if (!cell.value) continue
      const existing = previous.values[key]
      if (!existing?.value) {
        previous.values[key] = cell
      }
    }
    return []
  })
  const unlinked = scopes.flatMap(scope => {
    if (!scope.node.parent) return []
    const count = (rows.get(scope.node.id) ?? []).filter(row => !seen.get(scope.node.id)?.has(row.id)).length
    return count ? [{ node: scope.node.name_ru || scope.node.name_en, count }] : []
  })
  return { rows: connectedRows, columns, unlinked }
}
