import type {AdminPanelNode} from '../../../../entities/admin/model/types'
import type {ConnectedResult} from './connected-report-model'
import {nodesInTreeOrder} from './tree-node-order'

/** Put referenced upstream sections before the section that uses their records. */
export function orderReportColumns<T extends ConnectedResult['columns'][number]>(columns:T[],nodes:AdminPanelNode[]):T[]{
  const baseline=nodesInTreeOrder(nodes)
  const selected=new Set(baseline.map(node=>node.id))
  const pending=new Map(baseline.map(node=>[node.id,node]))
  const rank=new Map<number,number>()
  while(pending.size){
    const ready=baseline.find(node=>pending.has(node.id)&&[node.parent,...(node.related_groups??[])].filter(id=>id!=null&&selected.has(id)&&id!==node.id).every(id=>!pending.has(id)))
    const next=ready??baseline.find(node=>pending.has(node.id))!
    rank.set(next.id,rank.size)
    pending.delete(next.id)
  }
  return columns.map((column,index)=>({column,index,group:Number(column.key.split(':')[0])}))
    .sort((left,right)=>(rank.get(left.group)??Number.MAX_SAFE_INTEGER)-(rank.get(right.group)??Number.MAX_SAFE_INTEGER)||left.index-right.index)
    .map(item=>item.column)
}

