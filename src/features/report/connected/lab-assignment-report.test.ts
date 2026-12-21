import { expect, it } from 'vitest'
import type { LabWorkspace } from '../../../entities/request/model/lab-request'
import { labAssignmentReport } from './lab-assignment-report'

function fixture(): LabWorkspace {
  return {
    nodes: [{ id: 4, pre_made_structure_elements: [{ id: 88, group: 4, name_ru: 'Растяжение' }] }],
    fields: [{ id: 1, group: 3, relation_target_id: 2 }, { id: 2, group: 2, relation_target_id: 1 }, { id: 9, group: 4, name_ru: 'Предел текучести, МПа' }],
    records: [
      { id: 99, nodeId: 3, values: { 1: '@record:10' } }, { id: 111, nodeId: 3, values: { 1: '@record:20' } },
      { id: 10, nodeId: 2, values: { 2: '@record:1' } }, { id: 20, nodeId: 2, values: { 2: '@record:2' } },
      { id: 1, nodeId: 1, label: 'Партия 1', values: {} }, { id: 2, nodeId: 1, label: 'Партия 2', values: {} }, { id: 3, nodeId: 8, label: 'Новая плавка без проб', values: {} },
    ],
    samples: [{ id: 'sample-9', code: 'PRB-2026-000009', recordId: 99, marking: 'Метка 9' }, { id: 'sample-11', code: 'PRB-2026-000011', recordId: 111, marking: 'Метка 11' }],
    requests: [{ id: 'req-1', number: 'ЗИ-Б-00001', stageId: 'done', values: { title: 'Проверка' }, settings: { stages: [{ id: 'done', label: 'Завершена' }] }, objects: [{ nodeId: 1, recordId: 1 }, { nodeId: 1, recordId: 2 }, { nodeId: 8, recordId: 3 }], assignments: [{ id: 'line', tabId: 88, fieldIds: [9], sampleIds: ['sample-9', 'sample-11'], note: 'Программа работ' }] }],
  } as unknown as LabWorkspace
}
it('reports the completed request and one assignment per sample, without cross joining unrelated objects', () => {
  const data = fixture(), before = JSON.stringify(data)
  const result = labAssignmentReport(data)
  expect(result.rows).toHaveLength(2)
  expect(result.rows.map(row => row.values.sample.value)).toEqual(['9', '11'])
  expect(result.rows.every(row => row.values.request.value === 'ЗИ-Б-00001' && row.values.study.value === 'Растяжение' && row.values.stage.value === 'Завершена')).toBe(true)
  expect(result.rows.map(row => row.values.objects.value)).toEqual(['Партия 1', 'Партия 2'])
  expect(JSON.stringify(data)).toBe(before)
})
it('preserves an assignment when linked sample or schema data become unavailable', () => {
  const data = fixture()
  data.samples = data.samples.slice(1)
  data.nodes = []
  const rows = labAssignmentReport(data).rows
  expect(rows).toHaveLength(2)
  expect(rows[0].values.sample.value).toBe('Проба недоступна')
  expect(rows.every(row => row.unresolved)).toBe(true)
})

it('reports only explicitly assigned objects even when other selected objects share the sample', () => {
  const data = fixture()
  data.records.push({ id: 4, nodeId: 1, label: 'Другой объект той же пробы', tabId: null, values: {} })
  data.fields.push({ id: 55, group: 3, structure_element: 0, name_en: 'Additional link', name_ru: 'Связь', type: 'integer', relation_target_id: 1 })
  data.records.find(row => row.id === 99)!.values['55'] = '@record:4'
  data.requests[0].objects.push({ nodeId: 1, recordId: 4 })
  data.requests[0].assignments[0].objectIds = [1, 2]
  expect(labAssignmentReport(data).rows.map(row => row.values.objects.value)).toEqual(['Партия 1', 'Партия 2'])
})
