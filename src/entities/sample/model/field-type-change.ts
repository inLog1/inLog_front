import type { SampleRegistryField, SampleRegistryFieldType } from './registry-config'

export const USER_FIELD_TYPES: SampleRegistryFieldType[] = ['text', 'number', 'date', 'select', 'checkbox', 'phone', 'email', 'document']

const BUSINESS_SYSTEM_FIELDS = new Set([
  'photo',
  'code',
  'sampleType',
  'material',
  'field',
  'well',
  'formation',
  'interval',
  'collectedAt',
  'stage',
  'receivedAt',
  'location',
  'inspection',
  'sampleDocuments',
])

export type SampleFieldTypeLockReason = 'sample-type' | 'constructor' | 'attribute' | 'system'

export function sampleFieldTypeLockReason(field: SampleRegistryField): SampleFieldTypeLockReason | null {
  if (field.id === 'sampleType') return 'sample-type'
  if (field.constructorRead || field.constructorFieldId != null || field.source === 'constructor') return 'constructor'
  if (field.attributeId || field.source === 'attribute') return 'attribute'
  if (BUSINESS_SYSTEM_FIELDS.has(field.id)) return 'system'
  return null
}

export function sampleFieldTypeLocked(field: SampleRegistryField): boolean {
  return sampleFieldTypeLockReason(field) != null
}

export function sampleFieldStoredValue(fieldId: string, sample: object): string {
  const record = sample as { customValues?: Record<string, string>; documentFieldValues?: Record<string, string> } & Record<string, unknown>
  const custom = (record.customValues?.[fieldId] ?? '').trim()
  if (custom) return custom
  const document = (record.documentFieldValues?.[fieldId] ?? '').trim()
  if (document) return document
  const column = record[fieldId]
  return typeof column === 'string' ? column.trim() : ''
}

export function sampleFieldStoredValues(fieldId: string, samples: object[]): string[] {
  return samples.map((sample) => sampleFieldStoredValue(fieldId, sample)).filter(Boolean)
}

function isNumeric(value: string): boolean {
  return value.trim() !== '' && Number.isFinite(Number(value))
}

function isDateValue(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}/.test(value.trim()) && !Number.isNaN(Date.parse(value.trim().slice(0, 10)))
}

function isCheckboxValue(value: string): boolean {
  return ['true', 'false', 'да', 'нет', 'yes', 'no', '1', '0'].includes(value.trim().toLocaleLowerCase('ru'))
}

export function sampleFieldTypeChangeIssue(
  field: SampleRegistryField,
  nextType: SampleRegistryFieldType,
  values: string[],
): 'type-locked' | 'incompatible-type' | null {
  if (field.type === nextType) return null
  if (sampleFieldTypeLocked(field)) return 'type-locked'
  if (!USER_FIELD_TYPES.includes(nextType)) return 'incompatible-type'
  if (!values.length) return null
  if (nextType === 'text' || nextType === 'phone' || nextType === 'email') return null
  if (nextType === 'number') return values.every(isNumeric) ? null : 'incompatible-type'
  if (nextType === 'date') return values.every(isDateValue) ? null : 'incompatible-type'
  if (nextType === 'checkbox') return values.every(isCheckboxValue) ? null : 'incompatible-type'
  if (nextType === 'document') return 'incompatible-type'
  if (nextType === 'select') return null
  return 'incompatible-type'
}

export function convertSampleFieldValue(
  value: string,
  from: SampleRegistryFieldType,
  to: SampleRegistryFieldType,
  labels: Record<string, string> = {},
): string {
  const raw = value.trim()
  if (!raw || from === to) return value
  if (to === 'text' || to === 'phone' || to === 'email') {
    if (raw.startsWith('@directory:')) return labels[raw.slice('@directory:'.length)] ?? raw
    if (from === 'checkbox') return raw === 'true' ? 'Да' : raw === 'false' ? 'Нет' : raw
    return raw
  }
  if (to === 'checkbox') {
    const normalized = raw.toLocaleLowerCase('ru')
    if (['true', 'да', 'yes', '1'].includes(normalized)) return 'true'
    if (['false', 'нет', 'no', '0'].includes(normalized)) return 'false'
    return raw
  }
  return raw
}
