// Values store record IDs for objects and primary samples, and schema paths for planned work.
export function readSelection(value){
 if(!value)return []
 try{const result=JSON.parse(value);return Array.isArray(result)?result:[]}catch{return []}
}
export function selectionValue(items){return items.length?JSON.stringify(items):''}
function ancestors(id,parents){
 const seen=new Set(),queue=[id]
 while(queue.length){const key=queue.pop();if(seen.has(key))continue;seen.add(key);queue.push(...parents(key))}
 return seen
}
export function startsFrom(graph,id,ancestor){return ancestors(id,k=>graph.find(n=>n.id===k)?.from??[]).has(ancestor)}
function liveMap(schema,live){
 const mapping=new Map()
 if(!schema||!live)return mapping
 function match(n,seen=new Set()){
  if(mapping.has(n.id))return mapping.get(n.id)
  if(seen.has(n.id))return
  seen.add(n.id)
  const parent=schema.graph.find(p=>p.id===n.owner)
  const owner=parent?match(parent,seen):''
  const candidates=live.graph.filter(x=>x.kind===n.kind&&x.name===n.name&&x.owner===owner)
  const target=schema.id===live.id?live.graph.find(x=>x.id===n.id):candidates.length===1?candidates[0]:null
  mapping.set(n.id,target?.id);return target?.id
 }
 schema.graph.forEach(n=>match(n))
 return mapping
}
export function legacyObjectPaths(f){
 const old=[['n3','n4','t5'],['n3','n15','n4','t5'],['n3','n4','t6'],['n3','n15','n4','t6']]
 return f.id==='well'&&f.schema==='oil'&&JSON.stringify(f.paths)===JSON.stringify(old)?[['n1'],['n3'],['n1','n3'],['n1','n2','n3']]:f.paths??[]
}
export function researchModel(config,stage,values,f){
 const live=config.sources.schemas.find(s=>s.id==='organization'),schema=config.sources.schemas.find(s=>s.id===f.schema)
 const records=Object.values(live?.recordsById??{}),rows=new Map(records.map(r=>[r.id,r])),graph=live?.graph??[]
 const ancestry=new Map()
 const lineage=id=>{if(!ancestry.has(id))ancestry.set(id,ancestors(id,k=>rows.get(k)?.links??[]));return ancestry.get(id)}
 const name=id=>graph.find(n=>n.id===id)?.name??''
 const recordName=r=>name(r.entity)+' · '+r.label
 const map=liveMap(schema,live)
 const matches=(r,p,i)=>r&&r.entity===p[i]&&(i===0||r.links.some(id=>matches(rows.get(id),p,i-1)))
 const paths=legacyObjectPaths(f).map(p=>p.map(k=>map.get(k))).filter(p=>p.length&&p.every((id,i)=>id&&(i===0||graph.find(n=>n.id===id)?.from.includes(p[i-1]))))
 if(f.block===1){
  const entities=graph.filter(n=>paths.some(p=>p.at(-1)===n.id))
  return {entities,rows,objects:records.filter(r=>paths.some(p=>matches(r,p,p.length-1))),lineage,recordName,graph,branches:[]}
 }
 const chosen=config.fields.filter(o=>o.type==='db'&&o.block===1&&(values[o.id]||stage.modes[o.id]&&stage.modes[o.id]!=='hidden'))
  .flatMap(o=>readSelection(values[o.id])).filter(k=>rows.has(k))
 const objects=chosen.map(k=>rows.get(k))
 const branches=new Map()
 // The first tab of the study node is a study type; the following tab is a parameter.
 // Paths from more general objects may contain the field, well, sample and subtype first.
 const groups=[]
 for(const p of paths){
  const nodes=p.map(k=>graph.find(n=>n.id===k))
  const studyIndex=nodes.findIndex((n,i)=>i>0&&n.kind==='tab'&&nodes[i-1].kind==='tab'&&n.owner!==nodes[i-1].owner)
  const index=studyIndex>=0?studyIndex:Math.min(1,p.length-1)
  const root=p[Math.max(0,index-1)],study=p[index],key=[root,study].join('/')
  groups.push({key,root,study,param:p.length>index+1?p.at(-1):null})
 }
 const rootTypes=new Set(groups.map(g=>g.root))
 const owners=new Set(graph.filter(n=>rootTypes.has(n.id)&&n.kind==='tab').map(n=>n.owner))
 for(const n of graph)if(n.kind==='tab'&&owners.has(n.owner))rootTypes.add(n.id)
 const rootRecords=records.filter(r=>rootTypes.has(r.entity))
 for(const {key,root,study,param} of groups){
  const inScope=(r,obj)=>lineage(r.id).has(obj.id)
  const eligible=objects.some(obj=>{
   if(!startsFrom(graph,root,obj.entity)&&root!==obj.entity)return false
   const known=rootRecords.filter(r=>inScope(r,obj))
   return !known.length||known.some(r=>r.entity===root)
  })
  if(!eligible)continue
  if(!branches.has(key)){
   const rootNode=graph.find(n=>n.id===root)
   const samples=new Map()
   for(const r of rootRecords.filter(r=>r.entity===root&&objects.some(obj=>inScope(r,obj)))){
    const parents=rootNode?.kind==='tab'?r.links.map(id=>rows.get(id)).filter(p=>p?.entity===rootNode.owner):[r]
    for(const sample of parents)samples.set(sample.id,sample)
   }
   branches.set(key,{key,name:name(study),source:name(root),params:[],samples:[...samples.values()]})
  }
  const branch=branches.get(key)
  if(param&&!branch.params.some(p=>p.id===param))branch.params.push({id:param,name:name(param)})
 }
 return {entities:[],rows,objects,lineage,recordName,graph,branches:[...branches.values()]}
}
export function cleanResearch(model,block,raw){
 const selected=readSelection(raw)
 if(block===1)return selectionValue([...new Set(selected.filter(id=>model.objects.some(o=>o.id===id)))])
 const lines=[],seen=new Set()
 for(const entry of selected){
  const branch=model.branches.find(b=>b.key===entry?.branch)
  if(!branch||seen.has(branch.key))continue
  seen.add(branch.key)
  lines.push({branch:branch.key,params:[...new Set((Array.isArray(entry.params)?entry.params:[]).filter(id=>branch.params.some(p=>p.id===id)))],samples:[...new Set((Array.isArray(entry.samples)?entry.samples:[]).filter(id=>branch.samples.some(s=>s.id===id)))]})
 }
 return selectionValue(lines)
}
export function researchLabel(model,block,raw){
 const selected=readSelection(raw)
 if(block===1)return selected.map(id=>model.rows.get(id)).filter(Boolean).map(model.recordName).join('; ')
 return selected.map(line=>{const b=model.branches.find(b=>b.key===line.branch);if(!b)return ''
  const params=b.params.filter(p=>line.params.includes(p.id)).map(p=>p.name)
  const samples=b.samples.filter(s=>line.samples.includes(s.id)).map(s=>s.label)
  return b.name+(params.length?' · '+params.join(', '):'')+(samples.length?' — '+samples.join(', '):'')
 }).filter(Boolean).join('; ')
}
