
import type {AdminPanelGroup,AdminPanelNodeTab,AdminPanelReportTable} from '../../../../entities/admin/model/types'
import {displayLabel,type Scope} from './connected-report-model'
import {linkedId} from './record-links'

type TabRows = {tab:AdminPanelNodeTab;source?:AdminPanelGroup;fields:AdminPanelGroup[];data:AdminPanelReportTable;count:number}
export function connectSteelReportTabs(scopes:Scope[], entries:TabRows[]) {
  const byTab=new Map(entries.map(entry=>[entry.tab.id,entry]))
  const baseRows = new Map(scopes.map(scope => [scope.node.id, scope.fields.filter(field => !field.structure_element && field.demo_relation_target_id != null).flatMap(field =>
    (scope.data[displayLabel(field)] ?? []).flatMap(cell => {
      const target = linkedId(cell.value)
      return target == null ? [] : [{ id: cell.id, targetNodeId: field.demo_relation_target_id!, target }]
    }))]))
  const groupedIds=new Map<string,number>()
  let nextGroupedId=-1
  const sourceFor=(entry:TabRows,recordId:number,seen=new Set<number>()):{nodeId:number;recordId:number}|null=>{
    if(entry.tab.id == null || seen.has(entry.tab.id)||!entry.source?.demo_relation_target_id)return null
    seen.add(entry.tab.id)
    const reference=(entry.data[displayLabel(entry.source)]??[]).find(row=>row.id===recordId)
    const id=linkedId(reference?.value??'')
    if(id==null)return null
    const tabId=entry.source.demo_relation_target_tab_id
    if(tabId){
      const upstream=byTab.get(tabId)
      return upstream?sourceFor(upstream,id,seen):null
    }
    return {nodeId:entry.source.demo_relation_target_id,recordId:id}
  }
  for(const entry of entries){
    const {source,tab,fields,data}=entry
    const scope=scopes.find(item=>item.node.id===tab.group)
    if(!source||!scope)continue
    const recordIds=new Set(Object.values(data).flatMap(rows=>rows.map(row=>row.id)))
    const resolved=[...recordIds].map(id=>({id,target:sourceFor(entry,id)})).filter((item):item is {id:number;target:{nodeId:number;recordId:number}}=>item.target!=null)
    const parent=scopes.find(item=>item.node.id===source.demo_relation_target_id && !source.demo_relation_target_tab_id)
      ?? scopes.find(item=>item.node.id===resolved[0]?.target.nodeId)
    if(!parent)continue
    const parentIds=new Set(Object.values(parent.data).flatMap(rows=>rows.map(row=>row.id)))
    const matched=resolved.filter(item=>item.target.nodeId===parent.node.id&&parentIds.has(item.target.recordId))
    const valid=new Set(matched.map(item=>item.id))
    const columnMode=scope.node.demo_report_tab_mode!=='paths'
    const grouped=columnMode&&entries.filter(item=>item.tab.group===tab.group&&item.source).length>1
    const duplicates=new Set<number>()
    const counts=new Map<number,number>()
    for(const item of matched)counts.set(item.target.recordId,(counts.get(item.target.recordId)??0)+1)
    for(const [id,count] of counts)if(count>1)duplicates.add(id)
    const outputId=(item:typeof matched[number])=>{
      if(columnMode&&!duplicates.has(item.target.recordId)) {
        const own = (baseRows.get(tab.group) ?? []).filter(row => row.targetNodeId === item.target.nodeId && row.target === item.target.recordId)
        if(own.length===1)return own[0].id
      }
      if(!grouped||duplicates.has(item.target.recordId))return item.id
      const key=`${tab.group}:${item.target.nodeId}:${item.target.recordId}`
      if(!groupedIds.has(key))groupedIds.set(key,nextGroupedId--)
      return groupedIds.get(key)!
    }
    const mapped=new Map(matched.map(item=>[item.id,outputId(item)]))
    const references=matched.map(item=>({id:outputId(item),value:`@record:${item.target.recordId}`,type:'integer'}))
    entry.count-=valid.size
    const existing=scope.fields.find(field=>!field.structure_element&&field.demo_relation_target_id===parent.node.id)
    const relation=existing??{...source,structure_element:0,demo_relation_target_id:parent.node.id,demo_relation_target_tab_id:null,name_en:`Tab link ${tab.id}`,name_ru:'Связь с записью'}
    if(!existing)scope.fields.push(relation)
    const key=displayLabel(relation)
    scope.data[key]=[...(scope.data[key]??[]),...references]
    for(const field of fields){
      scope.fields.push(field)
      scope.data['#tab-'+field.id]=(data[displayLabel(field)]??[]).filter(row=>valid.has(row.id)).map(row=>({...row,id:mapped.get(row.id)??row.id}))
    }
  }
}

