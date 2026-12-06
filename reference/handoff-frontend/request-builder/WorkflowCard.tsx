import {useEffect,useRef,useState} from 'react'
import {useNavigate,useParams,useSearchParams} from 'react-router-dom'
import {useDispatch} from 'react-redux'
import {ArrowLeft,Download} from 'lucide-react'
import {requestApi,useGetRequestCatalogQuery} from '../../src/entities/request/model/requestApi'
import {RequestsBoundary} from '../../src/pages/app/requests/ui/RequestsBoundary'
import {RequestStatusBadge} from '../../src/pages/app/requests/ui/RequestStatusBadge'
import {RequestHistoryCard,RequestFactsCard,RequestObjectsCard,RequestNeedsCard,RequestProgramCard} from '../../src/pages/app/requests/ui/RequestDetailCards'
import {Button} from '../../src/shared/ui/button'
import {Card} from '../../src/shared/ui/card'
import {Input} from '../../src/shared/ui/input'
import {Textarea} from '../../src/shared/ui/textarea'
import {PageState,WorkPage} from '../../src/shared/ui/page'
import {useUnsavedSource} from '../../src/shared/session/unsaved-work'
import {choices,loadCard,writable,writeCard,type Command,type Model} from './workflow'
import {ResearchField} from './ResearchField'
import {cleanResearch,researchModel} from './research'
import type {Field} from './catalog'

