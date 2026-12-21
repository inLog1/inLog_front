import { describe, expect, it } from 'vitest'
import { synchronizeConstructorValues, type ConstructorSyncData } from './constructor-sync'
import type { SampleRegistryField } from './registry-config'

const configured: SampleRegistryField[] = [{ id: 'custom-constructor-10', label: 'Завод', type: 'constructor', source: 'constructor', section: 'origin', visible: true, sortable: true, filterable: true, constructorNodeId: 1, constructorFieldId: 10 }]
function fixture(): ConstructorSyncData {
  return {
    nodes: [
      { id: 1, name_en: 'Plant', name_ru: 'Завод-заказчик', organization: 102, parent: 0, related_groups: [] },
      { id: 2, name_en: 'Sample', name_ru: 'Проба', organization: 102, parent: 0, related_groups: [1] },
    ],
    fields: [
      { id: 10, group: 1, name_en: 'Name', name_ru: 'Название', structure_element: 0, type: 'string' },
      { id: 20, group: 2, name_en: 'Plant', name_ru: 'Завод', structure_element: 0, type: 'integer', relation_target_id: 1 },
    ],
    records: {
      1: [{ id: 100, label: 'Новый завод', tabId: null, values: { '10': 'Обновлённое название' } }, { id: 101, label: 'Другой завод', tabId: null, values: { '10': 'Другой завод' } }],
      2: [{ id: 200, label: 'Проба 1', tabId: null, values: { '20': '@record:100' } }],
    },
    directories: {},
  }
}
const saved = { 'constructor-record-1': '100', 'constructor-record-2': '200', 'custom-constructor-10': 'Старое название', manual: 'Сохраняем' }

describe('sample constructor synchronization', () => {
  it('updates existing samples without root metadata and preserves manual values', () => {
    const result = synchronizeConstructorValues(saved, configured, fixture())
    expect(result['custom-constructor-10']).toBe('Обновлённое название')
    expect(result['constructor-root-record']).toBe('200')
    expect(result.manual).toBe('Сохраняем')
  })
  it('follows a changed relation instead of using the previously selected plant', () => {
    const data = fixture()
    data.records[2][0].values['20'] = '@record:101'
    const result = synchronizeConstructorValues(saved, configured, data)
    expect(result['custom-constructor-10']).toBe('Другой завод')
    expect(result['constructor-record-1']).toBe('101')
  })
  it('does not attach a different record when the root was deleted', () => {
    const data = fixture()
    data.records[2] = []
    const previous = { ...saved, 'constructor-root-node': '2', 'constructor-root-record': '200' }
    const result = synchronizeConstructorValues(previous, configured, data)
    expect(result['custom-constructor-10']).toContain('удалены')
    expect(result['constructor-record-1']).toBeUndefined()
    expect(result['constructor-root-record']).toBe('200')
  })
  it('resolves updated directory labels and terminates cyclic references', () => {
    const data = fixture()
    data.records[1][0].values['10'] = '@directory:steel'
    data.records[1][0].values['11'] = '@record:200'
    data.fields.push({ id: 11, group: 1, name_en: 'Back', name_ru: 'Обратная связь', structure_element: 0, type: 'integer', relation_target_id: 2 })
    data.directories.steel = 'Новое значение справочника'
    expect(synchronizeConstructorValues(saved, configured, data)['custom-constructor-10']).toBe('Новое значение справочника')
  })
  it('leaves independent samples untouched', () => {
    const manual = { manual: 'Без связи' }
    expect(synchronizeConstructorValues(manual, configured, fixture())).toBe(manual)
  })
})
it('resolves a billet through a unique composition row', () => {
  const data = fixture()
  data.nodes.push({ id: 3, name_en: 'Billet', name_ru: 'Заготовка', organization: 102, parent: 0, related_groups: [] }, { id: 4, name_en: 'Composition', name_ru: 'Состав', organization: 102, parent: 1, related_groups: [1, 3] })
  data.fields.push({ id: 30, group: 3, name_en: 'Number', name_ru: 'Номер', structure_element: 0, type: 'string' }, { id: 40, group: 4, name_en: 'Plant', name_ru: 'Завод', structure_element: 0, type: 'integer', relation_target_id: 1 }, { id: 41, group: 4, name_en: 'Billet', name_ru: 'Заготовка', structure_element: 0, type: 'integer', relation_target_id: 3 })
  data.records[3] = [{ id: 300, label: 'Заготовка', tabId: null, values: { '30': 'ЗАГ-01' } }]
  data.records[4] = [{ id: 400, label: 'Состав', tabId: null, values: { '40': '@record:100', '41': '@record:300' } }]
  const field = { ...configured[0], id: 'custom-billet', constructorNodeId: 3, constructorFieldId: 30 }
  const result = synchronizeConstructorValues({ ...saved, 'custom-billet': 'Старое' }, [...configured, field], data)
  expect(result['custom-billet']).toBe('ЗАГ-01')
  expect(result['constructor-record-3']).toBe('300')
})
