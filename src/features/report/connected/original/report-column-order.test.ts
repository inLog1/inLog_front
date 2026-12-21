import {expect,it} from 'vitest'
import type {AdminPanelNode} from '../../../../entities/admin/model/types'
import {orderReportColumns} from './report-column-order'

const node=(id:number,parent:number,related_groups:number[],name:string)=>({id,parent,related_groups,name_en:name,name_ru:name,organization:101}) as AdminPanelNode

it('puts linked sources before the product and preserves each section’s field order',()=>{
  const nodes=[node(1,0,[],'Завод'),node(2,1,[1,3,4],'Изделие'),node(5,2,[2],'Проба'),node(3,0,[],'Плавка'),node(4,0,[],'Партия труб')]
  const columns=['1:0:1','2:0:1','2:0:2','5:0:1','3:0:1','4:0:1'].map(key=>({key,label:key}))
  expect(orderReportColumns(columns,nodes).map(column=>column.key)).toEqual(['1:0:1','3:0:1','4:0:1','2:0:1','2:0:2','5:0:1'])
})

it('keeps the normal parent-child order when there are no extra links',()=>{
  const nodes=[node(1,0,[],'Месторождение'),node(2,1,[1],'Куст'),node(3,2,[2],'Скважина')]
  const columns=['3:0:1','1:0:1','2:0:1'].map(key=>({key,label:key}))
  expect(orderReportColumns(columns,nodes).map(column=>column.key)).toEqual(['1:0:1','2:0:1','3:0:1'])
})

