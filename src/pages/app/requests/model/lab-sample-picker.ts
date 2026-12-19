import type { LabSample, LabSettings } from '../../../../entities/request/model/lab-request'
import { defaultSampleRegistryConfig, type SampleRegistryField } from '../../samples/model/registry-config'
import { registryCellText } from '../../samples/model/registry-export'

export const defaultLabSampleFields = ['code', 'externalCode', 'stage', 'location', 'receivedAt']
export function labSampleFields(config: LabSettings, fields: SampleRegistryField[] = defaultSampleRegistryConfig().fields) {
  const ids = config.samplePicker?.fieldIds ?? defaultLabSampleFields
  return [...new Set(['code', ...ids])].flatMap(id => fields.find(field => field.id === id) ?? [])
}
export function labSampleCell(sample: LabSample, field: SampleRegistryField, t: (key: string) => string): string {
  if (sample.source) return registryCellText(sample.source, field, t)
  return ({ code: String(Number(sample.code.match(/(\d+)$/)?.[1] ?? 0)), externalCode: sample.marking, stage: sample.stage } as Record<string, string>)[field.id] ?? '—'
}
