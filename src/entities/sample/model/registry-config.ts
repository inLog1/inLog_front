import type { DirectoryAttributeConstraints } from '../../personnel/model/types'

export type SampleRegistrySection = string
export type SampleRegistryFieldType = 'text' | 'date' | 'number' | 'select' | 'document' | 'constructor' | 'checkbox' | 'phone' | 'email'
export type SampleRegistryFieldSource = 'card' | 'attribute' | 'directory' | 'constructor'

export type SampleRegistryField = {
  id: string
  label: string
  type: SampleRegistryFieldType
  section: SampleRegistrySection
  source: SampleRegistryFieldSource
  sourceLabel?: string
  constructorFieldId?: number
  constructorNodeId?: number
  constructorTabId?: number
  constructorAutomatic?: boolean
  attributeId?: string
  attributeDirectoryId?: string
  directoryId?: string
  required?: boolean
  requiredOverride?: boolean
  sourceName?: string
  customLabel?: boolean
  sourceState?: 'active' | 'archived' | 'missing'
  constraints?: DirectoryAttributeConstraints
  system?: boolean
  /** User attribute removed from the active card, registration and table. Historical values stay. */
  archived?: boolean
  visible: boolean
  filterable: boolean
  sortable: boolean
  width?: number
  pinned?: boolean
  filterType?: SampleRegistryFieldType
  filterDirectoryId?: string
  filterOptions?: string[]
}

export type SampleRegistryConfig = {
  revision?: number
  constructorEnabled?: boolean
  constructorRegistration?: { nodeIds: number[]; selection?: { nodeIds: number[]; tabIds: number[]; fieldIds: number[] } }
  fields: SampleRegistryField[]
  stages: string[]
  registrationSteps?: RegistrationStep[]
  columnOrder?: string[]
}

export type RegistrationStep = { id: `sample-${string}`; label: string; catalogSections?: import('../../personnel/model/types').DirectoryCatalogSection[] }
export const DEFAULT_REGISTRATION_STEPS: RegistrationStep[] = [
  { id: 'sample-origin', label: 'Происхождение и отбор' },
  { id: 'sample-receipt', label: 'Поступление в лабораторию' },
  { id: 'sample-documents', label: 'Документы' },
]

export function registrationSteps(config: SampleRegistryConfig): RegistrationStep[] {
  const result: RegistrationStep[] = []
  for (const item of config.registrationSteps ?? []) {
    const fallback = DEFAULT_REGISTRATION_STEPS.find(step => step.id === item.id)
    if (/^sample-[a-z0-9_-]+$/.test(item.id) && !result.some(step => step.id === item.id)) result.push({ id: item.id, label: item.label.trim() ? item.label : fallback?.label ?? 'Новая группа', catalogSections: item.catalogSections })
  }
  return [...result, ...DEFAULT_REGISTRATION_STEPS.filter(step => !result.some(item => item.id === step.id)).map(step => ({ ...step }))]
}

export const SAMPLE_REGISTRY_SECTIONS: { id: SampleRegistrySection; label: string }[] = [
  { id: 'origin', label: 'Происхождение и отбор' },
  { id: 'receipt', label: 'Поступление в лабораторию' },
  { id: 'documents', label: 'Документы' },
]

