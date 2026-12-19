import { expect, it } from 'vitest'
import type { AdminPanelGroup, AdminPanelNode } from '../../../../entities/admin/model/types'
import { batchBilletJunction, originRecordData, parseOriginRecordRef, remapOriginValues, removeOriginDraft, type OriginDraftRecord } from './origin-record'
const field = (id: number, group: number, name: string, target?: number): AdminPanelGroup => ({ id, group, structure_element: 0, name_en: name, name_ru: name, type: target ? 'integer' : 'string', demo_relation_target_id: target })
it('preserves record and directory references, excludes automatic ID and tab fields', () => {
  const fields = [field(1, 3, 'Identifier'), field(2, 3, 'Plant', 1), field(3, 3, 'Steel'), { ...field(4, 3, 'Tab'), structure_element: 9 }]
  expect(originRecordData(fields, 3, { '1': '999', '2': '@record:42', '3': '@directory:steel-1', '4': 'hidden' })).toEqual({ Plant: { type: 'integer', value: '@record:42' }, Steel: { type: 'string', value: '@directory:steel-1' } })
})
it('discovers the batch composition from actual schema links only', () => {
  const nodes = [{ id: 1, name_ru: 'Партия труб' }, { id: 2, name_ru: 'Заготовка или слиток' }, { id: 3, name_ru: 'Заготовки партии' }] as AdminPanelNode[]
  const fields = [field(1, 3, 'Identifier'), field(2, 3, 'Batch', 1), field(3, 3, 'Billet', 2)]
  expect(batchBilletJunction(nodes, fields, 1)?.node.id).toBe(3)
  expect(batchBilletJunction(nodes, fields, 99)).toBeNull()
  expect(batchBilletJunction(nodes, [...fields, field(4, 3, 'Extra required data')], 1)).toBeNull()
})

it('replaces temporary identities after commit without changing free text or field identities', () => {
  expect(parseOriginRecordRef('@record:-2')).toBe(-2)
  expect(remapOriginValues({ 'constructor-root-node': '55', 'constructor-root-record': '-2', 'constructor-record-55': '-2', 'constructor-value-8': '@record:-1', note: '@record:-1', 'custom-constructor-8': 'Новая запись' }, { '-1': 100, '-2': 101 })).toEqual({ 'constructor-root-node': '55', 'constructor-root-record': '101', 'constructor-record-55': '101', 'constructor-value-8': '@record:100', note: '@record:-1', 'custom-constructor-8': 'Новая запись' })
})

it('deletes only draft identities and clears dependent references and composition rows', () => {
  const fields = [field(1, 1, 'Name'), field(2, 2, 'Name'), field(3, 2, 'Plant', 1), field(4, 3, 'Batch', 4), field(5, 3, 'Billet', 1)]
  const drafts: OriginDraftRecord[] = [{ id: -1, nodeId: 1, values: { '1': 'New' } }, { id: -2, nodeId: 2, values: { '3': '@record:-1', '2': 'Product' } }, { id: -3, nodeId: 3, values: { '4': '@record:50', '5': '@record:-1' } }]
  expect(removeOriginDraft(drafts, 50, fields)).toBe(drafts)
  const result = removeOriginDraft(drafts, -1, fields)
  expect(result).toEqual([{ id: -2, nodeId: 2, values: { '2': 'Product', '3': '' } }])
  expect(drafts[1].values['3']).toBe('@record:-1')
})
