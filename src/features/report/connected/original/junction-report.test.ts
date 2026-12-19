import { expect, it } from 'vitest'
import type { AdminPanelGroup } from '../../../../entities/admin/model/types'
import { buildGraphReport } from './graph-report-model'
import type { Scope } from './connected-report-model'

it('joins sample, product and both batch billets without mixing an unrelated batch', () => {
  let fieldId = 0
  const make = (id: number, parent: number, links: number[], records: Array<[number, string, ...string[]]>): Scope => {
    const fields: AdminPanelGroup[] = [
      { id: ++fieldId, group: id, structure_element: 0, name_en: 'Identifier', name_ru: 'ID', type: 'integer' },
      ...links.map(target => ({ id: ++fieldId, group: id, structure_element: 0, name_en: `Link ${target}`, name_ru: `Связь ${target}`, type: 'integer' as const, demo_relation_target_id: target })),
    ]
    return {
      node: { id, parent, related_groups: links, organization: 102, name_en: `Entity ${id}`, name_ru: `Сущность ${id}` },
      fields,
      data: Object.fromEntries(fields.map((field, index) => [field.name_en, records.map(([technicalId, ...values]) => ({ id: technicalId, type: 'integer', value: values[index] ?? '' }))])),
    }
  }
  const scopes = [
    make(1, 0, [], [[10, '1']]), // plant
    make(2, 1, [1, 4], [[20, '1', '@record:10', '@record:40']]), // product
    make(3, 2, [2], [[30, '5', '@record:20']]), // sample
    make(4, 0, [], [[40, '1'], [41, '2']]), // batches
    make(5, 0, [], [[50, '1']]), // heat
    make(6, 5, [5], [[60, '1', '@record:50'], [61, '2', '@record:50'], [62, '3', '@record:50']]), // billets
    make(7, 4, [4, 6], [[70, '1', '@record:40', '@record:60'], [71, '2', '@record:40', '@record:61'], [72, '3', '@record:41', '@record:62']]), // composition
  ]
  const result = buildGraphReport(scopes, scopes.flatMap(scope => scope.fields))
  const samples = result.rows.filter(row => row.recordIds?.[3] === 30)
  expect(samples).toHaveLength(2)
  expect(samples.map(row => row.recordIds?.[6]).sort()).toEqual([60, 61])
  expect(samples.every(row => row.recordIds?.[1] === 10 && row.recordIds?.[2] === 20 && row.recordIds?.[4] === 40 && row.recordIds?.[5] === 50)).toBe(true)
  expect(samples.every(row => row.values['3:0:5']?.value === '5')).toBe(true)
  expect(result.rows.some(row => row.recordIds?.[7] === 72 && row.recordIds?.[3] == null)).toBe(true)
})
