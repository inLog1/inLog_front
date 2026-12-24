import { describe, expect, it } from 'vitest'
import { defaultSampleRegistryConfig, registrationSteps } from './registry-config'
import { removeRegistryField, reorderGroupFields, reorderRegistrationSteps } from './registry-settings-order'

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
})
