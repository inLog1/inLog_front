import {readSelection,selectionValue,cleanResearch} from './research.js'
// Shared renderer for the request card and the settings preview.
export function renderResearchPicker(host,model,block,value,disabled,onChange,state={},savedLabel=''){
 const doc=host.ownerDocument
 function element(tag,text,cls){const e=doc.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e}
 const body=element('div',null,'research-controls')
 function caption(text){body.append(element('p',text,'rp-note'))}
 function selector(title,options,selected,choose){const l=element('label',title,'rp-select'),s=element('select');s.disabled=disabled;s.setAttribute('aria-label',title);options.forEach(([id,text])=>{const o=element('option',text);o.value=id;s.append(o)});s.value=selected;s.onchange=()=>choose(s.value);l.append(s);body.append(l)}
 function check(parent,text,checked,update){const label=element('label',null,'rp-check'),box=element('input');box.type='checkbox';box.checked=checked;box.disabled=disabled;box.onchange=()=>update(box.checked);label.append(box,doc.createTextNode(text));parent.append(label)}
 function section(title){const area=element('fieldset'),legend=element('legend',title);area.append(legend);body.append(area);return area}
 const selected=readSelection(value),commit=items=>onChange(selectionValue(items))
 const redraw=()=>renderResearchPicker(host,model,block,value,disabled,onChange,state,savedLabel)
 if(value&&cleanResearch(model,block,value)!==value){
  caption('Сохранённый выбор: '+(savedLabel||'часть записей недоступна'))
  if(!disabled){const clear=element('button','Обновить выбор');clear.type='button';clear.onclick=()=>onChange(cleanResearch(model,block,value));body.append(clear)}
 }
 if(block===1){
  if(!model.objects.length)caption('В конструкторе БД нет записей по настроенным путям этого поля.')
  else{
   const entities=model.entities.filter(e=>model.objects.some(r=>r.entity===e.id))
   const entity=entities.find(e=>e.id===state.entity)??entities.find(e=>e.name.toLowerCase()==='скважина')??entities[0]
   selector('Сущность',entities.map(e=>[e.id,e.name]),entity.id,v=>{state.entity=v;state.parent='';redraw()})
   const options=model.objects.filter(r=>r.entity===entity.id)
   const field=model.graph.find(n=>n.kind==='node'&&n.name.toLowerCase()==='месторождение')
   let visible=options
   if(field&&entity.id!==field.id){
    const parents=[...model.rows.values()].filter(r=>r.entity===field.id&&options.some(o=>model.lineage(o.id).has(r.id)))
    if(parents.length){if(!parents.some(r=>String(r.id)===state.parent))state.parent=''
     selector('Месторождение',[['','Все месторождения'],...parents.map(r=>[String(r.id),r.label])],state.parent||'',v=>{state.parent=v;redraw()})
     if(state.parent)visible=options.filter(o=>model.lineage(o.id).has(Number(state.parent)))
    }
   }
   const area=section('Записи · '+entity.name)
   for(const r of visible)check(area,r.label,selected.includes(r.id),add=>{
    const next=selected.filter(id=>model.rows.has(id)&&id!==r.id&&(!add||(!model.lineage(id).has(r.id)&&!model.lineage(r.id).has(id))))
    commit(add?[...next,r.id]:next)
   })
   if(selected.length){const summary=element('div',null,'rp-selected');for(const id of selected){const r=model.rows.get(id);if(!r)continue;const chip=element(disabled?'span':'button',model.recordName(r)+(disabled?'':' ×'));if(!disabled){chip.type='button';chip.setAttribute('aria-label','Убрать '+model.recordName(r));chip.onclick=()=>commit(selected.filter(v=>v!==id))}summary.append(chip)}body.append(summary)}
  }
 }else if(!model.objects.length){caption('Выберите объект исследования, чтобы настроить программу.')}
 else if(!model.branches.length){caption('Для выбранных объектов нет связанных видов исследований в настройках этого поля.')}
 else{
  const area=section('Виды исследований')
  for(const b of model.branches)check(area,b.name+' · '+b.source,selected.some(l=>l?.branch===b.key),add=>{
   const next=selected.filter(l=>l?.branch!==b.key);commit(add?[...next,{branch:b.key,params:[],samples:[]}]:next)
  })
  for(const line of selected){
   const b=model.branches.find(b=>b.key===line?.branch);if(!b)continue
   body.append(element('strong',b.name+' · '+b.source))
   const group=(title,key,items)=>{const box=section(title);if(!items.length)box.append(element('small',key==='samples'?'Связанных проб пока нет.':'Для этого вида параметры не настроены.'))
    for(const item of items)check(box,item.name,(line[key]??[]).includes(item.id),add=>{
     const rest=(line[key]??[]).filter(id=>id!==item.id);commit(selected.map(l=>l===line?{...line,[key]:add?[...rest,item.id]:rest}:l))
    })}
   group('Параметры','params',b.params);group('Коллекция проб · необязательно','samples',b.samples.map(s=>({id:s.id,name:s.label})))
  }
 }
 host.replaceChildren(body)
}
