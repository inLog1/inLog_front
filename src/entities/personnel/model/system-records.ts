import { inheritAccess } from './access'
import { personnelBlockId, personnelNamedTabId } from './structure'
import {
  STANDARD_CARD_TABS,
  STANDARD_SECTION_VIEWS,
  type DirectoryDefinition,
  type Employee,
  type PersonnelBlock,
  type PersonnelConfig,
  type PersonnelField,
  type PersonnelScheduleView,
  type PersonnelValue,
  type ScheduleViewKey,
} from './types'

/** Stable keys of the repeating blocks that feed the personnel sections. */
export const RECORD_BLOCK_KEYS = ['training', 'permits', 'medical', 'documents'] as const

function directoryId(organizationId: number, key: string): string {
  return `dir:${organizationId}:${key}`
}

function directoryFieldId(organizationId: number, directoryKey: string, fieldKey: string): string {
  return `df:${organizationId}:${directoryKey}:${fieldKey}`
}

function personnelFieldId(organizationId: number, key: string): string {
  return `pf:${organizationId}:${key}`
}

export const SYSTEM_DIRECTORIES = [
  { key: 'work-methods', title: 'Методики', description: 'Виды работ и методики, к которым оформляется допуск.' },
  { key: 'document-kinds', title: 'Виды документов', description: 'Виды документов сотрудников.' },
] as const

const SCHEDULE_LABELS: Record<ScheduleViewKey, string> = {
  training: 'Обучение',
  attestation: 'Аттестация',
  medical: 'Медосмотры',
}

/** Tables that read a card field. Hiding the field does not remove these rows. */
export const FIELD_CONSUMERS: Record<string, readonly string[]> = {
  'training-course': ['schedule.training', 'courses'],
  'training-completed-on': ['schedule.training'],
  'training-next-on': ['schedule.training'],
  'qualification-status': ['schedule.attestation'],
  'certification-until': ['schedule.attestation'],
  'certification-on': ['schedule.attestation'],
  'medical-on': ['schedule.medical'],
  'medical-until': ['schedule.medical'],
  'medical-conclusion': ['schedule.medical'],
  'permit-method': ['admissions'],
  'permit-order': ['admissions'],
  'permit-from': ['admissions'],
  'permit-until': ['admissions'],
  'permit-revoked': ['admissions'],
  'document-title': ['documents'],
  'document-kind': ['documents'],
  'document-file': ['documents'],
  'document-date': ['documents'],
  'document-number': ['documents'],
  'document-until': ['documents'],
  'document-note': ['documents'],
}

type FieldSeed = {
  key: string
  label: string
  block: string
  tab: string
  type: PersonnelField['type']
  required: boolean
  order: number
  directoryKey?: string
  group: PersonnelField['group']
}

const FIELD_SEEDS: FieldSeed[] = [
  { key: 'training-course', label: 'Курс', block: 'training', tab: 'training', type: 'text', required: true, order: 0, group: 'custom' },
  { key: 'training-completed-on', label: 'Дата последнего обучения', block: 'training', tab: 'training', type: 'date', required: false, order: 1, group: 'custom' },
  { key: 'training-next-on', label: 'Следующее обучение', block: 'training', tab: 'training', type: 'date', required: false, order: 2, group: 'custom' },
  { key: 'permit-method', label: 'Вид работ', block: 'permits', tab: 'permits', type: 'directory', required: true, order: 0, directoryKey: 'work-methods', group: 'custom' },
  { key: 'permit-order', label: 'Приказ', block: 'permits', tab: 'permits', type: 'text', required: false, order: 1, group: 'custom' },
  { key: 'permit-from', label: 'Действует с', block: 'permits', tab: 'permits', type: 'date', required: false, order: 2, group: 'custom' },
  { key: 'permit-until', label: 'Действует до', block: 'permits', tab: 'permits', type: 'date', required: false, order: 3, group: 'custom' },
  { key: 'permit-revoked', label: 'Допуск отозван', block: 'permits', tab: 'permits', type: 'checkbox', required: false, order: 4, group: 'custom' },
  { key: 'medical-on', label: 'Дата осмотра', block: 'medical', tab: 'medical', type: 'date', required: false, order: 0, group: 'custom' },
  { key: 'medical-until', label: 'Действует до', block: 'medical', tab: 'medical', type: 'date', required: false, order: 1, group: 'custom' },
  { key: 'medical-conclusion', label: 'Заключение', block: 'medical', tab: 'medical', type: 'text', required: false, order: 2, group: 'custom' },
  { key: 'document-title', label: 'Название документа', block: 'documents', tab: 'documents', type: 'text', required: true, order: 0, group: 'custom' },
  { key: 'document-kind', label: 'Вид документа', block: 'documents', tab: 'documents', type: 'directory', required: false, order: 1, directoryKey: 'document-kinds', group: 'custom' },
  { key: 'document-file', label: 'Файл', block: 'documents', tab: 'documents', type: 'file', required: false, order: 2, group: 'custom' },
  { key: 'document-date', label: 'Дата', block: 'documents', tab: 'documents', type: 'date', required: false, order: 3, group: 'custom' },
  { key: 'document-number', label: 'Номер документа', block: 'documents', tab: 'documents', type: 'text', required: false, order: 4, group: 'custom' },
  { key: 'document-until', label: 'Действует до', block: 'documents', tab: 'documents', type: 'date', required: false, order: 5, group: 'custom' },
  { key: 'document-note', label: 'Примечание', block: 'documents', tab: 'documents', type: 'textarea', required: false, order: 6, group: 'custom' },
  { key: 'certification-on', label: 'Дата последней аттестации', block: 'qualification', tab: 'qualification', type: 'date', required: false, order: 19, group: 'qualification' },
]

