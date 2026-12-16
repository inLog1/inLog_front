import {displayLabel,type Scope} from './connected-report-model'
import {linkedId} from './record-links'
import { legacyIndustryNode } from './domain-behavior'

export function withSteelHeatNumbers(scopes:Scope[]):Scope[]{
  const scope=(name:string)=>scopes.find(item=>legacyIndustryNode(item.node)&&item.node.name_en===name)
  const product=scope('Изделие / заготовка')
  const joint=scope('Заготовки партии')
  const billet=scope('Заготовка или слиток')
  const heat=scope('Плавка')
  const batchScope=scope('Партия труб')
  if(!product)return scopes
  function data(item:Scope|undefined,name:string){
    const field=item?.fields.find(f=>f.name_en===name&&!f.structure_element)
    return field&&item?item.data[displayLabel(field)]??[]:[]
  }
  const heats=new Map(data(heat,'Description').map(cell=>[cell.id,cell.value]))
  const billetHeat=new Map(data(billet,'ID Плавка').map(cell=>[cell.id,heats.get(linkedId(cell.value)??0)]))
  const jointBillet=new Map(data(joint,'ID заготовка или слиток').map(cell=>[cell.id,linkedId(cell.value)]))
  const byBatch=new Map<number,Set<string>>()
  for(const cell of data(joint,'ID партия труб')){
    const batch=linkedId(cell.value)
    const number=billetHeat.get(jointBillet.get(cell.id)??0)
    if(batch==null||!number)continue
    const numbers=byBatch.get(batch)??new Set<string>()
    numbers.add(number)
    byBatch.set(batch,numbers)
  }
  const byProduct=new Map([...data(product,'№ плавки'),...data(product,'Плавки по связям')].map(cell=>[cell.id,cell]))
  for(const cell of data(product,'ID плавка')){
    const number=heats.get(linkedId(cell.value)??0)
    if(number)byProduct.set(cell.id,{id:cell.id,type:'string',value:number})
  }
  for(const cell of data(product,'ID Партия труб')){
    const numbers=byBatch.get(linkedId(cell.value)??0)
    if(numbers?.size)byProduct.set(cell.id,{id:cell.id,type:'string',value:[...numbers].join(' · ')})
  }
  const batchNames=new Map(data(batchScope,'Description').map(cell=>[cell.id,cell.value]))
  const productBatches=new Map([...data(product,'№ партии труб'),...data(product,'Партия труб по связи')].map(cell=>[cell.id,cell]))
  for(const cell of data(product,'ID Партия труб')){
    const name=batchNames.get(linkedId(cell.value)??0)
    if(name)productBatches.set(cell.id,{id:cell.id,type:'string',value:name})
  }
  return scopes.map(item=>item===product?{...item,data:{...item.data,'Плавки по связям':[...byProduct.values()],'Партия труб по связи':[...productBatches.values()]}}:item)
}

