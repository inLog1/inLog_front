import { expect, it } from 'vitest'
import { labSampleCell, labSampleFields } from './lab-sample-picker'
import { defaultSampleRegistryConfig } from '../../samples/model/registry-config'
import type { LabSettings, LabSample } from '../../../../entities/request/model/lab-request'

it('uses only configured registry fields in their configured order and always includes sample ID', () => {
  const registry = defaultSampleRegistryConfig(), original = JSON.stringify(registry)
  const settings = { samplePicker: { fieldIds: ['location', 'code', 'receivedAt', 'missing'] } } as LabSettings
  expect(labSampleFields(settings, registry.fields).map(field => field.id)).toEqual(['code', 'location', 'receivedAt'])
  expect(JSON.stringify(registry)).toBe(original)
})
it('reads values from the registered sample rather than copying the request general fields', () => {
  const sample = { id: 's', code: 'PRB-2026-000011', source: { id: 's', code: 'PRB-2026-000011', location: 'Стеллаж Б-11' } } as LabSample
  const field = defaultSampleRegistryConfig().fields.find(field => field.id === 'location')!
  expect(labSampleCell(sample, field, key => key)).toBe('Стеллаж Б-11')
})
