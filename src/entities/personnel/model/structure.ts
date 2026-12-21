import { inheritAccess } from './access'
import type {
  PersonnelBlock,
  PersonnelConfig,
  PersonnelField,
  PersonnelSectionView,
  PersonnelTab,
} from './types'
import { STANDARD_CARD_TABS, STANDARD_SECTION_VIEWS } from './types'

const GROUP_LABELS: Record<string, string> = {
  personal: 'Личная информация',
  contacts: 'Контакты',
  work: 'Работа',
  tenure: 'Стаж',
  qualification: 'Квалификация',
  custom: 'Дополнительно',
}

export function personnelNamedTabId(organizationId: number, key: string): string {
  return `tab:${organizationId}:${key}`
}

export function personnelBlockId(organizationId: number, key: string): string {
  return `block:${organizationId}:${key}`
}

export function personnelSectionViewId(organizationId: number, key: string): string {
  return `view:${organizationId}:${key}`
}

export function defaultSectionViews(organizationId: number): PersonnelSectionView[] {
  return STANDARD_SECTION_VIEWS.map((item, order) => ({
    id: personnelSectionViewId(organizationId, item.key),
    key: item.key,
    label: item.label,
    order,
    visible: true,
    system: item.system,
    configurable: item.configurable,
  }))
}

export function tabIsShown(tab: Pick<PersonnelTab, 'visible' | 'archived'>): boolean {
  return tab.visible !== false && tab.archived !== true
}

export function blockIsShown(block: Pick<PersonnelBlock, 'visible' | 'archived'>): boolean {
  return block.visible && !block.archived
}

/** Older configs stored groups instead of blocks. The ids are stable for a later save. */
export function resolvedStructure(config: PersonnelConfig): { blocks: PersonnelBlock[]; fields: PersonnelField[] } {
  const stored = config.blocks ?? []
  if (stored.length > 0) {
    return { blocks: stored, fields: config.fields }
  }
  const groups = new Map<string, { tabId: string; order: number }>()
  for (const field of config.fields) {
    const current = groups.get(field.group)
    if (!current || field.order < current.order) groups.set(field.group, { tabId: field.tabId, order: field.order })
  }
  const blocks: PersonnelBlock[] = [...groups.entries()].map(([group, place], index) => ({
    id: personnelBlockId(config.organizationId, group),
    tabId: place.tabId,
    label: GROUP_LABELS[group] ?? group,
    kind: 'single',
    order: index,
    system: config.fields.some((field) => field.group === group && field.system),
    visible: true,
    archived: false,
    access: inheritAccess(),
  }))
  const fields = config.fields.map((field) => ({
    ...field,
    blockId: field.blockId ?? personnelBlockId(config.organizationId, field.group),
  }))
  return { blocks, fields }
}

export function repeatingBlockIds(blocks: readonly PersonnelBlock[]): Set<string> {
  return new Set(blocks.filter((block) => block.kind === 'repeating').map((block) => block.id))
}

export function fieldOnRepeatingBlock(field: PersonnelField, blocks: readonly PersonnelBlock[]): boolean {
  if (!field.blockId) return false
  return blocks.some((block) => block.id === field.blockId && block.kind === 'repeating')
}

export function sectionViewsOf(config: PersonnelConfig): PersonnelSectionView[] {
  const views = config.sectionViews
  if (views && views.length > 0) return [...views].sort((left, right) => left.order - right.order)
  return defaultSectionViews(config.organizationId)
}

export function standardTabKey(id: string): string | null {
  if (!id.startsWith('new:builtin:')) return null
  const key = id.slice('new:builtin:'.length)
  return STANDARD_CARD_TABS.some((item) => item.key === key) ? key : null
}
