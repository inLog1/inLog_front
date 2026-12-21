import {useEffect,useState} from 'react'
import {defaultConfiguration,type Configuration} from './catalog'
import {published,cell,type WorkItem} from './workflow'
import {TableCell} from '../../src/shared/ui/table'
export function usePublishedRegistry(org:number){
 const [config,setConfig]=useState(defaultConfiguration)
 useEffect(()=>{let active=true;const refresh=()=>{published(org).then(c=>{if(active)setConfig(c)}).catch(()=>{})};refresh();window.addEventListener('request-workflow-updated',refresh);return()=>{active=false;window.removeEventListener('request-workflow-updated',refresh)}},[org])
 return config
}
export function RegistryCells({record,config,open}:{record:WorkItem;config:Configuration;open:()=>void}){
 return <>{config.columns.map(id=><TableCell key={id} className="max-w-xs truncate px-4">{id==='number'?<button className="font-medium hover:underline" onClick={open}>{record.number}</button>:id==='status'?<span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">{cell(record,id,config)}</span>:cell(record,id,config)||'—'}</TableCell>)}</>
}
type Filters=Record<'status'|'priority'|'customer'|'executor',string>
export function registryFilter(rows:WorkItem[],c:Configuration,filters:Filters){
 const dims=Object.keys(filters) as (keyof Filters)[]
 const value=(r:WorkItem,k:keyof Filters)=>k==='status'?r.workflow?.stage??r.status:k==='priority'?cell(r,k,c)||'empty':String(k==='customer'?r.customerOrganizationId:r.executorOrganizationId)
 const matches=(r:WorkItem,skip?:keyof Filters)=>dims.every(k=>k===skip||filters[k]==='all'||value(r,k)===filters[k])
 const options=(k:keyof Filters)=>{const available=rows.filter(r=>matches(r,k)),map=new Map<string,{value:string;label:string;count:number}>()
  for(const r of available){const v=value(r,k),label=cell(r,k==='executor'?'lab':k,c)||'Не указан';const row=map.get(v);if(row)row.count++;else map.set(v,{value:v,label,count:1})}
  const selected=filters[k];if(selected!=='all'&&!map.has(selected))map.set(selected,{value:selected,label:rows.find(r=>value(r,k)===selected)?cell(rows.find(r=>value(r,k)===selected)!,k==='executor'?'lab':k,c):selected,count:0})
  return [{value:'all',label:'Все',count:available.length},...map.values()]
 }
 return {rows:rows.filter(r=>matches(r)).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)),choices:{status:options('status'),priority:options('priority'),customer:options('customer'),executor:options('executor')}}
}
