/**
 * Starter labels of the sample-registry type directory.
 * Request drafts already use `sampleTypeId` (глубинная / поверхностная / сепараторная).
 * That list is a different catalogue and is not replaced here.
 *
 * Stored sample values use stable directory record IDs. Starter labels remain
 * readable for import, inheritance and rows that have not been migrated yet.
 */
export const SAMPLE_TYPES = ['Керн', 'Нефть', 'Газ', 'Вода', 'Конденсат', 'Другое'] as const

export type SampleType = string

export const SAMPLE_TYPE_OPTIONS = [
  { id: 'sample-type-core', label: 'Керн', classification: 'Керн' },
  { id: 'sample-type-oil', label: 'Нефть', classification: 'Флюид' },
  { id: 'sample-type-gas', label: 'Газ', classification: 'Флюид' },
  { id: 'sample-type-water', label: 'Вода', classification: 'Флюид' },
  { id: 'sample-type-condensate', label: 'Конденсат', classification: 'Флюид' },
  { id: 'sample-type-other', label: 'Другое', classification: 'Флюид' },
] as const

export type SampleTypeOptionId = (typeof SAMPLE_TYPE_OPTIONS)[number]['id']
export type SampleTypeClassification = 'Керн' | 'Флюид'

export const SAMPLE_TYPE_DIRECTORY_KEY = 'sample-types'
export const SAMPLE_TYPE_CLASSIFICATIONS = ['Керн', 'Флюид'] as const

export function isSampleType(value: string): value is SampleType {
  return value.trim().length > 0
}

export function isStarterSampleType(value: string): boolean {
  return (SAMPLE_TYPES as readonly string[]).includes(value)
}

export function sampleTypeOptionId(label: string): SampleTypeOptionId {
  const option = SAMPLE_TYPE_OPTIONS.find((item) => item.label === label)
  if (!option) throw new Error('invalid-type')
  return option.id
}

export function sampleTypeByOptionId(id: string): string | undefined {
  const option = SAMPLE_TYPE_OPTIONS.find((item) => item.id === id)
  return option?.label
}

export function starterSampleTypeClassification(label: string): SampleTypeClassification | undefined {
  return SAMPLE_TYPE_OPTIONS.find((item) => item.label === label)?.classification
}

export function sampleTypeDirectoryId(organizationId: number): string {
  return `dir:${organizationId}:${SAMPLE_TYPE_DIRECTORY_KEY}`
}

export function sampleTypeTitleFieldId(organizationId: number): string {
  return `df:${organizationId}:${SAMPLE_TYPE_DIRECTORY_KEY}:title`
}

export function sampleTypeClassificationFieldId(organizationId: number): string {
  return `df:${organizationId}:${SAMPLE_TYPE_DIRECTORY_KEY}:classification`
}

export function sampleTypeRecordId(organizationId: number, optionId: string): string {
  return `de:${organizationId}:${SAMPLE_TYPE_DIRECTORY_KEY}:${optionId}`
}

export function directoryRecordRef(recordId: string): string {
  return `@directory:${recordId}`
}

export function parseDirectoryRecordRef(value?: string): string | undefined {
  return value?.startsWith('@directory:') ? value.slice('@directory:'.length) : undefined
}

/** Prefer the stored directory ref when the sample DTO still carries a readable label. */
export function sampleStageStoredValue(sample: { stage?: string; stageId?: string }): string | undefined {
  return sample.stageId || sample.stage
}

export function sampleInspectionStoredValue(sample: { inspection?: string; inspectionId?: string }): string {
  return sample.inspectionId || sample.inspection || ''
}

export function isSampleTypeClassification(value: string): value is SampleTypeClassification {
  return (SAMPLE_TYPE_CLASSIFICATIONS as readonly string[]).includes(value)
}

export const SAMPLE_STAGE_DIRECTORY_KEY = 'sample-stages'
export const SAMPLE_INSPECTION_DIRECTORY_KEY = 'sample-inspections'

export const SAMPLE_STAGE_OPTIONS = [
  { id: 'sample-stage-received', label: 'Поступила', role: 'Поступила' },
  { id: 'sample-stage-storage', label: 'На хранении', role: 'На хранении' },
  { id: 'sample-stage-study', label: 'На исследовании', role: 'На исследовании' },
  { id: 'sample-stage-planned', label: 'Запланирован отбор', role: 'Запланирован отбор' },
  { id: 'sample-stage-disposed', label: 'Утилизирована', role: 'Утилизирована' },
] as const

