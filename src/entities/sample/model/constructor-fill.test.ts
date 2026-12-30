import { describe, expect, it } from 'vitest'
import type { AdminPanelGroup, AdminPanelNode } from '../../admin/model/types'
import { assignConstructorFillRecord, buildBatchConstructorFillOrigin, buildConstructorFillOrigin, constructorFillCompatibleRecords, constructorFillDraftIds, constructorFillEditRegistryField, constructorFillEnabled, constructorFillInheritedState, constructorFillMissing, constructorFillNeedsSetup, constructorFillRegistryValues, constructorFillReplaceChoice, constructorFillSlots, constructorFillUnselected, constructorFillWritable, constructorPathKey, emptyConstructorFillState, type ConstructorFillState } from './constructor-fill'
import type { SampleRegistryConfig, SampleRegistryField } from './registry-config'
import { defaultSampleRegistryConfig, resolveSampleConstructorRoot, sampleConstructorRootNodeId, sampleConstructorSuggestedRootNodeId } from './registry-config'

const nodes = [
  { id: 1, name_ru: 'Specimen', name_en: 'Specimen' },
  { id: 2, name_ru: 'Hole', name_en: 'Hole' },
  { id: 3, name_ru: 'Pad', name_en: 'Pad' },
  { id: 4, name_ru: 'Area', name_en: 'Area' },
].map(node => ({ parent: 0, related_groups: [], organization: 102, ...node })) as AdminPanelNode[]
const f = (id: number, group: number, name_ru: string, extra: Partial<AdminPanelGroup> = {}): AdminPanelGroup => ({ id, group, name_ru, name_en: name_ru, structure_element: 0, type: 'string', ...extra })
const fields = [
  f(10, 1, 'Hole link', { type: 'integer', relation_target_id: 2 }),
  f(11, 2, 'Hole name'),
  f(12, 2, 'Pad link', { type: 'integer', relation_target_id: 3 }),
  f(13, 3, 'Pad name'),
  f(14, 3, 'Area link', { type: 'integer', relation_target_id: 4 }),
  f(15, 4, 'Area name'),
  f(16, 1, 'Alt hole', { type: 'integer', relation_target_id: 2 }),
]
const schema = { nodes, fields }
const fill = (id: string, fieldId: number, steps: SampleRegistryField['constructorRead'] extends infer T ? T extends { steps: infer S } ? S : never : never): SampleRegistryField => ({
  id, label: id, type: 'text', source: 'constructor', section: 'origin', visible: true, filterable: true, sortable: true,
  constructorRead: { rootNodeId: 1, steps, fieldId }, constructorFill: true,
})
const hole = { fieldId: 10, targetNodeId: 2, targetTabId: null }
const pad = { fieldId: 12, targetNodeId: 3, targetTabId: null }
const area = { fieldId: 14, targetNodeId: 4, targetTabId: null }
const config = (): SampleRegistryConfig => ({
  ...defaultSampleRegistryConfig(),
  constructorRootNodeId: 1,
  fields: [
    fill('custom-area', 15, [hole, pad, area]),
    fill('custom-pad', 13, [hole, pad]),
    fill('custom-hole', 11, [hole]),
  ],
})

