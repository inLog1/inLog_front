import { describe, expect, it } from 'vitest'
import { defaultSampleRegistryConfig, registrationSteps } from './registry-config'
import { addOrShowRegistryColumn, directoryFieldDisplayName, existingSampleFieldGroups } from './sample-field-sources'

describe('existing catalog fields in registry settings', () => {
  it('lists actual active fields in their groups and marks only hidden table fields available', () => {
    const base = defaultSampleRegistryConfig()
    const first = { ...base.fields[0], visible: false }
    const second = { ...base.fields[1], visible: true }
    const archived = { ...base.fields[2], archived: true, visible: false }
    const config = { ...base, fields: [first, second, archived] }
    const fields = existingSampleFieldGroups(config, true).flatMap(group => group.fields)
    expect(fields).toEqual(expect.arrayContaining([
      { id: first.id, label: first.label, available: true },
      { id: second.id, label: second.label, available: false },
    ]))
    expect(fields.some(field => field.id === archived.id)).toBe(false)
    expect(existingSampleFieldGroups(config, false).flatMap(group => group.fields).every(field => !field.available)).toBe(true)
  })
  it('keeps an empty group available for creating its first shared attribute', () => {
    const base = defaultSampleRegistryConfig()
    const group = registrationSteps(base)[0]
    const id = group.id.slice('sample-'.length)
    const config = { ...base, fields: base.fields.filter(field => field.section !== id) }
    expect(existingSampleFieldGroups(config, false).find(item => item.id === id)).toEqual({ id, label: group.label, fields: [] })
  })
  it('inherits the source name and allows a separate local name', () => {
    expect(directoryFieldDisplayName('Упаковка')).toEqual({ label: 'Упаковка', customLabel: false })
    expect(directoryFieldDisplayName('Упаковка', '  Тип упаковки  ')).toEqual({ label: 'Тип упаковки', customLabel: true })
    expect(directoryFieldDisplayName('Упаковка', ' ')).toEqual({ label: '', customLabel: true })
  })
  it('restores a hidden column without cloning, moving or changing its metadata', () => {
    const base = defaultSampleRegistryConfig()
    const field = { ...base.fields[0], visible: false, width: 333 }
    const config = { ...base, fields: [field, ...base.fields.slice(1)], columnOrder: base.fields.map(item => item.id) }
    const next = addOrShowRegistryColumn(config, { ...field, section: 'forged', label: 'Changed', visible: true })
    expect(next.fields[0]).toEqual({ ...field, visible: true })
    expect(next.fields.length).toBe(config.fields.length)
    expect(next.columnOrder).toEqual(config.columnOrder)
    expect(next.fields.slice(1)).toEqual(config.fields.slice(1))
  })
})
