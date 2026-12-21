import { expect, it } from 'vitest'
import type { AdminPanelGroup, AdminPanelNode } from '../../../entities/admin/model/types'
import { buildConnectedGraph } from './connected-report-model'
import { reportWorkbook } from './report-xlsx'
import { filterReportRows } from './report-filters'

it('joins explicit record references and keeps unrelated rows separate', () => {
  const plant: AdminPanelNode = { id: 1, organization: 102, parent: 0, related_groups: [], name_en: 'Plant', name_ru: 'Завод' }
  const product: AdminPanelNode = { id: 2, organization: 102, parent: 1, related_groups: [1], name_en: 'Product', name_ru: 'Изделие' }
  const name: AdminPanelGroup = { id: 1, group: 1, structure_element: 0, type: 'string', name_en: 'Name', name_ru: 'Название' }
  const link: AdminPanelGroup = { id: 2, group: 2, structure_element: 0, type: 'integer', name_en: 'Plant ID', name_ru: 'Завод', relation_target_id: 1 }
  const title: AdminPanelGroup = { id: 3, group: 2, structure_element: 0, type: 'string', name_en: 'Name', name_ru: 'Название' }
  const report = buildConnectedGraph([
    { node: plant, fields: [name], data: { Name: [{ id: 10, type: 'string', value: 'А' }, { id: 11, type: 'string', value: 'Б' }] } },
    { node: product, fields: [link, title], data: { 'Plant ID': [{ id: 20, type: 'integer', value: '@record:10' }], Name: [{ id: 20, type: 'string', value: 'Труба' }] } },
  ], [name, title])
  expect(report.rows).toHaveLength(2)
  expect(report.rows.map(row => [row.values['1:0:1'].value, row.values['2:0:3'].value])).toEqual(expect.arrayContaining([['А', 'Труба'], ['Б', '']]))
  expect(report.unresolvedCount).toBe(0)
})

it('groups linked tab records on the same object and filters and exports their values', () => {
  const node: AdminPanelNode = { id: 1, organization: 102, parent: 0, related_groups: [], name_en: 'Sample', name_ru: 'Проба' }
  const results: AdminPanelNode = { id: 2, organization: 102, parent: 1, related_groups: [1], name_en: 'Results', name_ru: 'Результаты', report_tab_mode: 'columns' }
  const number: AdminPanelGroup = { id: 1, group: 1, structure_element: 0, type: 'string', name_en: 'Name', name_ru: 'Название' }
  const link: AdminPanelGroup = { id: 2, group: 2, structure_element: 10, type: 'integer', name_en: 'Sample ID', name_ru: 'Проба', relation_target_id: 1 }
  const result: AdminPanelGroup = { id: 3, group: 2, structure_element: 10, type: 'decimal', name_en: 'Value', name_ru: 'Значение' }
  const tab = { id: 10, group: 2, name_en: 'Strength', name_ru: 'Прочность' }
  const graph = buildConnectedGraph([
    { node, fields: [number], data: { Name: [{ id: 10, type: 'string', value: 'Образец А' }] } },
    { node: results, tab, fields: [link, result], data: {
      'Sample ID': [{ id: 20, type: 'integer', value: '@record:10' }, { id: 21, type: 'integer', value: '@record:10' }],
      Value: [{ id: 20, type: 'decimal', value: '10' }, { id: 21, type: 'decimal', value: '15' }],
    } },
  ], [number, result])
  expect(graph.rows).toHaveLength(1)
  expect(graph.rows[0].values['2:10:3'].value).toBe('10\n15')
  expect(filterReportRows(graph, { '2:10:3': { kind: 'number', from: '14' } })).toHaveLength(1)
  expect(filterReportRows(graph, { '2:10:3': { kind: 'number', from: '16' } })).toHaveLength(0)
  const xlsx = reportWorkbook(graph)
  expect([...xlsx.slice(0, 4)]).toEqual([0x50, 0x4b, 3, 4])
  expect(new TextDecoder().decode(xlsx)).toContain('Образец А')
})