const blocks=['Общие сведения','Объекты исследования','Программа исследований','Документ-основание']
export function WorkflowPage(){
 const {requestId}=useParams(),[params]=useSearchParams()
 const org=Number(params.get('org'))
 return <RequestsBoundary><CardLoader key={org+':'+(requestId??'new')} org={org} id={requestId}/></RequestsBoundary>
}
function CardLoader({org,id}:{org:number;id?:string}){
 const [model,setModel]=useState<Model>(),[error,setError]=useState(''),[tick,setTick]=useState(0)
 useEffect(()=>{let active=true;setError('');loadCard(org,id).then(m=>{if(active)setModel(m)}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[org,id,tick])
 if(error)return <PageState kind="error" description={error} action={<Button onClick={()=>setTick(x=>x+1)}>Обновить</Button>}/>
 if(!model)return <PageState kind="loading" description="Загрузка заявки…"/>
 return <Form key={(model.record?.id??'new')+':'+(model.record?.revision??0)} model={model} refresh={()=>setTick(x=>x+1)}/>
}
function Form({model:m,refresh}:{model:Model;refresh:()=>void}){
 const navigate=useNavigate(),dispatch=useDispatch(),busy=useRef(false)
 const [values,setValues]=useState(m.values),[uploads,setUploads]=useState<Command['files']>({}),[reason,setReason]=useState(''),[error,setError]=useState(''),[saving,setSaving]=useState(false)
 const legacy=useGetRequestCatalogQuery({organizationId:m.org},{skip:!m.record?.details})
 const record=m.record,org=m.org,list='/requests?org='+org
 const unsaved=JSON.stringify(values)!==JSON.stringify(m.values)||!!reason||Object.keys(uploads).length>0
 useUnsavedSource('requests:workflow',unsaved&&!saving)
 function change(f:Field,v:string){setError('');const next={...values,[f.id]:v}
  if(f.id==='customer'&&!choices(m,m.config.fields.find(x=>x.id==='lab')!,next).some(x=>x.key===next.lab))next.lab='org:'+org
  if(f.type==='db'&&f.block===1)for(const p of m.config.fields.filter(p=>p.block===2&&p.type==='db'))next[p.id]=cleanResearch(researchModel(m.config,m.stage,next,p),2,next[p.id])
  setValues(next)
 }
 async function submit(edge?:string){
  if(busy.current)return;busy.current=true;setSaving(true);setError('')
  try{const id=await writeCard(org,{id:record?.id,revision:record?.revision??0,version:m.version,values,files:uploads,edge,reason})
   dispatch(requestApi.util.invalidateTags(['Requests',{type:'Personnel',id:'overview'}]))
   if(record){setReason('');refresh()}else navigate('/requests/'+id+'?org='+org,{replace:true})
  }catch(e){setError(e instanceof Error?e.message:'Не удалось сохранить заявку.')}finally{busy.current=false;setSaving(false)}
 }
 function download(f:Field){const attachment=uploads[f.id]??m.files[f.id];const file=attachment??(f.id==='basis'?m.basis:undefined);if(!file)return
 const url=URL.createObjectURL(new Blob([new Uint8Array(file.bytes)],{type:attachment?.type??m.basis?.mimeType??'application/octet-stream'}));const a=document.createElement('a');a.href=url;a.download=values[f.id];a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
 function control(f:Field){
  const can=writable(m,f)&&!saving,v=values[f.id]??'',id='field-'+f.id
  if(f.type==='db')return <ResearchField model={researchModel(m.config,m.stage,values,f)} block={f.block} value={v} disabled={!can} onChange={v=>change(f,v)} label={record?.workflow?.labels[f.id]}/>
  if(f.type==='list'){
   const options=choices(m,f,values)
   return <select id={id} className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm disabled:opacity-70" value={v} disabled={!can} onChange={e=>change(f,e.target.value)}><option value="">Не выбрано</option>{v&&!options.some(o=>o.key===v)&&<option value={v}>{record?.workflow?.labels[f.id]??v}</option>}{options.map(o=><option key={o.key} value={o.key}>{o.label}</option>)}</select>
  }
  if(f.type==='file')return <div>{v&&<Button type="button" variant="ghost" size="sm" onClick={()=>download(f)}><Download/>{v}</Button>}{can&&<Input id={id} type="file" onChange={async e=>{const file=e.target.files?.[0];if(!file)return;if(file.size>2097152){setError('Максимальный размер файла — 2 МБ.');return}try{const bytes=new Uint8Array(await file.arrayBuffer());setUploads(old=>({...old,[f.id]:{name:file.name,type:file.type,bytes}}));setValues(old=>({...old,[f.id]:file.name}));setError('')}catch{setError('Не удалось прочитать файл.')}}}/>}</div>
  return <Input id={id} type={['date','number'].includes(f.type)?f.type:'text'} step={f.type==='number'?'any':undefined} value={v} disabled={!can} onChange={e=>change(f,e.target.value)}/>
 }
 return <WorkPage><div className="flex flex-wrap items-center justify-between gap-3"><div><Button variant="ghost" size="sm" onClick={()=>{if(!unsaved||window.confirm('Выйти без сохранения изменений?'))navigate(list)}}><ArrowLeft/>К заявкам</Button><h1 className="mt-2 text-2xl font-semibold">{record?'Заявка '+record.number:'Новая заявка'}</h1></div><div className="text-right"><span className="rounded-full bg-primary/10 px-3 py-1 text-sm text-primary">{m.stage.name}</span><p className="mt-1 text-xs text-muted-foreground">Маршрут · версия {m.version}</p></div></div>
 <div className={record?'grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_26rem] xl:grid-cols-[minmax(0,1fr)_32rem]':undefined}>
 <div className="min-w-0 space-y-4">
 {blocks.map((b,i)=>{const fs=m.config.fields.filter(f=>f.block===i&&m.stage.modes[f.id]&&m.stage.modes[f.id]!=='hidden');return fs.length>0&&<Card key={i} className="p-4 sm:p-5"><h2 className="mb-3 font-semibold">{b}</h2><div className="grid gap-4 sm:grid-cols-2">{fs.map(f=><div key={f.id} className={f.type==='db'?'min-w-0 sm:col-span-2':'min-w-0'}><label className="mb-1.5 block text-sm font-medium" htmlFor={'field-'+f.id}>{f.name}{m.stage.modes[f.id]==='required'?' *':''}</label>{control(f)}</div>)}</div></Card>})}
 <Card className="space-y-3 p-4">{m.edges.some(e=>e.reason)&&<label className="block text-sm font-medium">Причина решения<Textarea maxLength={1000} value={reason} onChange={e=>setReason(e.target.value)}/></label>}{error&&<p role="alert" className="text-sm text-destructive">{error}</p>}<div className="flex flex-wrap gap-2">{m.editable&&<Button variant="outline" disabled={saving} onClick={()=>submit()}>{record?'Сохранить изменения':'Сохранить черновик'}</Button>}{m.edges.map((e,i)=><Button key={e.id} variant={i?'outline':'default'} disabled={saving} onClick={()=>submit(e.id)}>{e.name}</Button>)}{!m.editable&&!m.edges.length&&<span className="text-sm text-muted-foreground">{m.stage.end?'Маршрут завершён':'Ожидается действие другой стороны'}</span>}</div></Card>
 {record?.details&&<details className="rounded-lg border bg-card p-4"><summary className="cursor-pointer font-medium">Исходные сведения и программа заявки</summary><div className="mt-3 space-y-3"><RequestObjectsCard request={record} catalog={legacy.data} dash="—"/><RequestNeedsCard request={record} organizationId={org} catalog={legacy.data} dash="—"/><RequestProgramCard request={record} organizationId={org} catalog={legacy.data} dash="—"/></div></details>}
 </div>
 {record&&<aside aria-label="Сведения и история заявки" className="min-w-0 space-y-4">
  <RequestFactsCard request={record} dash="—" workflow={record.workflow && {
   status:<RequestStatusBadge status={record.status} label={m.stage.name}/>,
   priority:record.workflow.labels.priority,
   due:record.workflow.values.due,
  }}/>
  <RequestHistoryCard request={record} dash="—" changes={record.workflow?.history}/>
 </aside>}
 </div>
 </WorkPage>
}
