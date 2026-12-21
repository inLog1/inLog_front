import type { MockState } from '../../src/app/mocks/db/types'
import type { CatalogAttributeType, DirectoryDefinition, DirectoryField } from '../../src/entities/personnel/model/types'
import type { DirectoryDetailResponse } from '../../src/entities/personnel/model/personnelApi'
import { readAccessToken } from '../../src/shared/api/session-storage'
import { readDirectory } from '../../src/app/mocks/personnel/directories'
import { allows, authenticate, canManageOrganizationStructure } from '../../src/app/mocks/personnel/gate'
import { ensureOrganizationWorkspace } from '../../src/app/mocks/personnel/workspace'
import {parentReferenceNames} from '../relation-field'
import {linkedId} from '../record-links'
import {constructorFieldLabel} from '../constructor-dictionaries'
import defaultSchema from './default.json'
import { readMockState, updateMockState } from '../../src/app/mocks/db/repository'
import { personnelAttributes } from '../../src/entities/personnel/model/personnel-attributes'

export interface Edge {id:string;name:string;to:string;role:string;reason:boolean;checkFields:boolean}
export interface Stage {id:string;name:string;owner:string;end:boolean;modes:Record<string,string>;edges:Edge[]}
interface Attribute {id:string;name:string;type:CatalogAttributeType;used:boolean;group:string}
export interface Directory {id:string;name:string;used:boolean;columns:{id:string;name:string}[];rows:{id:string;values:Record<string,string>}[]}
interface Sources {attrs:Attribute[];dirs:Directory[]}
export interface Field {id:string;name:string;type:string;source?:string;column?:string;block:number;paths?:string[][];schema?:string}
export interface Schema {recordsById?:Record<number,{id:number;entity:string;label:string;links:number[]}>;id:string;name:string;graph:{id:string;name:string;kind:string;owner:string;from:string[]}[]}
export interface Configuration { stages:Stage[]; fields:Field[]; columns:string[]; sources:Sources & {schemas:Schema[]} }
export const defaultConfiguration=defaultSchema as Configuration
export const defaultSettings:Settings={version:1,draft:defaultConfiguration,live:defaultConfiguration}
export interface Settings {draft:Configuration;live:Configuration;version:number}
export type State=MockState & {requestBuilders?:Record<number,{revision:number;settings:Settings}>}
const groupKey='request-form-attributes'
const prefix='request-source-'
const token=()=>readAccessToken('mock')
function requireOwner(state:MockState,org:number){
 const who=authenticate(state,token(),org)
 if(!who.ok||!canManageOrganizationStructure(state,who.user.id))throw Error('Настраивать заявки может суперадминистратор организации.')
}
function definition(org:number,key:string,title:string,columns:{id:string;name:string;type?:CatalogAttributeType}[]):DirectoryDefinition {
 const id='dir:'+org+':'+key
 return {id,organizationId:org,key,title,description:'',revision:1,source:{type:'manual'},sections:['test-requests'],archived:false,fields:columns.map(c=>({id:id+':'+c.id,key:c.id,label:c.name,type:c.type??'text',required:false,archived:false}))}
}
function createList(state:State,org:number,d:Directory){
 const dir=definition(org,prefix+d.id,d.name,d.columns)
 state.directoryDefinitions.push(dir)
 for(const row of d.rows)state.directoryEntries.push({id:dir.id+':record:'+row.id,organizationId:org,directoryId:dir.id,revision:1,archived:false,values:Object.fromEntries(dir.fields.map(f=>[f.id,row.values[f.key]??'']))})
}
function seed(input:MockState,org:number):State{
 const state=ensureOrganizationWorkspace(input,org) as State
 if(state.directoryDefinitions.some(d=>d.organizationId===org&&d.key===groupKey))return state
 const attrs=[['project','Название проекта','text'],['qty','Количество образцов','number'],['due','Плановая дата','date'],['basis','Документ-основание','file']]
 const group=definition(org,groupKey,'Заявки',attrs.map(([id,name,type])=>({id:'req-'+id,name,type:type as CatalogAttributeType})))
 const next={...state,directoryDefinitions:[...state.directoryDefinitions,group],directoryEntries:[...state.directoryEntries]}
 const starter=[['customer','Заказчики',['Севергеология','Южнефтепроект']],['lab','Лаборатории',['Лаборатория кернохранилища']],['priority','Приоритеты',['Низкий','Средний','Высокий','Критический']],['contracts','Договоры',['Лабораторные исследования','Опытная партия']]] as const
 for(const [id,name,values] of starter){
  if(next.directoryDefinitions.some(d=>d.organizationId===org&&d.key===prefix+id))continue
  const columns=[{id:'title',name:'Название'}];if(id==='contracts')columns.push({id:'code',name:'Номер договора'})
  createList(next,org,{id,name,used:true,columns,rows:values.map((v,i)=>({id:'r'+i,values:id==='contracts'?{title:v,code:['Д-17/26','Д-42/26'][i]}:{title:v} as Record<string,string>}))})
 }
 return next
}
export async function openBuilder(org:number){
 const state=await updateMockState(s=>{requireOwner(s,org);return seed(s,org)}) as State
 return catalogData(state,org)
}
export async function runtimeState(org:number):Promise<State>{
 const result=await readMockState();if(!result.ok)throw Error('Хранилище демо недоступно.')
 const user=authenticate(result.state,token(),org);if(!user.ok||!allows(result.state,user.user.id,org,'requests','read'))throw Error('Нет доступа к заявкам.')
 if(result.state.directoryDefinitions.some(d=>d.organizationId===org&&d.key===groupKey))return result.state as State
 return await updateMockState(s=>seed(s,org)) as State
}
export function catalogData(state:State,org:number){
 const dirs:Directory[]=[],attrs:Attribute[]=[]
 const addAttr=(id:string,name:string,type:string,group:string)=>{if(['number','text','date','file'].includes(type))attrs.push({id,name,type:type as CatalogAttributeType,group,used:group==='Заявки'})}
 for(const d of state.directoryDefinitions.filter(d=>d.organizationId===org&&!d.archived)){
  if(d.key===groupKey){for(const f of d.fields.filter(f=>!f.archived))addAttr(f.key,f.label,f.type,'Заявки');continue}
  const result=readDirectory(state,token(),org,d.id);if(result.status!==200)continue
  const detail=result.body as DirectoryDetailResponse,fields=d.fields.filter(f=>!f.archived)
  if(!fields.length)continue
  const own=d.key.startsWith(prefix),id=own?d.key.slice(prefix.length):d.id
  dirs.push({id,name:d.title,used:!!d.sections?.includes('test-requests'),columns:fields.map(f=>({id:f.key,name:f.label})),rows:detail.records.filter(r=>!r.archived).map(r=>({id:r.id,values:Object.fromEntries(fields.map((f,i)=>[f.key,r.valueLabels?.[f.id]??r.values?.[f.id]??(i===0?r.label:'')]))}))})
  if(fields.length>1)for(const f of fields)addAttr(f.id,f.label,f.type,d.title)
 }
 const cfg=state.personnelConfigs.find(c=>c.organizationId===org);if(cfg)for(const f of personnelAttributes(cfg))addAttr(f.id,f.label,f.type,'Персонал')
 const seen=new Set<string>()
 for(const f of state.constructorFields.filter(f=>f.organizationId===org)){const type=({string:'text',integer:'number',decimal:'number',date:'date',file:'file'} as Record<string,string>)[f.type];const key=f.nameRu+'|'+type;if(type&&!seen.has(key)){addAttr('db-field:'+f.id,f.nameRu,type,'Конструктор БД');seen.add(key)}}
 const nodes=state.constructorNodes.filter(n=>n.organizationId===org),tabs=state.constructorTabs.filter(t=>t.organizationId===org)
 const graph=[...nodes.filter(n=>!tabs.some(t=>t.nodeId===n.parentId&&t.nameRu===n.nameRu)).map(n=>({id:'n'+n.id,name:n.nameRu,kind:'node',owner:n.parentId?'n'+n.parentId:'',from:[...new Set([...n.relatedNodeIds,...(n.parentId?[n.parentId]:[])])].map(id=>'n'+id)})),...tabs.map(t=>({id:'t'+t.id,name:t.nameRu,kind:'tab',owner:'n'+t.nodeId,from:t.relatedTabIds.length?t.relatedTabIds.map(id=>'t'+id):['n'+t.nodeId]}))]
 const recordsById:NonNullable<Schema['recordsById']>={}
 const orgFields=state.constructorFields.filter(f=>f.organizationId===org)
 const orgRows=state.constructorRecords.filter(r=>r.organizationId===org)
 const rowIds=new Set(orgRows.map(r=>r.id)),fieldsById=new Map(orgFields.map(f=>[f.id,f]))
 const ids=new Map<string,number|null>()
 for(const r of orgRows.filter(r=>r.tabId==null)){
  const id=r.values.find(v=>fieldsById.get(v.fieldId)?.nameEn==='Identifier')?.value
  if(id){const key=r.nodeId+'/'+id;ids.set(key,ids.has(key)?null:r.id)}
 }
 const referenceTargets=new Map<number,number>()
 for(const f of orgFields){
  const configured=(f as typeof f & {demoRelationTargetId?:number}).demoRelationTargetId
  if(configured){referenceTargets.set(f.id,configured);continue}
  const owner=nodes.find(n=>n.id===f.nodeId)
  const parents=nodes.filter(n=>(owner?.relatedNodeIds.includes(n.id)||owner?.parentId===n.id)&&parentReferenceNames({name_en:n.nameEn,name_ru:n.nameRu})?.includes(f.nameEn.toLowerCase()))
  if(parents.length===1)referenceTargets.set(f.id,parents[0].id)
 }
 for(const r of orgRows){
  const node=nodes.find(n=>n.id===r.nodeId),alias=node&&tabs.find(t=>t.nodeId===node.parentId&&t.nameRu===node.nameRu)
  const display=r.values.find(v=>v.value&&['Description','Name','Sample type','Fluid type'].includes(fieldsById.get(v.fieldId)?.nameEn??''))
   ??r.values.find(v=>v.value&&!v.value.startsWith('@record:')&&fieldsById.get(v.fieldId)?.type==='string'&&fieldsById.get(v.fieldId)?.nameEn!=='Identifier'&&!referenceTargets.has(v.fieldId))
  const caption=display?constructorFieldLabel(state,fieldsById.get(display.fieldId),display.value):''
  const links=r.values.map(v=>linkedId(v.value)??ids.get(referenceTargets.get(v.fieldId)+'/'+v.value)).filter((id):id is number=>typeof id==='number'&&rowIds.has(id))
  recordsById[r.id]={id:r.id,entity:r.tabId?'t'+r.tabId:alias?'t'+alias.id:'n'+r.nodeId,label:caption||((node?.nameRu??'Запись')+' №'+r.id),links:[...new Set(links)]}
 }
 const saved=state.requestBuilders?.[org]
 return {org,name:state.organizations.find(o=>o.id===org)?.shortName??String(org),revision:saved?.revision??0,settings:saved?.settings??defaultSettings,dirs,attrs,graph,recordsById,orgs:state.organizations.filter(o=>o.corporationId===state.corporation.id).map(({id,kind,shortName})=>({id,kind,shortName}))}
}
export async function saveBuilder(org:number,settings:Settings,revision:number,baseline:Sources){
 const state=await updateMockState(input=>{
  requireOwner(input,org)
  const old=input as State
  if((old.requestBuilders?.[org]?.revision??0)!==revision)throw Error('Настройки изменились в другой вкладке. Откройте конструктор повторно.')
  const next={...old,directoryDefinitions:[...old.directoryDefinitions],directoryEntries:[...old.directoryEntries]}
  const group=next.directoryDefinitions.find(d=>d.organizationId===org&&d.key===groupKey)!
  const extra:DirectoryField[]=[]
  for(const a of settings.draft.sources.attrs.filter(a=>a.used&&!baseline.attrs.some(b=>b.id===a.id))){
   if(group.fields.some(f=>f.key===a.id))continue
   extra.push({id:group.id+':'+a.id,key:a.id,label:a.name,type:a.type,required:false,archived:false})
  }
  if(extra.length)next.directoryDefinitions=next.directoryDefinitions.map(d=>d===group?{...d,revision:d.revision+1,fields:[...d.fields,...extra]}:d)
  for(const d of settings.draft.sources.dirs.filter(d=>d.used)){
   if(baseline.dirs.some(b=>b.id===d.id&&b.used))continue
   const present=next.directoryDefinitions.find(x=>x.organizationId===org&&(x.id===d.id||x.key===prefix+d.id))
   if(present){if(!present.sections?.includes('test-requests'))next.directoryDefinitions=next.directoryDefinitions.map(x=>x===present?{...x,revision:x.revision+1,sections:[...(x.sections??[]),'test-requests']}:x)}
   else if(!baseline.dirs.some(b=>b.id===d.id))createList(next,org,d)
  }
  // Organization reference data is loaded from the catalog each time the editor opens.
  const compact=(config:Configuration)=>({...config,sources:{...config.sources,attrs:[],dirs:[],schemas:config.sources.schemas.map(({recordsById:_,...schema})=>schema)}})
  const stored={...settings,draft:compact(settings.draft),live:compact(settings.live)}
  return {...next,requestBuilders:{...old.requestBuilders,[org]:{revision:revision+1,settings:stored}}}
 }) as State
 return state.requestBuilders![org].revision
}
