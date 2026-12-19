import { expect, it } from 'vitest'
import type { AdminPanelGroup, AdminPanelNode } from '../../../../entities/admin/model/types'
import { buildConstructorEntry, constructorEntryConfig } from './constructor-entry'
import { defaultSampleRegistryConfig } from './registry-config'
const nodes = ['Завод-заказчик', 'Плавка', 'Заготовка или слиток', 'Партия труб', 'Изделие / заготовка', 'Проба', 'Заготовки партии'].map((name_ru, index) => ({ id: index + 1, name_ru, name_en: name_ru, parent: 0, related_groups: [], organization: 102 })) as AdminPanelNode[]
let id = 0
const f = (group: number, name_ru: string, target?: number): AdminPanelGroup => ({ id: ++id, group, name_ru, name_en: name_ru, structure_element: 0, type: 'string', relation_target_id: target })
const fields = [f(1, 'Название'), f(2, 'Номер'), f(3, 'Номер'), f(3, 'Плавка', 2), f(4, 'Номер'), f(5, 'Наименование / обозначение'), f(5, 'Завод', 1), f(5, 'Партия', 4), f(5, 'Плавка', 2), f(6, 'Тип пробы'), f(6, 'Вид пробы'), f(7, 'Партия', 4), f(7, 'Заготовка', 3)]
it('uses one configured field set for registration, registry and new linked records', () => {
  const config = constructorEntryConfig(defaultSampleRegistryConfig(), nodes, fields, fields.filter(field => !field.relation_target_id).map(field => field.id))
  expect(config.fields.find(field => field.id === 'field')?.constructorNodeId).toBe(1)
  expect(config.fields.find(field => field.id === 'well')?.constructorNodeId).toBe(5)
  const values = Object.fromEntries(config.fields.filter(field => field.constructorFieldId).map(field => [field.id, 'Value ' + field.constructorFieldId]))
  const origin = buildConstructorEntry(config, nodes, fields, values)
  expect(origin.draftRecords).toHaveLength(6)
  expect(origin.nodeId).toBe(6)
  expect(origin.draftRecords.find(row => row.nodeId === 5)?.values[String(fields.find(field => field.group === 5 && field.relation_target_id === 1)!.id)]).toMatch(/^@record:-/)
  expect(Object.keys(origin.values)).toHaveLength(2)
})
it('does not create optional entities after clearing their fields', () => {
  const config = constructorEntryConfig(defaultSampleRegistryConfig(), nodes, fields, fields.filter(field => !field.relation_target_id).map(field => field.id))
  const origin = buildConstructorEntry(config, nodes, fields, { field: 'Plant', well: 'Product' })
  expect(origin.draftRecords.map(row => row.nodeId).sort()).toEqual([1, 5, 6])
})