describe('constructor fill slots', () => {
  it('fills constructor projections during registration unless display-only is explicit', () => {
    const field = fill('custom-hole', 11, [hole])
    expect(constructorFillEnabled(field)).toBe(true)
    expect(constructorFillEnabled({ ...field, constructorFill: undefined })).toBe(true)
    expect(constructorFillEnabled({ ...field, constructorFill: false })).toBe(false)
    expect(constructorFillSlots(schema, { ...config(), fields: [{ ...field, constructorFill: undefined }] }).some(slot => slot.attributes.some(item => item.registryFieldId === field.id))).toBe(true)
  })

  it('builds one slot per path prefix, independent of field order, and keeps a second relation as a different path', () => {
    const slots = constructorFillSlots(schema, config())
    expect(slots.map(slot => slot.nodeId)).toEqual([4, 3, 2, 1])
    expect(constructorFillSlots(schema, { ...config(), fields: [...config().fields].reverse() }).map(slot => slot.key)).toEqual(slots.map(slot => slot.key))
    const shared = slots.find(slot => slot.nodeId === 2)!
    expect(shared.attributes.map(item => item.fieldId)).toEqual([11])
    const other = constructorFillSlots(schema, { ...config(), fields: [...config().fields, fill('custom-alt', 11, [{ fieldId: 16, targetNodeId: 2, targetTabId: null }])] })
    expect(other.filter(slot => slot.nodeId === 2)).toHaveLength(2)
  })

  it('filters children by the selected parent record and resets incompatible descendants', () => {
    const slots = constructorFillSlots(schema, config())
    const areaSlot = slots.find(slot => slot.nodeId === 4)!
    const padSlot = slots.find(slot => slot.nodeId === 3)!
    const holeSlot = slots.find(slot => slot.nodeId === 2)!
    let state = emptyConstructorFillState(slots)
    state = { ...state, [areaSlot.key]: { mode: 'existing', recordId: 40, values: {} } }
    const pads = [
      { id: 30, label: 'Pad A', tabId: null, values: { '14': '@record:40' } },
      { id: 31, label: 'Pad B', tabId: null, values: { '14': '@record:41' } },
    ]
    expect(constructorFillCompatibleRecords(padSlot, pads, state).map(row => row.id)).toEqual([30])
    state = assignConstructorFillRecord(slots, { ...state, [padSlot.key]: { mode: 'existing', recordId: 30, values: {} }, [holeSlot.key]: { mode: 'existing', recordId: 20, values: {} } }, areaSlot.key, 41, { 4: [{ id: 40, label: 'A', tabId: null, values: {} }, { id: 41, label: 'B', tabId: null, values: {} }], 3: pads, 2: [{ id: 20, label: 'H', tabId: null, values: { '12': '@record:30' } }] })
    expect(state[padSlot.key]?.recordId).toBeUndefined()
    expect(state[holeSlot.key]?.recordId).toBeUndefined()
    const createdParent = constructorFillReplaceChoice(slots, { ...emptyConstructorFillState(slots), [areaSlot.key]: { mode: 'existing', recordId: 40, values: {} }, [padSlot.key]: { mode: 'existing', recordId: 30, values: {} }, [holeSlot.key]: { mode: 'existing', recordId: 20, values: {} } }, areaSlot.key, { mode: 'create', recordId: -4, values: { '15': 'South' } }, { 4: [{ id: 40, label: 'A', tabId: null, values: {} }, { id: 41, label: 'B', tabId: null, values: {} }], 3: pads, 2: [{ id: 20, label: 'H', tabId: null, values: { '12': '@record:30' } }] })
    expect(createdParent[padSlot.key]?.recordId).toBeUndefined()
    expect(createdParent[holeSlot.key]?.recordId).toBeUndefined()
  })

  it('keeps a new root draft id after parent records are chosen', () => {
    const slots = constructorFillSlots(schema, config())
    const areaSlot = slots.find(slot => slot.nodeId === 4)!
    const padSlot = slots.find(slot => slot.nodeId === 3)!
    const holeSlot = slots.find(slot => slot.nodeId === 2)!
    const root = slots.find(slot => slot.nodeId === 1)!
    const drafts = constructorFillDraftIds(slots)
    const records = {
      4: [{ id: 40, label: 'A', tabId: null, values: {} }],
      3: [{ id: 30, label: 'P', tabId: null, values: { '14': '@record:40' } }],
      2: [{ id: 20, label: 'H', tabId: null, values: { '12': '@record:30' } }],
    }
    let state = emptyConstructorFillState(slots)
    state = constructorFillReplaceChoice(slots, state, root.key, { mode: 'create', recordId: drafts[root.key], values: { '99': 'S-1' } }, records)
    state = assignConstructorFillRecord(slots, state, areaSlot.key, 40, records)
    state = assignConstructorFillRecord(slots, state, padSlot.key, 30, records)
    state = constructorFillReplaceChoice(slots, state, holeSlot.key, { mode: 'create', recordId: drafts[holeSlot.key], values: { '11': 'H-125' } }, records)
    expect(state[root.key]?.recordId).toBe(drafts[root.key])
    expect(constructorFillMissing(schema, slots, state)).toBeUndefined()
  })

  it('reuses existing IDs and creates only missing drafts for a partial chain', () => {
    const slots = constructorFillSlots(schema, config())
    const areaSlot = slots.find(slot => slot.nodeId === 4)!
    const padSlot = slots.find(slot => slot.nodeId === 3)!
    const holeSlot = slots.find(slot => slot.nodeId === 2)!
    const root = slots.find(slot => slot.nodeId === 1)!
    const state: ConstructorFillState = {
      ...emptyConstructorFillState(slots),
      [areaSlot.key]: { mode: 'existing', recordId: 40, values: {} },
      [padSlot.key]: { mode: 'existing', recordId: 30, values: {} },
      [holeSlot.key]: { mode: 'create', recordId: -3, values: { '11': 'H-125' } },
      [root.key]: { mode: 'create', recordId: -1, values: {} },
    }
    const origin = buildConstructorFillOrigin(schema, config(), state)
    expect(origin.fill).toBe(true)
    expect(origin.draftRecords.map(draft => draft.nodeId).sort()).toEqual([1, 2])
    expect(origin.draftRecords.find(draft => draft.nodeId === 2)?.values['12']).toBe('@record:30')
    expect(origin.draftRecords.find(draft => draft.nodeId === 1)?.values['10']).toBe('@record:-3')
    expect(constructorPathKey(1, [hole, pad])).toBe(padSlot.key)
  })

  it('maps fill attributes onto registry fields and writes manual edits into a new draft', () => {
    const slots = constructorFillSlots(schema, config())
    const holeSlot = slots.find(slot => slot.nodeId === 2)!
    const holeField = config().fields.find(field => field.id === 'custom-hole')!
    const records = { 2: [{ id: 20, label: 'H', tabId: null, values: { '11': 'H-1' } }] }
    const existing = assignConstructorFillRecord(slots, emptyConstructorFillState(slots), holeSlot.key, 20, records)
    expect(constructorFillRegistryValues(slots, existing, records)['custom-hole']).toBe('H-1')
    const ignored = constructorFillEditRegistryField(slots, existing, holeField, 'H-125', records)
    expect(ignored[holeSlot.key]).toMatchObject({ mode: 'existing', recordId: 20 })
    expect(constructorFillRegistryValues(slots, ignored, records)['custom-hole']).toBe('H-1')
    const created = constructorFillReplaceChoice(slots, existing, holeSlot.key, { mode: 'create', recordId: -3, values: {} }, records)
    const edited = constructorFillEditRegistryField(slots, created, holeField, 'H-125', records)
    expect(edited[holeSlot.key]).toMatchObject({ mode: 'create', values: { '11': 'H-125' } })
    expect(constructorFillRegistryValues(slots, edited, records)['custom-hole']).toBe('H-125')
    expect(records[2][0].values['11']).toBe('H-1')
  })

  it('does not build fill slots when the old registration mode is also enabled', () => {
    expect(constructorFillSlots(schema, { ...config(), constructorRegistration: { nodeIds: [1] } })).toEqual([])
  })

  it('resolves a unique binding root when constructorRootNodeId is absent', () => {
    const legacy = { ...config(), constructorRootNodeId: undefined }
    expect(sampleConstructorRootNodeId(legacy)).toBeUndefined()
    expect(sampleConstructorSuggestedRootNodeId(legacy)).toBe(1)
    expect(resolveSampleConstructorRoot(legacy, { nodes: schema.nodes })).toEqual({ status: 'ok', nodeId: 1 })
    expect(constructorFillSlots(schema, legacy).map(slot => slot.nodeId)).toEqual([4, 3, 2, 1])
    expect(constructorFillNeedsSetup(legacy, schema)).toBe(false)
    expect(constructorFillNeedsSetup(config(), schema)).toBe(false)
  })

  it('rejects mixed binding roots and a root that disagrees with the steel sample entity', () => {
    const mixed = {
      ...config(),
      constructorRootNodeId: undefined,
      fields: [...config().fields, { ...fill('custom-other', 11, []), constructorRead: { rootNodeId: 2, steps: [], fieldId: 11 } }],
    }
    expect(resolveSampleConstructorRoot(mixed, { nodes: schema.nodes })).toEqual({ status: 'ambiguous' })
    expect(constructorFillSlots(schema, mixed)).toEqual([])
    const steelSchema = { ...schema, nodes: schema.nodes.map(node => node.id === 1 ? { ...node, template_key: 'steel-node-7' } : node) }
    const relatedRoot = {
      ...config(),
      constructorRootNodeId: undefined,
      fields: config().fields.map(field => ({ ...field, constructorRead: { ...field.constructorRead!, rootNodeId: 2, steps: [] } })),
    }
    expect(resolveSampleConstructorRoot(relatedRoot, { nodes: steelSchema.nodes })).toEqual({ status: 'mismatch', nodeId: 2, expectedNodeId: 1 })
    expect(constructorFillSlots(steelSchema, relatedRoot)).toEqual([])
    expect(resolveSampleConstructorRoot(config(), { nodes: schema.nodes, sampleBindingNodeIds: [2] })).toEqual({ status: 'mismatch', nodeId: 1, expectedNodeId: 2 })
  })

  it('defaults new registration to creating related records and keeps existing records read-only', () => {
    const slots = constructorFillSlots(schema, config())
    const holeSlot = slots.find(slot => slot.nodeId === 2)!
    const holeField = config().fields.find(field => field.id === 'custom-hole')!
    const created = emptyConstructorFillState(slots)
    expect(created[holeSlot.key]).toMatchObject({ mode: 'create' })
    expect(constructorFillWritable(slots, created, holeField)).toBe(true)
    expect(constructorFillUnselected(slots, created, holeField)).toBe(false)
    const edited = constructorFillEditRegistryField(slots, created, holeField, 'H-125', {})
    expect(edited[holeSlot.key]).toMatchObject({ mode: 'create', values: { '11': 'H-125' } })
    const existingOnly = emptyConstructorFillState(slots, { canCreate: false })
    expect(existingOnly[holeSlot.key]).toMatchObject({ mode: 'existing' })
    expect(constructorFillWritable(slots, existingOnly, holeField)).toBe(false)
    expect(constructorFillUnselected(slots, existingOnly, holeField)).toBe(true)
    const records = { 2: [{ id: 20, label: 'H', tabId: null, values: { '11': 'H-1' } }] }
    const selected = assignConstructorFillRecord(slots, existingOnly, holeSlot.key, 20, records)
    expect(constructorFillWritable(slots, selected, holeField)).toBe(false)
    expect(constructorFillUnselected(slots, selected, holeField)).toBe(false)
    expect(constructorFillRegistryValues(slots, selected, records)['custom-hole']).toBe('H-1')
    const switched = constructorFillReplaceChoice(slots, selected, holeSlot.key, { mode: 'create', recordId: constructorFillDraftIds(slots)[holeSlot.key], values: {} }, records)
    expect(constructorFillWritable(slots, switched, holeField)).toBe(true)
  })

  it('keeps attributes of one related entity in a single draft record', () => {
    const holeNote = f(17, 2, 'Hole note')
    const schemaWithNote = { nodes, fields: [...fields, holeNote] }
    const twoFields = {
      ...config(),
      fields: [...config().fields, fill('custom-hole-note', 17, [hole])],
    }
    const slots = constructorFillSlots(schemaWithNote, twoFields)
    const holeSlot = slots.find(slot => slot.nodeId === 2)!
    expect(slots.filter(slot => slot.nodeId === 2)).toHaveLength(1)
    expect(holeSlot.attributes.map(item => item.fieldId).sort()).toEqual([11, 17])
    const drafts = constructorFillDraftIds(slots)
    const filled: ConstructorFillState = {
      ...emptyConstructorFillState(slots),
      [slots.find(slot => slot.nodeId === 4)!.key]: { mode: 'create', recordId: drafts[slots.find(slot => slot.nodeId === 4)!.key], values: { '15': 'South' } },
      [slots.find(slot => slot.nodeId === 3)!.key]: { mode: 'create', recordId: drafts[slots.find(slot => slot.nodeId === 3)!.key], values: { '13': 'Pad-1' } },
      [holeSlot.key]: { mode: 'create', recordId: drafts[holeSlot.key], values: { '11': 'H-9', '17': 'note' } },
    }
    const origin = buildConstructorFillOrigin(schemaWithNote, twoFields, filled)
    expect(origin.draftRecords.filter(draft => draft.nodeId === 2)).toHaveLength(1)
    expect(origin.draftRecords.find(draft => draft.nodeId === 2)?.values).toMatchObject({ '11': 'H-9', '17': 'note' })
  })

  it('inherits production records from the parent binding and keeps a new root draft', () => {
    const slots = constructorFillSlots(schema, config())
    const records = {
      1: [{ id: 100, label: 'S', tabId: null, values: { '10': '@record:20' } }],
      2: [{ id: 20, label: 'H', tabId: null, values: { '11': 'H-1', '12': '@record:30' } }],
      3: [{ id: 30, label: 'P', tabId: null, values: { '13': 'Pad-1', '14': '@record:40' } }],
      4: [{ id: 40, label: 'A', tabId: null, values: { '15': 'North' } }],
    }
    const inherited = constructorFillInheritedState(slots, { nodeId: 1, recordId: 100 }, records)
    expect(inherited).toBeDefined()
    const root = slots.find(slot => slot.depth === 0)!
    expect(inherited![root.key]).toMatchObject({ mode: 'create' })
    expect(inherited![root.key].recordId).toBeLessThan(0)
    expect(inherited![slots.find(slot => slot.nodeId === 2)!.key]).toMatchObject({ mode: 'existing', recordId: 20 })
    expect(inherited![slots.find(slot => slot.nodeId === 3)!.key]).toMatchObject({ mode: 'existing', recordId: 30 })
    expect(inherited![slots.find(slot => slot.nodeId === 4)!.key]).toMatchObject({ mode: 'existing', recordId: 40 })
    expect(constructorFillInheritedState(slots, { nodeId: 1, recordId: 999 }, records)).toBeUndefined()
  })

  it('BUG-05: batch origin keeps empty root attributes instead of space stubs', () => {
    const rootName = f(18, 1, 'Sample name')
    const schemaWithRoot = { nodes, fields: [...fields, rootName] }
    const withRoot = {
      ...config(),
      fields: [...config().fields, fill('custom-root', 18, [])],
    }
    const slots = constructorFillSlots(schemaWithRoot, withRoot)
    const fillState = {
      ...emptyConstructorFillState(slots, { canCreate: false }),
      [slots.find(slot => slot.nodeId === 4)!.key]: { mode: 'existing' as const, recordId: 40, values: {} },
      [slots.find(slot => slot.nodeId === 3)!.key]: { mode: 'existing' as const, recordId: 30, values: {} },
      [slots.find(slot => slot.nodeId === 2)!.key]: { mode: 'existing' as const, recordId: 20, values: {} },
    }
    const origin = buildBatchConstructorFillOrigin(schemaWithRoot, withRoot, fillState)
    const root = origin.draftRecords.find(draft => draft.id === origin.recordId)
    expect(root?.values['18'] ?? '').toBe('')
    expect(Object.values(root?.values ?? {}).includes(' ')).toBe(false)
  })
})
