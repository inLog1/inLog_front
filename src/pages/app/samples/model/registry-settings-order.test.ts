import { describe, expect, it } from 'vitest'
import { defaultSampleRegistryConfig, registrationSteps } from './registry-config'
import { addRegistryGroup, removeRegistryField, removeRegistryGroup, renameRegistryGroup, reorderGroupFields, reorderRegistrationSteps, reorderRegistryGroups } from './registry-settings-order'

describe('sample registry settings order', () => {
  it('reorders fields inside one group without moving other groups', () => {
    const fields = defaultSampleRegistryConfig().fields
    const origin = fields.filter(field => field.section === 'origin').map(field => field.id)
    const next = reorderGroupFields(fields, 'origin', origin[0], origin[2])
    expect(next.filter(field => field.section === 'origin').map(field => field.id)).toEqual([origin[1], origin[2], origin[0], ...origin.slice(3)])
    expect(next.filter(field => field.section === 'receipt').map(field => field.id)).toEqual(fields.filter(field => field.section === 'receipt').map(field => field.id))
  })

  it('reorders registration steps by drag ids', () => {
    const steps = registrationSteps(defaultSampleRegistryConfig())
    expect(reorderRegistrationSteps(steps, 'sample-documents', 'sample-origin').map(step => step.id)).toEqual(['sample-documents', 'sample-origin', 'sample-receipt'])
  })

  it('removes a field from the card list and column order', () => {
    const config = defaultSampleRegistryConfig()
    config.fields.push({ id: 'custom-batch', label: 'Номер партии', type: 'text', section: 'origin', source: 'card', visible: true, filterable: true, sortable: true })
    config.columnOrder = ['code', 'custom-batch', 'photo']
    const next = removeRegistryField(config, 'custom-batch')
    expect(next.fields.some(field => field.id === 'custom-batch')).toBe(false)
    expect(next.columnOrder).toEqual(['code', 'photo'])
  })

  it('removes a system field from the card list and column order', () => {
    const config = defaultSampleRegistryConfig()
    config.columnOrder = ['code', 'material', 'photo']
    const next = removeRegistryField(config, 'material')
    expect(next.fields.some(field => field.id === 'material')).toBe(false)
    expect(next.columnOrder).toEqual(['code', 'photo'])
  })

  it('adds, renames and reorders card groups as registration steps', () => {
    const added = addRegistryGroup(defaultSampleRegistryConfig(), 'Испытания')
    const created = registrationSteps(added).at(-1)
    expect(created?.label).toBe('Испытания')
    const renamed = renameRegistryGroup(added, created!.id, 'Лабораторные испытания')
    expect(registrationSteps(renamed).at(-1)?.label).toBe('Лабораторные испытания')
    expect(registrationSteps(reorderRegistryGroups(renamed, created!.id, 'sample-origin')).map(step => step.id)[0]).toBe(created!.id)
  })

  it('removes a card group after transferring its fields and keeps the last group', () => {
    const config = defaultSampleRegistryConfig()
    const moved = removeRegistryGroup(config, 'sample-documents', 'receipt')
    expect(moved?.registrationSteps?.some(step => step.id === 'sample-documents')).toBe(false)
    expect(moved?.fields.every(field => field.section !== 'documents')).toBe(true)
    expect(removeRegistryGroup({ ...config, registrationSteps: [{ id: 'sample-origin', label: 'Происхождение и отбор' }], fields: config.fields.filter(field => field.section === 'origin') }, 'sample-origin')).toBeNull()
  })
})
