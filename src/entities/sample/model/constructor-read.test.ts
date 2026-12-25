import { describe, expect, it } from 'vitest'
import type { AdminPanelGroup, AdminPanelNode } from '../../admin/model/types'
import { constructorReadBranch, constructorReadRoot, describeConstructorRead, resolveConstructorReadValues } from './constructor-read'
import type { ConstructorReadBinding, SampleRegistryField } from './registry-config'
import { schemaCustomValues, schemaFieldReadonly, validateSampleSchema } from './sample-schema'
import { defaultSampleRegistryConfig } from './registry-config'
import type { ConstructorSyncRecord } from './constructor-sync'

const nodes = [
  { id: 1, name_ru: 'Проба', template_key: 'steel-node-7' },
  { id: 2, name_ru: 'Изделие' },
  { id: 3, name_ru: 'Плавка' },
  { id: 4, name_ru: 'Испытания' },
].map(node => ({ name_en: node.name_ru, parent: 0, related_groups: [], organization: 102, ...node })) as AdminPanelNode[]
const f = (id: number, group: number, name_ru: string, extra: Partial<AdminPanelGroup> = {}): AdminPanelGroup => ({ id, group, name_ru, name_en: name_ru, structure_element: 0, type: 'string', ...extra })
const fields = [
  f(10, 1, 'ID изделие', { relation_target_id: 2 }), f(11, 1, 'Альтернативное изделие', { relation_target_id: 2 }),
  f(12, 2, 'Марка стали'), f(13, 2, 'Номер'), f(14, 2, 'ID плавка', { relation_target_id: 3 }),
  f(15, 3, 'Марка стали'), f(16, 4, 'ID проба', { relation_target_id: 1 }),
  f(17, 1, 'Цикл', { relation_target_id: 1 }), f(18, 1, 'Множественная цель', { relation_target_ids: [2, 3] }),
  f(19, 2, 'Список', { type: 'dropdown', directory_id: 'dir' }),
]
const schema = { nodes, fields }
const productStep = { fieldId: 10, targetNodeId: 2, targetTabId: null }
const alternativeStep = { fieldId: 11, targetNodeId: 2, targetTabId: null }
const meltStep = { fieldId: 14, targetNodeId: 3, targetTabId: null }
const binding = (fieldId: number, steps: ConstructorReadBinding['steps']): ConstructorReadBinding => ({ rootNodeId: 1, steps, fieldId })
function linked(id: string, read: ConstructorReadBinding, type: SampleRegistryField['type'] = 'text'): SampleRegistryField {
  return { id, label: id, type, source: 'constructor', section: 'origin', constructorRead: read, visible: true, filterable: true, sortable: true }
}
const row = (id: number, values: Record<string,string>, tabId: number | null = null): ConstructorSyncRecord => ({ id, label: 'record', tabId, values })
const records = {
  1: [row(100, { '10': '@record:200', '11': '@record:201' })],
  2: [row(200, { '12': 'A', '13': 'P-200', '14': '@record:300', '19': '@directory:item' }), row(201, { '12': 'B', '13': 'P-201' })],
  3: [row(300, { '15': 'C' })],
  4: [row(400, { '16': '@record:100' }), row(401, { '16': '@record:100' })],
}
const root = { nodeId: 1, recordId: 100 }
describe('explicit read paths', () => {
  it('suggests a legacy sample root without the template key, but resolution is always by explicit ID', () => {
    const legacy = { ...schema, nodes: nodes.map(node => ({ ...node, template_key: undefined })) }
    expect(constructorReadRoot(legacy)).toBe(1)
    expect(describeConstructorRead(legacy, binding(12, [productStep]))?.field.id).toBe(12)
    const renamed = { ...legacy, nodes: legacy.nodes.map(node => node.id === 1 ? { ...node, name_ru: 'Образец', name_en: 'Specimen' } : node) }
    expect(constructorReadRoot(renamed)).toBeUndefined()
    expect(describeConstructorRead(renamed, binding(12, [productStep]))?.field.id).toBe(12)
    expect(resolveConstructorReadValues(renamed, records, root, [linked('custom-grade', binding(12, [productStep]))], () => undefined)).toEqual({ 'custom-grade': 'A' })
    expect(resolveConstructorReadValues(renamed, records, { nodeId: 2, recordId: 200 }, [linked('custom-grade', binding(12, [productStep]))], () => undefined)).toEqual({ 'custom-grade': '' })
    expect(constructorReadRoot({ ...legacy, nodes: [...legacy.nodes, { ...legacy.nodes[0], id: 20 }] })).toBeUndefined()
  })
  it('resolves shared prefixes consistently, even in a different order and with the same target entity via a different relation', () => {
    const items = [
      linked('custom-grade', binding(12, [productStep])),
      linked('custom-number', binding(13, [productStep])),
      linked('custom-other', binding(12, [alternativeStep])),
      linked('custom-melt', binding(15, [productStep, meltStep])),
      linked('custom-list', binding(19, [productStep]), 'select'),
    ]
    const expected = { 'custom-grade': 'A', 'custom-number': 'P-200', 'custom-other': 'B', 'custom-melt': 'C', 'custom-list': 'Actual label' }
    const label = (dir: string, id: string) => dir === 'dir' && id === 'item' ? 'Actual label' : undefined
    expect(resolveConstructorReadValues(schema, records, root, items, label)).toEqual(expected)
    expect(resolveConstructorReadValues(schema, records, root, [...items].reverse(), label)).toEqual(expected)
    expect(resolveConstructorReadValues(schema, records, root, items, () => undefined)['custom-list']).toBe('')
  })
  it('never follows unrelated, cyclic, reverse, or polymorphic links', () => {
    expect(constructorReadBranch(schema, 1, []).links.map(item => item.step.fieldId)).toEqual([10, 11])
    expect(describeConstructorRead(schema, binding(15, [productStep]))).toBeUndefined()
    expect(describeConstructorRead(schema, binding(16, []))).toBeUndefined()
    expect(describeConstructorRead(schema, binding(12, [{ ...productStep, targetNodeId: 3 }]))).toBeUndefined()
    expect(describeConstructorRead(schema, binding(12, [{ ...productStep, targetTabId: 7 }]))).toBeUndefined()
  })
  it('returns empty rather than substituting a different record if root, record, or relation disappeared or is ambiguous', () => {
    const items = [linked('custom-grade', binding(12, [productStep]))]
    for (const broken of [
      { ...records, 1: [row(100, { '10': '@record:999' })] },
      { ...records, 1: [row(100, { '10': '@record:300' })] },
      { ...records, 2: [row(200, { '12': 'A' }, 9), records[2][1]] },
      { ...records, 2: [...records[2], row(200, { '12': 'Ambiguous' })] },
    ]) expect(resolveConstructorReadValues(schema, broken, root, items, () => undefined)).toEqual({ 'custom-grade': '' })
    expect(resolveConstructorReadValues(schema, records, undefined, items, () => undefined)).toEqual({ 'custom-grade': '' })
  })
  it('never includes projected fields in local sample writes or mandatory validation', () => {
    const field = { ...linked('custom-read', binding(12, [productStep])), required: true }
    const config = { ...defaultSampleRegistryConfig(), fields: [field] }
    expect(schemaFieldReadonly(field, {})).toBe(true)
    expect(validateSampleSchema(config, {})).toEqual({})
    expect(schemaCustomValues(config, { 'custom-read': 'injected' })).toEqual({})
  })
})
