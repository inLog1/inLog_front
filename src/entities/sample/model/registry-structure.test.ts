import { describe, expect, it } from 'vitest'
import { defaultSampleRegistryConfig } from './registry-config'
import { applySampleStructureOperation, validateSampleRegistryWrite } from './registry-structure'
import { projectSampleRegistrySchema } from './section-schema'

describe('sample registry structure operations', () => {
  it('preserves group placement across rename and reorder and protects default group placement', () => {
    const start = applySampleStructureOperation(defaultSampleRegistryConfig(), { type: 'add-group', label: 'Испытания', id: 'sample-extra' })
    if (!('config' in start)) throw new Error(start.error)
    const placed = applySampleStructureOperation(start.config, { type: 'group-sections', groupId: 'extra', sections: ['samples', 'measurements'] })
    if (!('config' in placed)) throw new Error(placed.error)
    const renamed = applySampleStructureOperation(placed.config, { type: 'rename-group', groupId: 'extra', label: 'Контроль' })
    if (!('config' in renamed)) throw new Error(renamed.error)
    const reordered = applySampleStructureOperation(renamed.config, { type: 'reorder-groups', groupIds: ['extra', 'origin', 'receipt', 'documents'] })
    if (!('config' in reordered)) throw new Error(reordered.error)
    expect(reordered.config.registrationSteps?.find((step) => step.id === 'sample-extra')).toMatchObject({ label: 'Контроль', catalogSections: ['samples', 'measurements'] })
    expect(applySampleStructureOperation(reordered.config, { type: 'group-sections', groupId: 'origin', sections: ['measurements'] })).toEqual({ error: 'system-protected' })
  })
  it('projects starter groups and 21 system fields', () => {
    const schema = projectSampleRegistrySchema(defaultSampleRegistryConfig())
    expect(schema.groups.map((group) => group.id)).toEqual(['origin', 'receipt', 'documents'])
    expect(schema.attributes).toHaveLength(21)
    expect(schema.attributes.every((item) => item.origin === 'system')).toBe(true)
  })

  it('adds a user field and group, then moves the field without changing its id', () => {
    const started = defaultSampleRegistryConfig()
    const grouped = applySampleStructureOperation(started, { type: 'add-group', label: 'Испытания', id: 'sample-group-lab' })
    expect('config' in grouped).toBe(true)
    if (!('config' in grouped)) return
    const added = applySampleStructureOperation(grouped.config, {
      type: 'add-field',
      field: { id: 'custom-batch', label: 'Номер партии', type: 'text', section: 'origin', source: 'card', visible: true, filterable: true, sortable: true },
    })
    expect('config' in added).toBe(true)
    if (!('config' in added)) return
    const moved = applySampleStructureOperation(added.config, { type: 'move-field', fieldId: 'custom-batch', section: 'group-lab' })
    expect('config' in moved).toBe(true)
    if (!('config' in moved)) return
    expect(moved.config.fields.find((field) => field.id === 'custom-batch')).toMatchObject({ id: 'custom-batch', section: 'group-lab', label: 'Номер партии' })
  })

  it('archives a user field and refuses to delete a system field or a non-empty group', () => {
    const config = defaultSampleRegistryConfig()
    config.fields.push({ id: 'custom-batch', label: 'Номер партии', type: 'text', section: 'origin', source: 'card', visible: true, filterable: true, sortable: true })
    const archived = applySampleStructureOperation(config, { type: 'archive-field', fieldId: 'custom-batch' })
    expect('config' in archived && archived.config.fields.find((field) => field.id === 'custom-batch')?.archived).toBe(true)
    expect(applySampleStructureOperation(config, { type: 'delete-field', fieldId: 'code' })).toEqual({ error: 'system-protected' })
    const grouped = applySampleStructureOperation(config, { type: 'add-group', label: 'Испытания', id: 'sample-extra' })
    if (!('config' in grouped)) throw new Error('group')
    const moved = applySampleStructureOperation(grouped.config, { type: 'move-field', fieldId: 'custom-batch', section: 'extra' })
    if (!('config' in moved)) throw new Error('move')
    expect(applySampleStructureOperation(moved.config, { type: 'delete-group', groupId: 'extra' })).toEqual({ error: 'group-not-empty' })
  })

  it('allows an unused custom field type to change and protects saved values and system types', () => {
    const current = defaultSampleRegistryConfig()
    current.fields.push({ id: 'custom-batch', label: 'Номер партии', type: 'text', section: 'origin', source: 'card', visible: true, filterable: true, sortable: true })
    const typed = { ...current, fields: current.fields.map((field) => field.id === 'custom-batch' ? { ...field, type: 'number' as const } : field) }
    expect(validateSampleRegistryWrite(current, typed, { samples: [] })).toBeNull()
    expect(validateSampleRegistryWrite(current, typed, { samples: [{ customValues: { 'custom-batch': 'Сохранить' } }] })).toBe('type-locked')
    const systemTyped = { ...current, fields: current.fields.map((field) => field.system ? { ...field, type: 'number' as const } : field) }
    expect(validateSampleRegistryWrite(current, systemTyped, { samples: [] })).toBe('type-locked')
    const removed = { ...current, fields: current.fields.filter((field) => field.id !== 'custom-batch') }
    expect(validateSampleRegistryWrite(current, removed, { samples: [{ customValues: { 'custom-batch': 'A-1' } }] })).toBe('in-use')
    expect(validateSampleRegistryWrite(current, removed, { samples: [{ customValues: {} }] })).toBeNull()
  })
})
