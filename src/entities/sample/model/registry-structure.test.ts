import { describe, expect, it } from 'vitest'
import { defaultSampleRegistryConfig } from './registry-config'
import { applySampleStructureOperation, validateSampleRegistryWrite } from './registry-structure'
import { projectSampleRegistrySchema } from './section-schema'

describe('sample registry structure operations', () => {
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

  it('rejects type changes and deletion of used user fields on write', () => {
    const current = defaultSampleRegistryConfig()
    current.fields.push({ id: 'custom-batch', label: 'Номер партии', type: 'text', section: 'origin', source: 'card', visible: true, filterable: true, sortable: true })
    const typed = { ...current, fields: current.fields.map((field) => field.id === 'custom-batch' ? { ...field, type: 'number' as const } : field) }
    expect(validateSampleRegistryWrite(current, typed, { samples: [] })).toBe('type-locked')
    const removed = { ...current, fields: current.fields.filter((field) => field.id !== 'custom-batch') }
    expect(validateSampleRegistryWrite(current, removed, { samples: [{ customValues: { 'custom-batch': 'A-1' } }] })).toBe('in-use')
    expect(validateSampleRegistryWrite(current, removed, { samples: [{ customValues: {} }] })).toBeNull()
  })

  it('allows deleting an unused system field on write and keeps it protected in catalog operations', () => {
    const current = defaultSampleRegistryConfig()
    const removed = { ...current, fields: current.fields.filter((field) => field.id !== 'material') }
    expect(validateSampleRegistryWrite(current, removed, { samples: [] })).toBeNull()
    expect(validateSampleRegistryWrite(current, removed, { samples: [{ customValues: {} }] })).toBe('in-use')
    expect(applySampleStructureOperation(current, { type: 'delete-field', fieldId: 'code' })).toEqual({ error: 'system-protected' })
  })

  it('allows deleting a default group on write after its fields move, and keeps catalog delete protected', () => {
    const current = defaultSampleRegistryConfig()
    const moved = {
      ...current,
      fields: current.fields.map((field) => field.section === 'documents' ? { ...field, section: 'receipt' } : field),
      registrationSteps: current.registrationSteps?.filter((step) => step.id !== 'sample-documents'),
    }
    expect(validateSampleRegistryWrite(current, moved, { samples: [] })).toBeNull()
    expect(validateSampleRegistryWrite(current, { ...current, registrationSteps: current.registrationSteps?.filter((step) => step.id !== 'sample-documents') }, { samples: [] })).toBe('group-not-empty')
    expect(applySampleStructureOperation(current, { type: 'delete-group', groupId: 'documents' })).toEqual({ error: 'system-protected' })
  })
})
