import { createRequest, readRequest } from '../../src/app/mocks/requests/service'
import { authenticate, allows } from '../../src/app/mocks/personnel/gate'
import { updateMockState } from '../../src/app/mocks/db/repository'
import { readAccessToken } from '../../src/shared/api/session-storage'
import { resolveRequestParties } from '../../src/entities/request/model/parties'
import { isRequestStatus } from '../../src/entities/request/model/status'
import type { RequestRecord } from '../../src/entities/request/model/types'
import type { RequestListItem } from '../../src/entities/request/model/requestApi'
import { catalogData, defaultConfiguration, defaultSettings, runtimeState, type Configuration, type State, type Field, type Edge } from './catalog'
import {cleanResearch,legacyObjectPaths,researchLabel,researchModel} from './research'
import { partyChoices } from './db-choices'

type Values=Record<string,string>
interface Change {at:string;action:string;from:string;to:string;user:string;reason:string}
interface Workflow {org:number;version:number;config:Configuration;stage:string;values:Values;labels:Values;history:Change[]}
export type WorkItem=RequestListItem & {workflow?:Workflow}
interface FileData {name:string;type:string;bytes:Uint8Array}
type Storage=State
const token=()=>readAccessToken('mock')
const fail=(message:string):never=>{throw new Error(message)}
const party=(id:number)=>'org:'+id
const partyId=(s:string)=>Number(s?.split(':')[1])
export const fieldTitle=(c:Configuration,id:string)=>id==='number'?'Номер заявки':id==='status'?'Статус':c.fields.find(f=>f.id===id)?.name??id
export const statusLabel=(r:WorkItem,c:Configuration)=>r.workflow?.config.stages.find(s=>s.id===r.workflow?.stage)?.name??c.stages.find(s=>s.id===r.status)?.name??defaultConfiguration.stages.find(s=>s.id===r.status)?.name??r.status
const priorityNames:Values={low:'Низкий',medium:'Средний',high:'Высокий',critical:'Критический',normal:'Обычный',urgent:'Срочный'}
export function cell(r:WorkItem,id:string,c:Configuration){
 if(id==='number')return r.number
 if(id==='status')return statusLabel(r,c)
 if(id==='customer')return r.customerShortName
 if(id==='lab')return r.executorShortName
 if(r.workflow&&Object.hasOwn(r.workflow.labels,id))return r.workflow.labels[id]
 if(id==='project')return r.title
 if(id==='priority')return priorityNames[r.details?.priority??'']??''
 if(id==='due')return r.details?.plannedCompletion??''
 if(id==='basis')return r.basisDocument?.filename??''
 return ''
}
export async function published(org:number){const s=await runtimeState(org);return s.requestBuilders?.[org]?.settings.live??defaultConfiguration}
function hydrate(s:Storage,org:number,config:Configuration){
 const src=catalogData(s,org)
 const schemas=[{id:'organization',name:'Текущий конструктор БД',graph:src.graph,recordsById:src.recordsById},...config.sources.schemas.filter(g=>g.id!=='organization')]
 const fields=config.fields.map(f=>f.type==='db'&&f.block===1?{...f,paths:legacyObjectPaths(f)}:f)
 return {...config,fields,sources:{...config.sources,dirs:src.dirs,schemas}}
}
function readModel(s:Storage,org:number,id?:string){
 const auth=authenticate(s,token(),org)
 if(!auth.ok)throw Error('Нет доступа к заявкам.')
 const granted=(action:string)=>allows(s,auth.user.id,org,'requests',action)
 if(!granted('read')||(!id&&!granted('create')))throw Error('Недостаточно прав для работы с заявкой.')
 let record:WorkItem|undefined
 if(id){const r=readRequest(s,token(),org,id);if(r.status!==200)throw Error('Заявка недоступна.');record=(r.body as {request:WorkItem}).request}
 const schemaOrg=record?.workflow?.org??record?.filedByOrganizationId??record?.customerOrganizationId??org
 const settings=s.requestBuilders?.[schemaOrg]?.settings??defaultSettings
 let definition=record?.workflow?.config??settings.live
 const stageId=record?.workflow?.stage??record?.status??definition.stages[0].id
 if(!definition.stages.some(st=>st.id===stageId))definition=defaultConfiguration
 const config=hydrate(s,schemaOrg,definition)
 const stage=config.stages.find(st=>st.id===stageId)!
 const orgs=s.organizations.filter(o=>o.corporationId===s.corporation.id)
 const customer=record?.customerOrganizationId??org
 const lab=record?.executorOrganizationId??(orgs.find(o=>o.id===org&&o.kind==='laboratory')??orgs.find(o=>o.kind==='laboratory'))?.id
 const values:Values={...(record?.workflow?.values??{}),customer:party(customer),lab:lab?party(lab):''}
 if(!record?.workflow&&record){for(const f of config.fields){if(f.id in values)continue;const text=cell(record,f.id,config);if(text){values[f.id]=f.type==='list'?config.sources.dirs.find(d=>d.id===f.source)?.rows.find(r=>r.values[f.column??'title']===text)?.id??'':text}}}
 const isFiler=stage===config.stages[0]&&(record?.filedByOrganizationId??org)===org
 const isSide=(role:string)=>role==='lab'?org===lab:org===customer||isFiler
 const editable=isSide(stage.owner)&&!stage.end&&(record?granted('update'):granted('create'))
 const permission=(e:Edge)=>e.to==='withdrawn'?'cancel':e.to==='rejected'?'reject':stage.id==='program_approval'?'approve_program':e.to==='program_approval'?'manage_program':e.role==='lab'?'accept':'send'
 const edges=stage.edges.filter(e=>isSide(e.role)&&granted(permission(e)))
 return {record,org,orgs:orgs.map(({id,kind,shortName})=>({id,kind,shortName})),stage,edges,editable,config,definition,values,version:record?.workflow?.version??(definition===defaultConfiguration?1:settings.version),schemaOrg,user:auth.user.id,files:s.requestWorkflowFiles?.[id??'']??{},basis:id?s.requestBasisFiles?.find(b=>b.requestId===id&&b.id===record?.basisDocument?.id):undefined}
}
export type Model=ReturnType<typeof readModel>
export async function loadCard(org:number,id?:string){return readModel(await runtimeState(org),org,id)}
export function choices(m:Model,f:Field,values:Values){
 if(f.id==='customer'||f.id==='lab')return partyChoices(m.org,m.orgs,m.record,values,f.id)
 return (m.config.sources.dirs.find(d=>d.id===f.source)?.rows??[]).map(r=>({key:r.id,label:r.values[f.column??'title']??''}))
}
export function writable(m:Model,f:Field){return m.editable&&['edit','required'].includes(m.stage.modes[f.id])&&(!['customer','lab'].includes(f.id)||!m.record||m.stage.id==='draft')}
export interface Command {id?:string;revision:number;version:number;values:Values;files:Record<string,FileData>;edge?:string;reason:string}
export async function writeCard(org:number,cmd:Command){
 let resultId=''
 await updateMockState(input=>{
  let s=input as Storage
  const m=readModel(s,org,cmd.id),old=m.record
  if(m.version!==cmd.version||(old?.revision??0)!==cmd.revision)fail('Заявка или маршрут изменились. Обновите карточку.')
  const edge=m.edges.find(e=>e.id===cmd.edge)
  if(cmd.edge?!edge:!m.editable)fail('Действие недоступно на этом этапе.')
  if(edge?.reason&&!cmd.reason.trim())fail('Укажите причину перехода.')
  const values={...m.values},labels={...old?.workflow?.labels}
  for(const f of m.config.fields)if(writable(m,f)&&f.id in cmd.values)values[f.id]=cmd.values[f.id]
  for(const f of m.config.fields){
   const v=values[f.id]??''
   if(edge?.checkFields&&m.stage.modes[f.id]==='required'&&!v.trim())fail('Заполните поле «'+f.name+'».')
   const changed=v!==(m.values[f.id]??'')
   if(f.type==='db'){
    const model=researchModel(m.config,m.stage,values,f)
    const canonical=cleanResearch(model,f.block,v)
    const objectsChanged=f.block===2&&m.config.fields.some(o=>o.block===1&&o.type==='db'&&values[o.id]!==m.values[o.id])
    if(v!==canonical&&(changed||!old||edge?.checkFields&&m.stage.modes[f.id]==='required'))fail('Обновите выбор в поле «'+f.name+'».')
    if(objectsChanged)values[f.id]=canonical
    labels[f.id]=canonical===values[f.id]?researchLabel(model,f.block,canonical):labels[f.id]??v
   }else if(f.type==='list'){
    const choice=choices(m,f,values).find(o=>o.key===v)
    if(v&&!choice&&(changed||!old))fail('Выберите доступное значение поля «'+f.name+'».')
    labels[f.id]=choice?.label??(v?labels[f.id]??v:'')
   }else{
    if(v&&f.type==='number'&&!Number.isFinite(Number(v)))fail('Введите число в поле «'+f.name+'».')
    if(v&&f.type==='file'&&changed&&cmd.files[f.id]?.name!==v)fail('Приложите файл «'+f.name+'».')
    labels[f.id]=v
   }
  }
  const customer=partyId(values.customer),lab=partyId(values.lab)
  const parties=resolveRequestParties(m.orgs.find(o=>o.id===org)!,m.orgs.find(o=>o.id===lab)??null,m.orgs.find(o=>o.id===customer)??null)
  if(!parties.ok)fail('Проверьте выбор заказчика и лаборатории.')
  let base:RequestRecord
  if(old){base=s.requests!.find(r=>r.id===old.id)!}else{
   const r=createRequest(s,token(),{organizationId:org,customerOrganizationId:customer,executorOrganizationId:lab,title:values.project?.trim()||'Новая заявка'})
   if(r.status!==201)fail('Не удалось сохранить заявку. Проверьте стороны и название проекта.')
   s=r.state;base=s.requests!.at(-1)!
  }
  const at=new Date().toISOString(),nextStage=edge?m.config.stages.find(st=>st.id===edge.to)!:m.stage
  const history=[...(old?.workflow?.history??[])]
  if(edge||!old)history.push({at,action:edge?.name??'Заявка создана',from:edge?m.stage.name:'',to:nextStage.name,user:s.users.find(u=>u.id===m.user)?.email??String(m.user),reason:edge?.reason?cmd.reason.trim():''})
  const config={...m.definition,sources:{...m.definition.sources,attrs:[],dirs:[],schemas:m.definition.sources.schemas.map(({recordsById:_,...rest})=>rest)}}
  const workflow:Workflow={org:m.schemaOrg,version:m.version,config,stage:nextStage.id,values,labels,history}
  const status:RequestRecord['status']=isRequestStatus(nextStage.id)?nextStage.id:nextStage.end?'approved':'in_review'
  const saved={...base,title:values.project?.trim()||base.title,customerOrganizationId:customer,executorOrganizationId:lab,updatedAt:at,revision:old?old.revision+1:1,status,workflow,...(edge&&m.stage.id==='draft'&&!base.sentAt?{sentAt:at,sentByUserId:m.user}:{})}
  const files={...m.files};for(const [id,file] of Object.entries(cmd.files)){
   const f=m.config.fields.find(f=>f.id===id)
   if(!f||f.type!=='file'||!writable(m,f)||file.name!==values[id]||file.bytes.length>2*1024*1024)fail('Недопустимое вложение.')
   files[id]=file
  }
  resultId=base.id
  return {...s,requests:s.requests!.map(r=>r.id===resultId?saved:r),requestWorkflowFiles:{...s.requestWorkflowFiles,[resultId]:files}}
 })
 return resultId
}
