import type { DirectoryAttributeConstraints } from '../../personnel/model/types'

export type SampleRegistrySection = string
export type SampleRegistryFieldType = 'text' | 'date' | 'number' | 'select' | 'document' | 'constructor' | 'checkbox' | 'phone' | 'email'
export type SampleRegistryFieldSource = 'card' | 'attribute' | 'directory' | 'constructor'

/** Read-only projection, separate from the legacy registration/creation binding. */
export type ConstructorReadBinding = {
  rootNodeId: number
  steps: { fieldId: number; targetNodeId: number; targetTabId: number | null }[]
  fieldId: number
}

export type SampleRegistryField = {
  id: string
  label: string
  type: SampleRegistryFieldType
  section: SampleRegistrySection
  source: SampleRegistryFieldSource
  sourceLabel?: string
  constructorRead?: ConstructorReadBinding
  /** Fill during registration unless explicitly false. Absent keeps fill for existing projections. */
  constructorFill?: boolean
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

export type SampleRegistryCustomSubsection = {
  id: string
  label: string
}

export type SampleRegistryCustomSection = {
  id: string
  label: string
  subsections: SampleRegistryCustomSubsection[]
}

export type SampleRegistryConfig = {
  revision?: number
  constructorEnabled?: boolean
  constructorRegistration?: { nodeIds: number[]; selection?: { nodeIds: number[]; tabIds: number[]; fieldIds: number[] } }
  /** Explicit constructor entity that represents a sample. Stored by stable node ID. */
  constructorRootNodeId?: number
  fields: SampleRegistryField[]
  stages: string[]
  registrationSteps?: RegistrationStep[]
  columnOrder?: string[]
  customSections?: SampleRegistryCustomSection[]
}

export type RegistrationStep = { id: `sample-${string}`; label: string }
export const DEFAULT_REGISTRATION_STEPS: RegistrationStep[] = [
  { id: 'sample-origin', label: 'Происхождение и отбор' },
  { id: 'sample-receipt', label: 'Поступление в лабораторию' },
  { id: 'sample-documents', label: 'Документы' },
]

export function registrationSteps(config: SampleRegistryConfig): RegistrationStep[] {
  const result: RegistrationStep[] = []
  for (const item of config.registrationSteps ?? []) {
    const fallback = DEFAULT_REGISTRATION_STEPS.find(step => step.id === item.id)
    if (/^sample-[a-z0-9_-]+$/.test(item.id) && !result.some(step => step.id === item.id)) result.push({ id: item.id, label: item.label.trim() ? item.label : fallback?.label ?? 'Новая группа' })
  }
  return result.length ? result : DEFAULT_REGISTRATION_STEPS.map(step => ({ ...step }))
}

const CUSTOM_SECTION_ID = /^csec-[a-z0-9-]+$/
const CUSTOM_SUBSECTION_ID = /^csub-[a-z0-9-]+$/

export function customSampleSections(config: SampleRegistryConfig): SampleRegistryCustomSection[] {
  const sections: SampleRegistryCustomSection[] = []
  const subsectionIds = new Set<string>()
  for (const item of Array.isArray(config.customSections) ? config.customSections : []) {
    if (!item || typeof item.id !== 'string' || !CUSTOM_SECTION_ID.test(item.id) || sections.some(section => section.id === item.id)) continue
    const subsections: SampleRegistryCustomSubsection[] = []
    for (const subsection of Array.isArray(item.subsections) ? item.subsections : []) {
      if (!subsection || typeof subsection.id !== 'string' || !CUSTOM_SUBSECTION_ID.test(subsection.id) || subsectionIds.has(subsection.id)) continue
      subsectionIds.add(subsection.id)
      subsections.push({ id: subsection.id, label: typeof subsection.label === 'string' ? subsection.label : 'Новый подраздел' })
    }
    sections.push({
      id: item.id,
      label: typeof item.label === 'string' ? item.label : 'Новый раздел',
      subsections,
    })
  }
  return sections
}

export function customSampleSubsectionIds(config: SampleRegistryConfig): Set<string> {
  return new Set(customSampleSections(config).flatMap(section => section.subsections.map(subsection => subsection.id)))
}

export function isCustomSampleSubsection(config: SampleRegistryConfig, sectionId: string): boolean {
  return customSampleSubsectionIds(config).has(sectionId)
}

export function sampleRegistryGroupIds(config: SampleRegistryConfig): Set<string> {
  return new Set([
    ...registrationSteps(config).map(step => step.id.slice('sample-'.length)),
    ...customSampleSubsectionIds(config),
  ])
}

export const SAMPLE_REGISTRY_SECTIONS: { id: SampleRegistrySection; label: string }[] = [
  { id: 'origin', label: 'Происхождение и отбор' },
  { id: 'receipt', label: 'Поступление в лабораторию' },
  { id: 'documents', label: 'Документы' },
]

const systemFields: SampleRegistryField[] = [
  { id: 'photo', label: 'Фото', type: 'document', section: 'receipt', source: 'card', system: true, visible: true, filterable: false, sortable: false },
  { id: 'code', label: 'ID пробы', type: 'number', section: 'origin', source: 'constructor', system: true, visible: true, filterable: true, sortable: true },
  { id: 'sampleType', label: 'Тип пробы', type: 'select', section: 'origin', source: 'attribute', system: true, visible: true, filterable: true, sortable: true },
  { id: 'material', label: 'Уточнение типа / материал', type: 'text', section: 'origin', source: 'card', system: true, visible: false, filterable: true, sortable: true },
  { id: 'field', label: 'Место отбора', type: 'text', section: 'origin', source: 'constructor', system: true, visible: true, filterable: true, sortable: true },
  { id: 'well', label: 'Объект отбора', type: 'text', section: 'origin', source: 'constructor', system: true, visible: true, filterable: true, sortable: true },
  { id: 'formation', label: 'Материал / марка', type: 'text', section: 'origin', source: 'constructor', system: true, visible: true, filterable: true, sortable: true },
  { id: 'interval', label: 'Интервал / размер', type: 'text', section: 'origin', source: 'constructor', system: true, visible: true, filterable: true, sortable: true },
  { id: 'collectedAt', label: 'Дата отбора', type: 'date', section: 'origin', source: 'constructor', system: true, visible: true, filterable: true, sortable: true },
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
  customSections: [],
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
    customSections: customSampleSections({ ...defaults, ...stored, fields: storedFields }),
    constructorRootNodeId: positiveRootId(stored.constructorRootNodeId),
    revision: stored.revision ?? 0,
  }
}

