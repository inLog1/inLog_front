import { useEffect, useRef, useState } from 'react'
import { useDispatch } from 'react-redux'
import { useNavigate } from 'react-router-dom'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../src/shared/ui/dialog'
import researchCode from './research.js?raw'
import pickerCode from './research-picker.js?raw'
import researchStyles from './research.css?raw'
import choiceCode from './db-choices.js?raw'
import { personnelApi } from '../../src/entities/personnel/model/personnelApi'
import { routes } from '../../src/shared/lib/routes'
import { openBuilder, saveBuilder, type Settings, type Stage } from './catalog'
import { WorkflowDiagram } from './WorkflowDiagram'
import editor from './editor.html?raw'

export function RequestBuilder({organizationId,onClose}:{organizationId:number;onClose:()=>void}){
 const [navHeight,setNavHeight]=useState(140)
 const [html,setHtml]=useState(''),[error,setError]=useState(''),[stages,setStages]=useState<Stage[]|null>(null)
 const frame=useRef<HTMLIFrameElement>(null),queue=useRef<Promise<void>>(Promise.resolve())
 const navigate=useNavigate(),dispatch=useDispatch()
 useEffect(()=>{
  let mounted=true
  function sendTheme(){const css=getComputedStyle(document.documentElement),theme=Object.fromEntries(['background','foreground','card','primary','primary-foreground','muted','muted-foreground','border','accent','destructive','ring'].map(k=>[k,css.getPropertyValue('--'+k).trim()]));send({type:'theme',theme,font:getComputedStyle(document.body).fontFamily})}
  const observer=new MutationObserver(sendTheme);observer.observe(document.documentElement,{attributes:true,attributeFilter:['class','data-theme','style']})
  const init=openBuilder(organizationId)
  let revision=0
  const send=(message:object)=>frame.current?.contentWindow?.postMessage({channel:'inlog.request-builder',...message},'*')
  init.then(data=>{
   if(!mounted)return
   revision=data.revision
   const json=JSON.stringify(data).replace(/</g,'\\u003c')
   const shared=[choiceCode,researchCode,pickerCode.replace(/^import [^\n]*\n/,'')].join('\n').replaceAll('export function ','function ')
   setHtml(editor.replace('</style>',()=>researchStyles+'</style>').replace("'use strict';",()=>"'use strict';window.requestBuilderBoot="+json+";"+shared))
   dispatch(personnelApi.util.invalidateTags([{type:'Directories',id:'org-'+organizationId}]))
  }).catch(e=>{if(mounted)setError(e.message)})
  const receive=(event:MessageEvent)=>{
   if(!frame.current||event.source!==frame.current.contentWindow||event.data?.channel!=='inlog.request-builder')return
   const msg=event.data
   if(msg.type==='ready'){sendTheme();return}
   if(msg.type==='close'){void queue.current.then(onClose);return}
   if(msg.type==='diagram'){setNavHeight(msg.height);setStages(msg.stages);return}
   if(msg.type==='page'){setStages(null);return}
   if(msg.type==='reference'){void queue.current.then(()=>{if(mounted)navigate(routes.settings.organizationReference(organizationId)+'?org='+organizationId+'&section=test-requests')});return}
   if(msg.type!=='save')return
   queue.current=queue.current.then(async()=>{
    const boot=await init,settings:Settings=msg.settings
    revision=await saveBuilder(organizationId,settings,revision,boot)
    dispatch(personnelApi.util.invalidateTags(['Directories','Requests']));window.dispatchEvent(new Event('request-workflow-updated'));send({type:'saved',version:settings.version})
   }).catch(e=>{if(mounted){setError(e.message);send({type:'error',message:e.message})}})
  }
  window.addEventListener('message',receive)
  return()=>{mounted=false;observer.disconnect();window.removeEventListener('message',receive)}
 },[organizationId,navigate,dispatch])
 return <Dialog open onOpenChange={open=>{if(!open)void queue.current.then(onClose)}}><DialogContent className="flex h-[min(88vh,820px)] w-[min(1120px,calc(100%-1.5rem))] max-w-[1120px] flex-col gap-0 overflow-hidden p-0"><DialogHeader className="shrink-0 border-b border-border px-5 py-4 pr-12 text-left sm:px-6"><DialogTitle>Настройки заявок</DialogTitle><DialogDescription>Форма заявки, маршрут согласования и колонки реестра организации</DialogDescription></DialogHeader><div className="flex min-h-0 flex-1 flex-col overflow-auto">{error&&<p role="alert" className="p-3 text-destructive">{error}</p>}{!html&&!error&&<p>Загрузка настроек…</p>}
 {html&&<iframe ref={frame} title="Конструктор заявок" sandbox="allow-scripts allow-forms allow-modals" srcDoc={html} className="w-full shrink-0 border-0" style={{height:stages?navHeight:'100%'}}/>}
 {stages&&<div className="min-h-0 flex-1"><WorkflowDiagram stages={stages} onBack={()=>{setStages(null);frame.current?.contentWindow?.postMessage({channel:'inlog.request-builder',type:'page',page:'route'},'*')}} onEdit={id=>{setStages(null);frame.current?.contentWindow?.postMessage({channel:'inlog.request-builder',type:'stage',id},'*')}}/></div>}</div></DialogContent></Dialog>
}