const systemFields: SampleRegistryField[] = [
  { id: 'photo', label: 'Фото', type: 'document', section: 'receipt', source: 'card', system: true, visible: true, filterable: false, sortable: false },
  { id: 'code', label: 'ID пробы', type: 'number', section: 'origin', source: 'constructor', sourceLabel: 'Проба → ID', system: true, visible: true, filterable: true, sortable: true },
  { id: 'sampleType', label: 'Тип пробы', type: 'select', section: 'origin', source: 'attribute', system: true, visible: true, filterable: true, sortable: true },
  { id: 'material', label: 'Уточнение типа / материал', type: 'text', section: 'origin', source: 'card', system: true, visible: false, filterable: true, sortable: true },
  { id: 'field', label: 'Место отбора', type: 'text', section: 'origin', source: 'constructor', sourceLabel: 'Завод-заказчик → Наименование', system: true, visible: true, filterable: true, sortable: true },
  { id: 'well', label: 'Объект отбора', type: 'text', section: 'origin', source: 'constructor', sourceLabel: 'Изделие / заготовка → Номер', system: true, visible: true, filterable: true, sortable: true },
  { id: 'formation', label: 'Материал / марка', type: 'text', section: 'origin', source: 'constructor', sourceLabel: 'Изделие / заготовка → Марка стали', system: true, visible: true, filterable: true, sortable: true },
  { id: 'interval', label: 'Интервал / размер', type: 'text', section: 'origin', source: 'constructor', sourceLabel: 'Проба → Размер / интервал', system: true, visible: true, filterable: true, sortable: true },
  { id: 'collectedAt', label: 'Дата отбора', type: 'date', section: 'origin', source: 'constructor', sourceLabel: 'Проба → Дата отбора', system: true, visible: true, filterable: true, sortable: true },
  { id: 'stage', label: 'Статус пробы', type: 'select', section: 'receipt', source: 'attribute', system: true, visible: true, filterable: true, sortable: true },
  { id: 'receivedAt', label: 'Дата поступления', type: 'date', section: 'receipt', source: 'card', system: true, visible: true, filterable: true, sortable: true },
  { id: 'location', label: 'Местонахождение', type: 'text', section: 'receipt', source: 'card', system: true, visible: true, filterable: true, sortable: true },
  { id: 'supplier', label: 'Передающая сторона', type: 'text', section: 'receipt', source: 'card', system: true, visible: true, filterable: true, sortable: true },
  { id: 'container', label: 'Тара и её номер', type: 'text', section: 'receipt', source: 'card', system: true, visible: true, filterable: false, sortable: false },
  { id: 'quantity', label: 'Количество / объём', type: 'text', section: 'receipt', source: 'card', system: true, visible: true, filterable: false, sortable: false },
  { id: 'externalCode', label: 'Исходная маркировка', type: 'text', section: 'receipt', source: 'card', system: true, visible: true, filterable: true, sortable: true },
  { id: 'inspection', label: 'Входной контроль', type: 'select', section: 'receipt', source: 'attribute', system: true, visible: true, filterable: true, sortable: true },
  { id: 'inspectionNote', label: 'Замечание входного контроля', type: 'text', section: 'receipt', source: 'card', system: true, visible: false, filterable: true, sortable: true },
  { id: 'conditions', label: 'Условия отбора', type: 'text', section: 'receipt', source: 'card', system: true, visible: false, filterable: false, sortable: false },
  { id: 'document', label: 'Примечание', type: 'text', section: 'receipt', source: 'card', system: true, visible: false, filterable: false, sortable: false },
  { id: 'sampleDocuments', label: 'Документы пробы', type: 'document', section: 'documents', source: 'card', system: true, visible: false, filterable: false, sortable: false },
]

export const defaultSampleRegistryConfig = (): SampleRegistryConfig => ({
  fields: systemFields.map(field => ({ ...field, required: ['sampleType', 'field', 'well', 'receivedAt', 'location'].includes(field.id) })),
  stages: ['Поступила', 'На хранении', 'На исследовании', 'Утилизирована'],
  registrationSteps: DEFAULT_REGISTRATION_STEPS.map(step => ({ ...step })),
})

export function compatibleSampleRegistryConfig(stored?: SampleRegistryConfig): SampleRegistryConfig {
  const defaults = defaultSampleRegistryConfig()
  if (!stored) return { ...defaults, revision: 0 }
  const storedFields = Array.isArray(stored.fields) ? stored.fields : []
  const storedIds = new Set(storedFields.map((field) => field.id))
  const missingSystem = defaults.fields.filter((field) => !storedIds.has(field.id)).map((field) => ({ ...field }))
  return {
    ...defaults,
    ...stored,
    fields: [...storedFields, ...missingSystem],
    stages: Array.isArray(stored.stages) && stored.stages.length ? stored.stages : defaults.stages,
    registrationSteps: registrationSteps({ ...defaults, ...stored, fields: storedFields }),
    revision: stored.revision ?? 0,
  }
}

export function sampleFieldValue(sample: Record<string, unknown>, field: SampleRegistryField): string {
  const value = sample[field.id]
  return value == null ? '' : String(value)
}

/** Human-friendly numeric ID for the registry. The technical PRB code stays available for relations. */
export function sampleNumericId(sample: { code?: string }): string {
  const match = /(?:^|-)(\d+)$/.exec(sample.code?.trim() ?? '')
  return match ? String(Number(match[1])) : ''
}