const positiveRootId = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : undefined

export function sampleConstructorReadRoots(config: SampleRegistryConfig): number[] {
  return [...new Set(config.fields.flatMap(field => field.constructorRead && !field.archived ? [field.constructorRead.rootNodeId] : []))]
}

export type SampleConstructorRootSigns = {
  nodes?: Array<{ id: number; template_key?: string | null }>
  sampleBindingNodeIds?: number[]
}

export type SampleConstructorRootResolution =
  | { status: 'ok'; nodeId: number }
  | { status: 'ambiguous' }
  | { status: 'mismatch'; nodeId?: number; expectedNodeId?: number }
  | { status: 'missing'; nodeId: number }

/** Stored technical root, if the registry already persisted one. */
export function sampleConstructorRootNodeId(config: SampleRegistryConfig): number | undefined {
  return positiveRootId(config.constructorRootNodeId)
}

/** Shared root of existing constructor bindings. */
export function sampleConstructorSuggestedRootNodeId(config: SampleRegistryConfig): number | undefined {
  const roots = sampleConstructorReadRoots(config)
  return roots.length === 1 ? positiveRootId(roots[0]) : undefined
}

/** Reliable sample-entity signs. Display names and raw numeric IDs are not used. */
export function sampleConstructorEntityNodeId(signs?: SampleConstructorRootSigns): number | undefined {
  const steel = (signs?.nodes ?? []).filter(node => node.template_key === 'steel-node-7')
  if (steel.length === 1) return positiveRootId(steel[0].id)
  if (steel.length > 1) return undefined
  const bound = [...new Set((signs?.sampleBindingNodeIds ?? []).flatMap(id => {
    const nodeId = positiveRootId(id)
    return nodeId ? [nodeId] : []
  }))]
  return bound.length === 1 ? bound[0] : undefined
}

/**
 * Resolves the sample root from stored ID, unique binding paths and reliable entity signs.
 * Does not guess by display name or a hardcoded numeric ID.
 */
export function resolveSampleConstructorRoot(
  config: SampleRegistryConfig,
  signs?: SampleConstructorRootSigns,
): SampleConstructorRootResolution | undefined {
  const stored = sampleConstructorRootNodeId(config)
  const bindingRoots = sampleConstructorReadRoots(config)
  if (bindingRoots.length > 1) return { status: 'ambiguous' }
  const bindingRoot = bindingRoots.length === 1 ? positiveRootId(bindingRoots[0]) : undefined
  const candidate = stored ?? bindingRoot
  if (candidate == null) return undefined
  if (stored != null && bindingRoot != null && stored !== bindingRoot) {
    return { status: 'mismatch', nodeId: stored, expectedNodeId: bindingRoot }
  }
  const entity = sampleConstructorEntityNodeId(signs)
  if (entity != null && candidate !== entity) {
    return { status: 'mismatch', nodeId: candidate, expectedNodeId: entity }
  }
  const bound = [...new Set((signs?.sampleBindingNodeIds ?? []).flatMap(id => {
    const nodeId = positiveRootId(id)
    return nodeId ? [nodeId] : []
  }))]
  if (bound.length > 1) return { status: 'ambiguous' }
  if (bound.length === 1 && candidate !== bound[0]) {
    return { status: 'mismatch', nodeId: candidate, expectedNodeId: bound[0] }
  }
  if (signs?.nodes && !signs.nodes.some(node => node.id === candidate)) {
    return { status: 'missing', nodeId: candidate }
  }
  return { status: 'ok', nodeId: candidate }
}

export function sampleConstructorRootNodeIdResolved(
  config: SampleRegistryConfig,
  signs?: SampleConstructorRootSigns,
): number | undefined {
  const resolved = resolveSampleConstructorRoot(config, signs)
  return resolved?.status === 'ok' ? resolved.nodeId : undefined
}

export function constructorFillConflictsWithRegistration(config: SampleRegistryConfig): boolean {
  return Boolean(config.constructorRegistration && config.fields.some(field => field.constructorRead && field.constructorFill !== false && !field.archived))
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