const BLOCK_SEEDS: Array<{ key: string; label: string; tab: string; kind: PersonnelBlock['kind'] }> = [
  { key: 'training', label: 'Обучение', tab: 'training', kind: 'repeating' },
  { key: 'permits', label: 'Допуски', tab: 'permits', kind: 'repeating' },
  { key: 'medical', label: 'Медицинские осмотры', tab: 'medical', kind: 'repeating' },
  { key: 'documents', label: 'Документы', tab: 'documents', kind: 'repeating' },
]

export function systemDirectories(organizationId: number): DirectoryDefinition[] {
  return SYSTEM_DIRECTORIES.map((item) => ({
    id: directoryId(organizationId, item.key),
    organizationId,
    key: item.key,
    title: item.title,
    description: item.description,
    revision: 1,
    source: { type: 'manual' },
    archived: false,
    fields: [{
      id: directoryFieldId(organizationId, item.key, 'title'),
      key: 'title',
      label: 'Название',
      type: 'text',
      required: true,
      archived: false,
    }],
  }))
}

export function defaultScheduleViews(organizationId: number): PersonnelScheduleView[] {
  return (Object.keys(SCHEDULE_LABELS) as ScheduleViewKey[]).map((key, order) => ({
    id: `schedule:${organizationId}:${key}`,
    key,
    label: SCHEDULE_LABELS[key],
    order,
    visible: true,
    system: true,
    access: inheritAccess(),
  }))
}

function systemBlocks(organizationId: number): PersonnelBlock[] {
  return BLOCK_SEEDS.map((item, order) => ({
    id: personnelBlockId(organizationId, item.key),
    tabId: personnelNamedTabId(organizationId, item.tab),
    label: item.label,
    kind: item.kind,
    order: 40 + order,
    system: true,
    visible: true,
    archived: false,
    access: inheritAccess(),
  }))
}

function systemFields(organizationId: number): PersonnelField[] {
  return FIELD_SEEDS.map((item) => ({
    id: personnelFieldId(organizationId, item.key),
    key: item.key,
    label: item.label,
    tabId: personnelNamedTabId(organizationId, item.tab),
    blockId: personnelBlockId(organizationId, item.block),
    group: item.group,
    type: item.type,
    directoryKey: item.directoryKey ?? null,
    required: item.required,
    visible: true,
    system: true,
    archived: false,
    order: item.order,
    sourceOwned: false,
    access: inheritAccess(),
    origin: item.directoryKey ? { type: 'directory' as const } : { type: 'custom' as const },
  }))
}

const CONFIGURABLE_VIEWS = new Set(['schedules', 'admitted', 'courses', 'documents'])

/**
 * Adds the system blocks, fields and schedule tabs that the personnel sections read.
 * Existing labels, visibility and employee rows stay as they are.
 */
export function mergeSystemStructure(config: PersonnelConfig): { config: PersonnelConfig; changed: boolean } {
  let changed = false
  const tabs = [...config.tabs]
  for (const [order, tab] of STANDARD_CARD_TABS.entries()) {
    if (tabs.some((item) => item.builtinKey === tab.key || item.id === personnelNamedTabId(config.organizationId, tab.key))) continue
    tabs.push({
      id: personnelNamedTabId(config.organizationId, tab.key),
      label: tab.label,
      order,
      system: tab.system,
      builtinKey: tab.key,
      visible: true,
      archived: false,
      access: inheritAccess(),
    })
    changed = true
  }
  const blocks = [...(config.blocks ?? [])]
  for (const block of systemBlocks(config.organizationId)) {
    if (blocks.some((item) => item.id === block.id)) continue
    blocks.push(block)
    changed = true
  }
  const fields = [...config.fields]
  for (const field of systemFields(config.organizationId)) {
    if (fields.some((item) => item.id === field.id || item.key === field.key)) continue
    fields.push(field)
    changed = true
  }
  const sectionViews = (config.sectionViews ?? []).map((view) => {
    if (!CONFIGURABLE_VIEWS.has(view.key) || view.configurable) return view
    changed = true
    return { ...view, configurable: true }
  })
  const storedSchedules = config.scheduleViews ?? []
  const scheduleViews = defaultScheduleViews(config.organizationId).map((view) => {
    const previous = storedSchedules.find((item) => item.key === view.key)
    return previous ? { ...view, ...previous, id: view.id, key: view.key, system: true } : view
  })
  if (storedSchedules.length !== scheduleViews.length || scheduleViews.some((view, index) => storedSchedules[index]?.key !== view.key)) {
    changed = true
  }
  if (!changed) return { config, changed: false }
  return {
    changed: true,
    config: { ...config, tabs, blocks, fields, sectionViews: sectionViews.length > 0 ? sectionViews : config.sectionViews, scheduleViews },
  }
}

export function fieldByKey(config: PersonnelConfig, key: string): PersonnelField | undefined {
  return config.fields.find((field) => field.key === key && !field.archived)
}

export function textValue(values: Record<string, PersonnelValue> | undefined, field: PersonnelField | undefined): string {
  if (!field || !values) return ''
  const value = values[field.id]
  return typeof value === 'string' ? value.trim() : ''
}

export function flagValue(values: Record<string, PersonnelValue> | undefined, field: PersonnelField | undefined): boolean {
  if (!field || !values) return false
  return values[field.id] === true
}

export function blockRows(employee: Employee, organizationId: number, blockKey: string) {
  const blockId = personnelBlockId(organizationId, blockKey)
  return (employee.rows ?? []).filter((row) => row.blockId === blockId)
}

export function sectionConfigurable(key: string): boolean {
  return STANDARD_SECTION_VIEWS.find((item) => item.key === key)?.configurable ?? false
}
