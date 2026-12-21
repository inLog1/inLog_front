import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Graph } from 'dagre-d3-es/src/graphlib/graph.js'
import { layout } from 'dagre-d3-es/src/dagre/layout.js'
import { ArrowLeft, Maximize2, Minimize2, Minus, Plus, Scan } from 'lucide-react'
import { Button } from '../../src/shared/ui/button'
import type { Stage } from './catalog'

type Point={x:number;y:number}
const roleName=(side:string)=>side==='lab'?'Лаборатория':'Заказчик'
const label=(text:string,max=24)=>text.length>max?text.slice(0,max-1)+'…':text
function arrange(stages:Stage[]){
 const graph=new Graph({directed:true,multigraph:true})
 graph.setGraph({rankdir:'TB',nodesep:38,ranksep:54,edgesep:20,marginx:28,marginy:28})
 for(const stage of stages)graph.setNode(stage.id,{width:218,height:62})
 const edges=stages.flatMap(s=>s.edges.filter(e=>stages.some(t=>t.id===e.to)).map(e=>({...e,from:s.id})))
 for(const e of edges)graph.setEdge(e.from,e.to,{width:Math.min(230,e.name.length*7+16),height:22,labelpos:'c'},e.id)
 layout(graph,{})
 return {rect:graph.graph() as {width:number;height:number},nodes:stages.map(s=>({...s,...graph.node(s.id) as Point})),edges:edges.map(e=>({...e,...graph.edge({v:e.from,w:e.to,name:e.id}) as Point & {points:Point[]}}))}
}
export function WorkflowDiagram({stages,onEdit,onBack}:{stages:Stage[];onEdit:(id:string)=>void;onBack:()=>void}){
 const data=useMemo(()=>arrange(stages),[stages]),marker=useId().replace(/:/g,'')
 const svg=useRef<SVGSVGElement>(null),drag=useRef<Point|null>(null)
 const [camera,setCamera]=useState({x:0,y:0,k:1}),[full,setFull]=useState(false),[selected,setSelected]=useState('')
 const chosen=stages.find(s=>s.id===selected)
 const fit=()=>setCamera({x:0,y:0,k:1})
 const zoom=(factor:number,anchor?:Point)=>setCamera(c=>{
  const k=Math.min(5,Math.max(.4,c.k*factor)),p=anchor??{x:data.rect.width/2,y:data.rect.height/2}
  return {k,x:p.x-(p.x-c.x)*k/c.k,y:p.y-(p.y-c.y)*k/c.k}
 })
 const local=(x:number,y:number)=>{const p=new DOMPoint(x,y),matrix=svg.current?.getScreenCTM();return matrix?p.matrixTransform(matrix.inverse()):p}
 useEffect(()=>{const el=svg.current;if(!el)return;const wheel=(e:WheelEvent)=>{if(!e.ctrlKey)return;e.preventDefault();zoom(e.deltaY<0?1.15:1/1.15,local(e.clientX,e.clientY))};el.addEventListener('wheel',wheel,{passive:false});return()=>el.removeEventListener('wheel',wheel)},[data])
 useEffect(()=>{if(!full)return;const key=(e:KeyboardEvent)=>{if(e.key==='Escape')setFull(false)};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)},[full])
 return <section className={full?'fixed inset-0 z-50 flex flex-col overflow-auto bg-background p-4':'flex h-full min-h-0 min-w-0 flex-col bg-background'}>
 <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border bg-card px-5 py-3"><div><h2 className="text-base font-semibold">Схема согласования</h2><p className="text-xs text-muted-foreground">Выберите этап для просмотра связей. Ctrl + колесо меняет масштаб.</p></div><div className="flex items-center gap-1"><Button variant="outline" size="sm" onClick={onBack}><ArrowLeft/>К настройкам</Button><Button variant="ghost" size="icon" aria-label="Уменьшить" onClick={()=>zoom(1/1.25)}><Minus/></Button><span className="min-w-12 text-center text-xs tabular-nums text-muted-foreground">{Math.round(camera.k*100)}%</span><Button variant="ghost" size="icon" aria-label="Увеличить" onClick={()=>zoom(1.25)}><Plus/></Button><Button variant="ghost" size="icon" aria-label="Вписать схему" onClick={fit}><Scan/></Button><Button variant="ghost" size="icon" aria-label="Полный экран" aria-pressed={full} onClick={()=>setFull(!full)}>{full?<Minimize2/>:<Maximize2/>}</Button></div></header>
 <div className={'grid min-h-0 flex-1 overflow-auto '+(chosen?'lg:grid-cols-[minmax(0,1fr)_245px]':'')}><svg ref={svg} role="group" aria-label="Маршрут согласования заявки" viewBox={'0 0 '+data.rect.width+' '+data.rect.height} className="w-full touch-none select-none" style={{height:full?'calc(100vh - 114px)':'clamp(430px,68vh,850px)',backgroundColor:'var(--background)',backgroundImage:'radial-gradient(color-mix(in srgb, var(--muted-foreground) 18%, transparent) 1px,transparent 1px)',backgroundSize:'20px 20px',cursor:'grab'}}
 onPointerDown={e=>{if((e.target as Element).closest('[role=button]'))return;drag.current=local(e.clientX,e.clientY);e.currentTarget.setPointerCapture(e.pointerId)}}
 onPointerMove={e=>{if(!drag.current)return;const p=local(e.clientX,e.clientY),dx=p.x-drag.current.x,dy=p.y-drag.current.y;drag.current=p;setCamera(c=>({...c,x:c.x+dx,y:c.y+dy}))}} onLostPointerCapture={()=>drag.current=null}>
 <defs>{['base','active'].map((v,i)=><marker key={v} id={marker+v} viewBox="0 0 10 10" markerWidth="7" markerHeight="7" refX="9.5" refY="5" orient="auto"><path d="M0 0L10 5L0 10Z" fill={i?'var(--primary)':'var(--muted-foreground)'}/></marker>)}</defs>
 <g transform={`translate(${camera.x} ${camera.y}) scale(${camera.k})`}>
 {data.edges.map(e=>{const lit=e.from===selected||e.to===selected;return <g key={e.id} opacity={selected && !lit ? 0.35 : 1}><title>{e.name} · {roleName(e.role)}</title><polyline points={e.points.map(p=>p.x+','+p.y).join(' ')} fill="none" stroke={lit?'var(--primary)':'var(--muted-foreground)'} strokeWidth={lit?2.6:1.7} markerEnd={'url(#'+marker+(lit?'active':'base')+')'}/><text x={e.x} y={e.y+4} textAnchor="middle" fontSize="12" fill="var(--muted-foreground)" stroke="var(--background)" strokeWidth="5" paintOrder="stroke">{label(e.name,31)}</text></g>})}
 {data.nodes.map(s=><g key={s.id} role="button" tabIndex={0} aria-label={s.name} aria-pressed={s.id===selected} onClick={()=>setSelected(s.id)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setSelected(s.id)}}} className="outline-none focus-visible:[&>rect]:stroke-ring" style={{cursor:'pointer'}} transform={`translate(${s.x-109} ${s.y-31})`}><title>{s.name}</title><rect width="218" height="62" rx="8" fill={s.id===selected?'var(--accent)':'var(--card)'} stroke={s.id===selected?'var(--primary)':'var(--border)'} strokeWidth={s.id===selected?2:1}/><text x="14" y="25" fontSize="14" fontWeight="600" fill="var(--foreground)">{label(s.name)}</text><text x="14" y="46" fontSize="12" fill="var(--muted-foreground)">{s.end?'Завершение · ':s.id===stages[0].id?'Начало · ':''}{roleName(s.owner)}</text></g>)}</g></svg>
 {chosen&&<aside className="space-y-4 overflow-auto border-t border-border bg-card p-4 lg:border-l lg:border-t-0"><h3 className="font-semibold">{chosen.name}</h3>{(['in','out'] as const).map(dir=><div key={dir}><h4 className="text-xs font-semibold text-muted-foreground">{dir==='in'?'Входящие переходы':'Исходящие переходы'}</h4>{data.edges.filter(e=>(dir==='in'?e.to:e.from)===selected).map(e=>{const other=stages.find(s=>s.id===(dir==='in'?e.from:e.to))!;return <button key={e.id} className="mt-2 block w-full rounded-md border border-border bg-background p-3 text-left text-sm transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={()=>setSelected(other.id)}>{e.name}<small className="block text-muted-foreground">{dir==='in'?'Из':'В'} «{other.name}» · {roleName(e.role)}</small></button>})}</div>)}<Button variant="outline" size="sm" onClick={()=>onEdit(chosen.id)}>Настроить этап</Button></aside>}</div></section>
}
