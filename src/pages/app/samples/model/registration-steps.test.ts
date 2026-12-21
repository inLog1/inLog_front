import { describe, expect, it } from 'vitest'
import { defaultSampleRegistryConfig, registrationSteps } from './registry-config'

describe('registration step configuration', () => {
  it('uses three stages for existing configurations without step settings', () => {
    const config = defaultSampleRegistryConfig()
    delete config.registrationSteps
    expect(registrationSteps(config).map(step => step.id)).toEqual(['sample-origin', 'sample-receipt', 'sample-documents'])
  })
  it('preserves custom names and order while restoring omitted stages', () => {
    const config = { ...defaultSampleRegistryConfig(), registrationSteps: [{ id: 'sample-documents' as const, label: 'Сопроводительные файлы' }, { id: 'sample-receipt' as const, label: 'Приёмка' }] }
    expect(registrationSteps(config)).toEqual([{ id: 'sample-documents', label: 'Сопроводительные файлы' }, { id: 'sample-receipt', label: 'Приёмка' }, { id: 'sample-origin', label: 'Происхождение и отбор' }])
  })
  it('prevents duplicate stages and falls back from a blank title', () => {
    const config = { ...defaultSampleRegistryConfig(), registrationSteps: [{ id: 'sample-origin' as const, label: ' ' }, { id: 'sample-origin' as const, label: 'Дубль' }] }
    expect(registrationSteps(config)).toHaveLength(3)
    expect(registrationSteps(config)[0].label).toBe('Происхождение и отбор')
  })
})