export const SAMPLE_INSPECTION_OPTIONS = [
  { id: 'sample-inspection-pending', label: 'Не проведён', role: 'Не проведён' },
  { id: 'sample-inspection-accepted', label: 'Соответствует', role: 'Соответствует' },
  { id: 'sample-inspection-limited', label: 'С ограничениями', role: 'С ограничениями' },
  { id: 'sample-inspection-rejected', label: 'Не соответствует', role: 'Не соответствует' },
] as const

export const SAMPLE_STAGE_ROLES = SAMPLE_STAGE_OPTIONS.map((item) => item.role)
export const SAMPLE_INSPECTION_ROLES = SAMPLE_INSPECTION_OPTIONS.map((item) => item.role)
export const SAMPLE_REGISTRATION_STAGE_ROLES = ['Поступила', 'Запланирован отбор'] as const
export const SAMPLE_NEGATIVE_INSPECTION_ROLES = ['С ограничениями', 'Не соответствует'] as const

export type SampleStageRole = (typeof SAMPLE_STAGE_OPTIONS)[number]['role']
export type SampleInspectionRole = (typeof SAMPLE_INSPECTION_OPTIONS)[number]['role']

export function isSampleStageRole(value: string): value is SampleStageRole {
  return (SAMPLE_STAGE_ROLES as readonly string[]).includes(value)
}

export function isSampleInspectionRole(value: string): value is SampleInspectionRole {
  return (SAMPLE_INSPECTION_ROLES as readonly string[]).includes(value)
}

export function sampleStageDirectoryId(organizationId: number): string {
  return `dir:${organizationId}:${SAMPLE_STAGE_DIRECTORY_KEY}`
}

export function sampleInspectionDirectoryId(organizationId: number): string {
  return `dir:${organizationId}:${SAMPLE_INSPECTION_DIRECTORY_KEY}`
}

export function sampleStageTitleFieldId(organizationId: number): string {
  return `df:${organizationId}:${SAMPLE_STAGE_DIRECTORY_KEY}:title`
}

export function sampleStageRoleFieldId(organizationId: number): string {
  return `df:${organizationId}:${SAMPLE_STAGE_DIRECTORY_KEY}:role`
}

export function sampleInspectionTitleFieldId(organizationId: number): string {
  return `df:${organizationId}:${SAMPLE_INSPECTION_DIRECTORY_KEY}:title`
}

export function sampleInspectionRoleFieldId(organizationId: number): string {
  return `df:${organizationId}:${SAMPLE_INSPECTION_DIRECTORY_KEY}:role`
}

export function sampleStageRecordId(organizationId: number, optionId: string): string {
  return `de:${organizationId}:${SAMPLE_STAGE_DIRECTORY_KEY}:${optionId}`
}

export function sampleInspectionRecordId(organizationId: number, optionId: string): string {
  return `de:${organizationId}:${SAMPLE_INSPECTION_DIRECTORY_KEY}:${optionId}`
}

export function starterSampleStageRole(value?: string): SampleStageRole | undefined {
  if (!value) return undefined
  const label = SAMPLE_STAGE_OPTIONS.find((item) => item.label === value || item.role === value)
  if (label) return label.role
  const recordId = parseDirectoryRecordRef(value) ?? value
  return SAMPLE_STAGE_OPTIONS.find((item) => recordId.endsWith(`:${item.id}`))?.role
}

export function starterSampleInspectionRole(value?: string): SampleInspectionRole | undefined {
  if (!value) return undefined
  const label = SAMPLE_INSPECTION_OPTIONS.find((item) => item.label === value || item.role === value)
  if (label) return label.role
  const recordId = parseDirectoryRecordRef(value) ?? value
  return SAMPLE_INSPECTION_OPTIONS.find((item) => recordId.endsWith(`:${item.id}`))?.role
}

export function sampleStageRef(organizationId: number, role: SampleStageRole): string {
  const option = SAMPLE_STAGE_OPTIONS.find((item) => item.role === role)
  return option ? directoryRecordRef(sampleStageRecordId(organizationId, option.id)) : role
}

export function sampleInspectionRef(organizationId: number, role: SampleInspectionRole): string {
  const option = SAMPLE_INSPECTION_OPTIONS.find((item) => item.role === role)
  return option ? directoryRecordRef(sampleInspectionRecordId(organizationId, option.id)) : role
}
