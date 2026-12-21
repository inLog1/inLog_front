import {expect,it} from 'vitest'
import type {AdminPanelGroup,AdminPanelNodeTab} from '../../../../entities/admin/model/types'
import {connectSteelReportTabs} from './steel-report-tabs'
import {buildGraphReport} from './graph-report-model'
import type {Scope} from './connected-report-model'

it('joins a named measurement tab to a source row without industry-specific names',()=>{
  const material={id:1,parent:0,name_en:'Material',name_ru:'Материал',related_groups:[],organization:101}
  const measurement={id:2,parent:1,name_en:'Measurements',name_ru:'Измерения',related_groups:[1],organization:101}
  const title={id:11,group:1,structure_element:0,name_en:'Description',name_ru:'Название',type:'string'} as AdminPanelGroup
  const scopes:Scope[]=[
    {node:material,fields:[title],data:{Description:[{id:101,value:'Лист А',type:'string'}]}},
    {node:measurement,fields:[],data:{}},
  ]
  const source={id:21,group:2,structure_element:7,name_en:'Material source',name_ru:'ID материал',type:'integer',demo_relation_target_id:1} as AdminPanelGroup
  const value={id:22,group:2,structure_element:7,name_en:'Strength',name_ru:'Прочность, МПа',type:'decimal'} as AdminPanelGroup
  const entry={tab:{id:7,group:2,name_en:'Strength test',name_ru:'Растяжение'} as AdminPanelNodeTab,source,fields:[source,value],data:{'Material source':[{id:201,value:'@record:101',type:'integer'}],Strength:[{id:201,value:'510',type:'decimal'}]},count:1}
  connectSteelReportTabs(scopes,[entry])
  expect(entry.count).toBe(0)
  const report=buildGraphReport(scopes,[title,value])
  expect(report.rows).toHaveLength(1)
  expect(report.rows[0].values['1:0:11']?.value).toBe('Лист А')
  expect(report.rows[0].values['2:7:22']?.value).toBe('510')
})

it('follows a specific upstream tab record to its base record',()=>{
  const material={id:1,parent:0,name_en:'Material',name_ru:'Материал',related_groups:[],organization:101}
  const measurement={id:2,parent:1,name_en:'Measurements',name_ru:'Измерения',related_groups:[1],organization:101}
  const title={id:11,group:1,structure_element:0,name_en:'Description',name_ru:'Название',type:'string'} as AdminPanelGroup
  const scopes:Scope[]=[{node:material,fields:[title],data:{Description:[{id:101,value:'Лист А',type:'string'}]}},{node:measurement,fields:[],data:{}}]
  const firstSource={id:21,group:2,structure_element:7,name_en:'Material source',name_ru:'ID материал',type:'integer',demo_relation_target_id:1} as AdminPanelGroup
  const firstValue={id:22,group:2,structure_element:7,name_en:'Test name',name_ru:'Испытание',type:'string'} as AdminPanelGroup
  const secondSource={id:31,group:2,structure_element:8,name_en:'Test source',name_ru:'ID испытание',type:'integer',demo_relation_target_id:2,demo_relation_target_tab_id:7} as AdminPanelGroup
  const secondValue={id:32,group:2,structure_element:8,name_en:'Strength',name_ru:'Прочность',type:'decimal'} as AdminPanelGroup
  const entries: Parameters<typeof connectSteelReportTabs>[1]=[
    {tab:{id:7,group:2,name_en:'Tests',name_ru:'Испытания'} as AdminPanelNodeTab,source:firstSource,fields:[firstSource,firstValue],data:{'Material source':[{id:201,value:'@record:101',type:'integer'}],'Test name':[{id:201,value:'Растяжение',type:'string'}]},count:1},
    {tab:{id:8,group:2,name_en:'Results',name_ru:'Результаты'} as AdminPanelNodeTab,source:secondSource,fields:[secondSource,secondValue],data:{'Test source':[{id:301,value:'@record:201',type:'integer'}],Strength:[{id:301,value:'510',type:'decimal'}]},count:1},
  ]
  connectSteelReportTabs(scopes,entries)
  expect(entries.map(entry=>entry.count)).toEqual([0,0])
  const report=buildGraphReport(scopes,[title,secondValue])
  expect(report.rows).toHaveLength(1)
  expect(report.rows[0].values['2:8:32']?.value).toBe('510')
})

it('keeps two measurements of one sample in separate report rows',()=>{
  const sample={id:1,parent:0,name_en:'Проба',name_ru:'Проба',related_groups:[],organization:101}
  const result={id:2,parent:1,name_en:'Результаты испытаний',name_ru:'Результаты испытаний',related_groups:[1],organization:101,demo_report_tab_mode:'columns' as const}
  const name={id:11,group:1,structure_element:0,name_en:'Description',name_ru:'Название',type:'string'} as AdminPanelGroup
  const source={id:21,group:2,structure_element:7,name_en:'Source',name_ru:'ID проба',type:'integer',demo_relation_target_id:1} as AdminPanelGroup
  const measure={id:22,group:2,structure_element:7,name_en:'Microstructure',name_ru:'Описание микроструктуры',type:'string'} as AdminPanelGroup
  const scopes:Scope[]=[{node:sample,fields:[name],data:{Description:[{id:101,value:'Проба А',type:'string'}]}},{node:result,fields:[],data:{}}]
  const entry={tab:{id:7,group:2,name_en:'Micro',name_ru:'Микроструктура'} as AdminPanelNodeTab,source,fields:[source,measure],data:{Source:[{id:201,value:'@record:101',type:'integer'},{id:202,value:'@record:101',type:'integer'}],Microstructure:[{id:201,value:'Феррит',type:'string'},{id:202,value:'Перлит',type:'string'}]},count:2}
  connectSteelReportTabs(scopes,[entry])
  const report=buildGraphReport(scopes,[name,measure])
  expect(report.rows).toHaveLength(2)
  expect(report.rows.map(row=>row.values['2:7:22']?.value)).toEqual(['Феррит','Перлит'])
  expect(report.rows.every(row=>row.values['1:0:11']?.value==='Проба А')).toBe(true)
})

