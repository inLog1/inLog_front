import { inheritAccess } from '../../../entities/personnel/model/access'
import { fieldMovesAcrossRepeat } from '../../../entities/personnel/model/projection'
import { defaultScheduleViews } from '../../../entities/personnel/model/system-records'
import { blockIsShown, resolvedStructure, sectionViewsOf, tabIsShown } from '../../../entities/personnel/model/structure'
import { requiredColumn, resolvedTables } from '../../../entities/personnel/model/table-config'
import {
  COLUMN_FIO,
  COLUMN_STATE,
  IDENTITY_FIELD_KEYS,
  STANDARD_CARD_TABS,
  type PersonnelBlock,
  type PersonnelConfig,
  type PersonnelField,
  type PersonnelFieldOrigin,
  type PersonnelScheduleView,
  type PersonnelSectionView,
  type PersonnelTableConfig,
  type PersonnelTab,
  type PersonnelAccessRule,
} from '../../../entities/personnel/model/types'

export type ConstructorDraft = {
  tabs: PersonnelTab[]
  blocks: PersonnelBlock[]
  fields: PersonnelField[]
  columns: string[]
  sectionViews: PersonnelSectionView[]
  tableConfigs: PersonnelTableConfig[]
  scheduleViews: PersonnelScheduleView[]
}

export type DraftFailure = 'protected' | 'field_in_use' | 'block_in_use' | 'tab_in_use' | 'placement_blocked'

export type HiddenKind = 'tab' | 'block' | 'field' | 'builtin'

export type HiddenEntry = {
  kind: HiddenKind
  id: string
  label: string
  parent: string | null
  /** Set when the parent is hidden, so restoring the item alone leaves it out of the tree. */
  parentHidden: boolean
  builtinKey?: string
}

const LOCKED_COLUMNS = new Set<string>([COLUMN_FIO])

export function fieldIsShown(field: Pick<PersonnelField, 'visible' | 'archived'>): boolean {
  return field.visible && !field.archived
}

export function identityField(field: Pick<PersonnelField, 'key'>): boolean {
  return (IDENTITY_FIELD_KEYS as readonly string[]).includes(field.key)
}

export function lockedColumn(columnId: string): boolean {
  return LOCKED_COLUMNS.has(columnId)
}

export function draftFrom(config: PersonnelConfig): ConstructorDraft {
  const structure = resolvedStructure(config)
  const columns = config.columns.filter((id) => id !== COLUMN_STATE)
  if (!columns.includes(COLUMN_FIO)) columns.unshift(COLUMN_FIO)
  return sanitizeColumns({
    tabs: config.tabs.map((tab) => ({ ...tab, visible: tab.visible !== false, archived: tab.archived === true, access: tab.access ?? inheritAccess() })),
    blocks: structure.blocks.map((block) => ({ ...block, access: block.access ?? inheritAccess() })),
    fields: structure.fields.map((field) => ({
      ...field,
      access: field.access ?? inheritAccess(),
      origin: field.origin ?? (field.directoryKey ? { type: 'directory' } : { type: 'custom' }),
    })),
    columns,
    sectionViews: sectionViewsOf(config).map((view) => ({ ...view })),
    tableConfigs: resolvedTables(config),
    scheduleViews: (config.scheduleViews?.length ? config.scheduleViews : defaultScheduleViews(config.organizationId)).map((view) => ({ ...view, access: view.access ?? inheritAccess() })),
  })
}

export function emptyLabel(draft: ConstructorDraft): boolean {
  return draft.tabs.some((tab) => !tab.label.trim())
    || draft.blocks.some((block) => !block.label.trim())
    || draft.fields.some((field) => !field.label.trim())
    || draft.sectionViews.some((view) => !view.label.trim())
    || draft.scheduleViews.some((view) => !view.label.trim())
}

export function canHideTab(draft: ConstructorDraft, tab: PersonnelTab): boolean {
  if (tab.system) return false
  return !draft.fields.some((field) => field.tabId === tab.id && identityField(field))
}

export function canHideBlock(draft: ConstructorDraft, block: PersonnelBlock): boolean {
  return !block.id.endsWith(':personal') && !draft.fields.some((field) => field.blockId === block.id && identityField(field))
}

export function canHideField(field: PersonnelField): boolean {
  return !identityField(field)
}

export function canDeleteTab(draft: ConstructorDraft, tab: PersonnelTab): boolean {
  return !tab.system && tab.builtinKey !== 'employee'
    && !draft.blocks.some((block) => block.tabId === tab.id && block.id.endsWith(':personal'))
    && !draft.fields.some((field) => field.tabId === tab.id && identityField(field))
}

export function canDeleteBlock(draft: ConstructorDraft, block: PersonnelBlock): boolean {
  return !block.id.endsWith(':personal') && !draft.fields.some((field) => field.blockId === block.id && identityField(field))
}

export function canDeleteField(field: PersonnelField): boolean {
  return !identityField(field)
}

export function canDuplicateField(field: PersonnelField): boolean {
  if (field.system || identityField(field)) return false
  return field.origin?.type !== 'attribute'
}

export function canDuplicateBlock(block: PersonnelBlock): boolean {
  return !block.system
}

export function canDuplicateTab(tab: PersonnelTab): boolean {
  return !tab.system
}

export function columnAllowed(draft: ConstructorDraft, fieldId: string): boolean {
  const field = draft.fields.find((item) => item.id === fieldId)
  if (!field || !fieldIsShown(field)) return false
  if (!field.blockId) return true
  const block = draft.blocks.find((item) => item.id === field.blockId)
  return block?.kind !== 'repeating'
}

export function listHidden(draft: ConstructorDraft): HiddenEntry[] {
  return listCatalog(draft, false)
}

export function listArchived(draft: ConstructorDraft): HiddenEntry[] {
  return listCatalog(draft, true)
}

function listCatalog(draft: ConstructorDraft, archived: boolean): HiddenEntry[] {
  const entries: HiddenEntry[] = []
  for (const tab of [...draft.tabs].sort((left, right) => left.order - right.order)) {
    if (tab.archived !== archived || (!archived && tabIsShown(tab))) continue
    entries.push({ kind: 'tab', id: tab.id, label: tab.label, parent: null, parentHidden: false })
  }
  for (const block of [...draft.blocks].sort((left, right) => left.order - right.order)) {
    if (block.archived !== archived || (!archived && blockIsShown(block))) continue
    const tab = draft.tabs.find((item) => item.id === block.tabId)
    entries.push({
      kind: 'block',
      id: block.id,
      label: block.label,
      parent: tab?.label ?? null,
      parentHidden: tab ? !tabIsShown(tab) : true,
    })
  }
  for (const field of [...draft.fields].sort((left, right) => left.order - right.order)) {
    if (field.archived !== archived || (!archived && fieldIsShown(field))) continue
    const block = field.blockId ? draft.blocks.find((item) => item.id === field.blockId) : undefined
    const tab = draft.tabs.find((item) => item.id === field.tabId)
    const parentHidden = (tab ? !tabIsShown(tab) : true) || (block ? !blockIsShown(block) : false)
    entries.push({
      kind: 'field',
      id: field.id,
      label: field.label,
      parent: block?.label ?? tab?.label ?? null,
      parentHidden,
    })
  }
  if (archived) return entries
  for (const item of STANDARD_CARD_TABS) {
    if (item.key === 'employee') continue
    if (draft.tabs.some((tab) => tab.builtinKey === item.key)) continue
    entries.push({ kind: 'builtin', id: item.key, label: item.label, parent: null, parentHidden: false, builtinKey: item.key })
  }
  return entries
}

export function addTab(draft: ConstructorDraft, label: string): { draft: ConstructorDraft; id: string } {
  const id = `new:tab:${crypto.randomUUID()}`
  const tab: PersonnelTab = {
    id,
    label,
    order: draft.tabs.length,
    system: false,
    visible: true,
    archived: false,
    access: inheritAccess(),
  }
  return { draft: { ...draft, tabs: [...draft.tabs, tab] }, id }
}

export function addBlock(
  draft: ConstructorDraft,
  tabId: string,
  kind: PersonnelBlock['kind'],
  label: string,
): { draft: ConstructorDraft; id: string } {
  const id = `new:block:${crypto.randomUUID()}`
  const block: PersonnelBlock = {
    id,
    tabId,
    label,
    kind,
    order: draft.blocks.filter((item) => item.tabId === tabId).length,
    system: false,
    visible: true,
    archived: false,
    access: inheritAccess(),
  }
  return { draft: { ...draft, blocks: [...draft.blocks, block] }, id }
}

export function insertField(draft: ConstructorDraft, field: PersonnelField): ConstructorDraft {
  const siblings = draft.fields.filter((item) => item.tabId === field.tabId && (item.blockId ?? null) === (field.blockId ?? null))
  const order = siblings.reduce((max, item) => Math.max(max, item.order), -1) + 1
  return { ...draft, fields: [...draft.fields, { ...field, order }] }
}

export function restoreBuiltin(draft: ConstructorDraft, key: string, label: string): ConstructorDraft | 'protected' {
  if (key === 'employee' || draft.tabs.some((tab) => tab.builtinKey === key)) return 'protected'
  const id = `new:builtin:${key}`
  const tab: PersonnelTab = {
    id,
    label,
    order: draft.tabs.length,
    system: false,
    builtinKey: key,
    visible: true,
    archived: false,
    access: inheritAccess(),
  }
  return { ...draft, tabs: [...draft.tabs, tab] }
}

export function restoreHidden(draft: ConstructorDraft, entry: HiddenEntry): ConstructorDraft | 'protected' {
  if (entry.kind === 'builtin') return restoreBuiltin(draft, entry.builtinKey ?? entry.id, entry.label)
  if (entry.kind === 'tab') return updateTab(draft, entry.id, { visible: true, archived: false })
  if (entry.kind === 'block') return updateBlock(draft, entry.id, { visible: true, archived: false })
  return updateField(draft, entry.id, { visible: true, archived: false })
}

export const restoreArchived = restoreHidden

export function hideTab(draft: ConstructorDraft, tabId: string): ConstructorDraft | 'protected' {
  const tab = draft.tabs.find((item) => item.id === tabId)
  if (!tab || !canHideTab(draft, tab)) return 'protected'
  const next = updateTab(draft, tabId, { visible: false, archived: false })
  return sanitizeColumns({
    ...next,
    fields: next.fields.map((field) => field.tabId === tabId && !identityField(field) ? { ...field, required: false } : field),
  })
}

export function hideBlock(draft: ConstructorDraft, blockId: string): ConstructorDraft | 'protected' {
  const block = draft.blocks.find((item) => item.id === blockId)
  if (!block || !canHideBlock(draft, block)) return 'protected'
  const next = updateBlock(draft, blockId, { visible: false, archived: false })
  return sanitizeColumns({
    ...next,
    fields: next.fields.map((field) => field.blockId === blockId && !identityField(field) ? { ...field, required: false } : field),
  })
}

export function hideField(draft: ConstructorDraft, fieldId: string): ConstructorDraft | 'protected' {
  const field = draft.fields.find((item) => item.id === fieldId)
  if (!field || !canHideField(field)) return 'protected'
  return sanitizeColumns(updateField(draft, fieldId, { visible: false, required: false, archived: false }))
}

/** Retire stored schema entries rather than erase employee values or resurrect builtin fields on reload. */
export function deleteTab(draft: ConstructorDraft, tabId: string): ConstructorDraft | 'protected' | 'tab_in_use' {
  const tab = draft.tabs.find((item) => item.id === tabId)
  if (!tab) return draft
  if (!canDeleteTab(draft, tab)) return 'protected'
  return sanitizeColumns({
    ...draft,
    tabs: draft.tabs.map((item) => item.id === tabId ? { ...item, visible: false, archived: true } : item),
    blocks: draft.blocks.map((item) => item.tabId === tabId ? { ...item, visible: false, archived: true } : item),
    fields: draft.fields.map((item) => item.tabId === tabId ? { ...item, visible: false, archived: true, required: false } : item),
  })
}

export function deleteBlock(draft: ConstructorDraft, blockId: string, occupied: ReadonlySet<string>): ConstructorDraft | 'protected' | 'block_in_use' {
  const block = draft.blocks.find((item) => item.id === blockId)
  if (!block) return draft
  if (!canDeleteBlock(draft, block)) return 'protected'
  if (!block.system && !draft.fields.some((field) => field.blockId === blockId && (field.system || occupied.has(field.id)))) {
    return sanitizeColumns({ ...draft, blocks: draft.blocks.filter((item) => item.id !== blockId), fields: draft.fields.filter((item) => item.blockId !== blockId) })
  }
  return sanitizeColumns({
    ...draft,
    blocks: draft.blocks.map((item) => item.id === blockId ? { ...item, visible: false, archived: true } : item),
    fields: draft.fields.map((item) => item.blockId === blockId ? { ...item, visible: false, archived: true, required: false } : item),
  })
}

export function deleteField(draft: ConstructorDraft, fieldId: string, occupied: ReadonlySet<string>): ConstructorDraft | 'protected' | 'field_in_use' {
  const field = draft.fields.find((item) => item.id === fieldId)
  if (!field) return draft
  if (!canDeleteField(field)) return 'protected'
  if (!field.system && !occupied.has(fieldId)) return sanitizeColumns({ ...draft, fields: draft.fields.filter((item) => item.id !== fieldId) })
  return sanitizeColumns(updateField(draft, fieldId, { visible: false, archived: true, required: false }))
}

export function duplicateTab(draft: ConstructorDraft, tabId: string, copyName: (label: string) => string): ConstructorDraft | 'protected' {
  const tab = draft.tabs.find((item) => item.id === tabId)
  if (!tab || !canDuplicateTab(tab)) return 'protected'
  const id = `new:tab:${crypto.randomUUID()}`
  const copy: PersonnelTab = {
    id,
    label: copyName(tab.label).slice(0, 80),
    order: draft.tabs.length,
    system: false,
    visible: true,
    archived: false,
    access: tab.access ? { ...tab.access, viewRoleIds: [...tab.access.viewRoleIds], editRoleIds: [...tab.access.editRoleIds] } : inheritAccess(),
  }
  return { ...draft, tabs: [...draft.tabs, copy] }
}

export function duplicateBlock(draft: ConstructorDraft, blockId: string, copyName: (label: string) => string): ConstructorDraft | 'protected' {
  const block = draft.blocks.find((item) => item.id === blockId)
  if (!block || !canDuplicateBlock(block)) return 'protected'
  const id = `new:block:${crypto.randomUUID()}`
  const copy: PersonnelBlock = {
    ...block,
    id,
    label: copyName(block.label).slice(0, 80),
    system: false,
    order: block.order + 1,
    access: block.access ? { ...block.access, viewRoleIds: [...block.access.viewRoleIds], editRoleIds: [...block.access.editRoleIds] } : inheritAccess(),
  }
  const fields = draft.fields
    .filter((field) => field.blockId === blockId && canDuplicateField(field))
    .map((field) => cloneField(field, block.tabId, id, copyName(field.label)))
  return {
    ...draft,
    blocks: [...draft.blocks, copy],
    fields: [...draft.fields, ...fields],
  }
}

export function duplicateField(draft: ConstructorDraft, fieldId: string, copyName: (label: string) => string): ConstructorDraft | 'protected' {
  const field = draft.fields.find((item) => item.id === fieldId)
  if (!field || !canDuplicateField(field)) return 'protected'
  return insertField(draft, cloneField(field, field.tabId, field.blockId ?? null, copyName(field.label)))
}

export function reorderTabs(draft: ConstructorDraft, activeId: string, overId: string): ConstructorDraft {
  return {
    ...draft,
    tabs: reorderGroup(draft.tabs, activeId, overId, (tab) => tabIsShown(tab)),
  }
}

export function moveTab(draft: ConstructorDraft, tabId: string, step: number): ConstructorDraft {
  return { ...draft, tabs: moveWithin(draft.tabs, tabId, step, (tab) => tabIsShown(tab)) }
}

export function reorderBlocks(draft: ConstructorDraft, activeId: string, overId: string): ConstructorDraft {
  const active = draft.blocks.find((item) => item.id === activeId)
  const over = draft.blocks.find((item) => item.id === overId)
  if (!active || !over || active.tabId !== over.tabId) return draft
  return {
    ...draft,
    blocks: reorderGroup(draft.blocks, activeId, overId, (block) => block.tabId === active.tabId && blockIsShown(block)),
  }
}

export function moveBlockStep(draft: ConstructorDraft, blockId: string, step: number): ConstructorDraft {
  const block = draft.blocks.find((item) => item.id === blockId)
  if (!block) return draft
  return {
    ...draft,
    blocks: moveWithin(draft.blocks, blockId, step, (item) => item.tabId === block.tabId && blockIsShown(item)),
  }
}

export function moveBlockToTab(draft: ConstructorDraft, blockId: string, tabId: string): ConstructorDraft {
  if (!draft.tabs.some((tab) => tab.id === tabId)) return draft
  return {
    ...draft,
    blocks: draft.blocks.map((block) => block.id === blockId ? { ...block, tabId } : block),
    fields: draft.fields.map((field) => field.blockId === blockId ? { ...field, tabId } : field),
  }
}

export function reorderFields(draft: ConstructorDraft, activeId: string, overId: string): ConstructorDraft {
  const active = draft.fields.find((item) => item.id === activeId)
  const over = draft.fields.find((item) => item.id === overId)
  if (!active || !over) return draft
  if (active.tabId !== over.tabId || (active.blockId ?? null) !== (over.blockId ?? null)) return draft
  return {
    ...draft,
    fields: reorderGroup(
      draft.fields,
      activeId,
      overId,
      (field) => field.tabId === active.tabId && (field.blockId ?? null) === (active.blockId ?? null) && fieldIsShown(field),
    ),
  }
}

export function moveFieldStep(draft: ConstructorDraft, fieldId: string, step: number): ConstructorDraft {
  const field = draft.fields.find((item) => item.id === fieldId)
  if (!field) return draft
  return {
    ...draft,
    fields: moveWithin(
      draft.fields,
      fieldId,
      step,
      (item) => item.tabId === field.tabId && (item.blockId ?? null) === (field.blockId ?? null) && fieldIsShown(item),
    ),
  }
}

export function placeField(
  draft: ConstructorDraft,
  fieldId: string,
  tabId: string,
  blockId: string | null,
  occupied: ReadonlySet<string>,
): ConstructorDraft | 'placement_blocked' {
  const field = draft.fields.find((item) => item.id === fieldId)
  const tab = draft.tabs.find((item) => item.id === tabId)
  if (!field || !tab) return 'placement_blocked'
  const host = blockId ? draft.blocks.find((item) => item.id === blockId && item.tabId === tabId) : undefined
  if (blockId && !host) return 'placement_blocked'
  if (identityField(field) && (!tabIsShown(tab) || (host && !blockIsShown(host)))) return 'placement_blocked'
  const nextBlock = host?.id ?? null
  if (occupied.has(field.id) && fieldMovesAcrossRepeat(draft.blocks, field.blockId, nextBlock)) return 'placement_blocked'
  return sanitizeColumns(updateField(draft, fieldId, { tabId, blockId: nextBlock }))
}

export function addColumn(draft: ConstructorDraft, fieldId: string, beforeId?: string | null): ConstructorDraft {
  if (!columnAllowed(draft, fieldId) || draft.columns.includes(fieldId) || lockedColumn(fieldId)) return draft
  const columns = draft.columns.filter((column) => column !== fieldId)
  const index = beforeId ? columns.indexOf(beforeId) : columns.length
  if (index >= 0) columns.splice(index, 0, fieldId)
  else columns.push(fieldId)
  return { ...draft, columns }
}

export function removeColumn(draft: ConstructorDraft, columnId: string): ConstructorDraft {
  if (lockedColumn(columnId)) return draft
  return { ...draft, columns: draft.columns.filter((column) => column !== columnId) }
}

export function reorderColumns(draft: ConstructorDraft, activeId: string, overId: string): ConstructorDraft {
  if (lockedColumn(activeId) || lockedColumn(overId) || activeId === overId) return draft
  const from = draft.columns.indexOf(activeId)
  const to = draft.columns.indexOf(overId)
  if (from < 0 || to < 0) return draft
  const columns = [...draft.columns]
  const [item] = columns.splice(from, 1)
  if (!item) return draft
  columns.splice(to, 0, item)
  return { ...draft, columns }
}

export function moveColumn(draft: ConstructorDraft, columnId: string, step: number): ConstructorDraft {
  if (lockedColumn(columnId)) return draft
  const movable = draft.columns.filter((column) => !lockedColumn(column))
  const index = movable.indexOf(columnId)
  const target = index + step
  if (index < 0 || target < 0 || target >= movable.length) return draft
  const nextMovable = [...movable]
  const [item] = nextMovable.splice(index, 1)
  if (!item) return draft
  nextMovable.splice(target, 0, item)
  let cursor = 0
  const columns = draft.columns.map((column) => lockedColumn(column) ? column : nextMovable[cursor++] ?? column)
  return { ...draft, columns }
}

export function setViewVisible(draft: ConstructorDraft, viewId: string, visible: boolean): ConstructorDraft | 'protected' {
  const view = draft.sectionViews.find((item) => item.id === viewId)
  if (!view) return draft
  if (view.system && !visible) return 'protected'
  return {
    ...draft,
    sectionViews: draft.sectionViews.map((item) => item.id === viewId ? { ...item, visible } : item),
  }
}

export function renameView(draft: ConstructorDraft, viewId: string, label: string): ConstructorDraft {
  return {
    ...draft,
    sectionViews: draft.sectionViews.map((item) => item.id === viewId ? { ...item, label } : item),
  }
}

export function reorderViews(draft: ConstructorDraft, activeId: string, overId: string): ConstructorDraft {
  const ordered = [...draft.sectionViews].sort((left, right) => left.order - right.order)
  const from = ordered.findIndex((item) => item.id === activeId)
  const to = ordered.findIndex((item) => item.id === overId)
  if (from < 0 || to < 0 || from === to) return draft
  const next = [...ordered]
  const [item] = next.splice(from, 1)
  if (!item) return draft
  next.splice(to, 0, item)
  return { ...draft, sectionViews: next.map((view, order) => ({ ...view, order })) }
}

export function moveView(draft: ConstructorDraft, viewId: string, step: number): ConstructorDraft {
  const ordered = draft.sectionViews.filter((view) => view.key !== 'structure').sort((left, right) => left.order - right.order)
  const index = ordered.findIndex((item) => item.id === viewId)
  const target = index + step
  if (index < 0 || target < 0 || target >= ordered.length) return draft
  return reorderViews(draft, viewId, ordered[target]?.id ?? viewId)
}

export function updateTab(draft: ConstructorDraft, id: string, patch: Partial<PersonnelTab>): ConstructorDraft {
  return { ...draft, tabs: draft.tabs.map((tab) => tab.id === id ? { ...tab, ...patch } : tab) }
}

export function updateBlock(draft: ConstructorDraft, id: string, patch: Partial<PersonnelBlock>): ConstructorDraft {
  return { ...draft, blocks: draft.blocks.map((block) => block.id === id ? { ...block, ...patch } : block) }
}

export function updateField(draft: ConstructorDraft, id: string, patch: Partial<PersonnelField>): ConstructorDraft {
  return sanitizeColumns({ ...draft, fields: draft.fields.map((field) => field.id === id
    ? { ...field, ...patch, ...(identityField(field) ? { required: true, visible: true, archived: false } : {}) }
    : field) })
}

export function sanitizeColumns(draft: ConstructorDraft): ConstructorDraft {
  const columns = draft.columns.filter((column, index) => {
    if (draft.columns.indexOf(column) !== index) return false
    if (lockedColumn(column)) return true
    return columnAllowed(draft, column)
  })
  if (!columns.includes(COLUMN_FIO)) columns.unshift(COLUMN_FIO)
  if (columns.length === draft.columns.length && columns.every((column, index) => column === draft.columns[index])) return draft
  return { ...draft, columns }
}

function cloneField(field: PersonnelField, tabId: string, blockId: string | null, label: string): PersonnelField {
  const origin: PersonnelFieldOrigin = field.origin?.type === 'attribute-copy'
    ? { type: 'attribute-copy', attributeId: field.origin.attributeId }
    : field.origin?.type === 'directory'
      ? { type: 'directory' }
      : { type: 'custom' }
  return {
    ...field,
    id: `new:field:${crypto.randomUUID()}`,
    key: 'custom',
    label: label.slice(0, 120),
    tabId,
    blockId,
    system: false,
    required: false,
    sourceOwned: false,
    origin,
    access: field.access ? { ...field.access, viewRoleIds: [...field.access.viewRoleIds], editRoleIds: [...field.access.editRoleIds] } : inheritAccess(),
  }
}

function reorderGroup<T extends { id: string; order: number }>(
  items: T[],
  activeId: string,
  overId: string,
  same: (item: T) => boolean,
): T[] {
  if (activeId === overId) return items
  const group = items.filter(same).sort((left, right) => left.order - right.order)
  const from = group.findIndex((item) => item.id === activeId)
  const to = group.findIndex((item) => item.id === overId)
  if (from < 0 || to < 0) return items
  const next = [...group]
  const [item] = next.splice(from, 1)
  if (!item) return items
  next.splice(to, 0, item)
  return applyOrder(items, next.map((entry) => entry.id), same)
}

function moveWithin<T extends { id: string; order: number }>(
  items: T[],
  id: string,
  step: number,
  same: (item: T) => boolean,
): T[] {
  const group = items.filter(same).sort((left, right) => left.order - right.order)
  const index = group.findIndex((item) => item.id === id)
  const target = index + step
  if (index < 0 || target < 0 || target >= group.length) return items
  return reorderGroup(items, id, group[target]?.id ?? id, same)
}

export function setTableColumnVisible(draft: ConstructorDraft, tableId: string, columnId: string, visible: boolean): ConstructorDraft | 'protected' {
  if (!visible && requiredColumn(tableId, columnId)) return 'protected'
  return {
    ...draft,
    tableConfigs: draft.tableConfigs.map((table) => table.tableId === tableId ? {
      ...table,
      columns: table.columns.map((column) => column.id === columnId ? { ...column, visible } : column),
    } : table),
  }
}

export function renameTableColumn(draft: ConstructorDraft, tableId: string, columnId: string, label: string): ConstructorDraft {
  return {
    ...draft,
    tableConfigs: draft.tableConfigs.map((table) => table.tableId === tableId ? {
      ...table,
      columns: table.columns.map((column) => column.id === columnId ? { ...column, label: label.slice(0, 80) } : column),
    } : table),
  }
}

export function reorderTableColumns(draft: ConstructorDraft, tableId: string, activeId: string, overId: string): ConstructorDraft {
  return {
    ...draft,
    tableConfigs: draft.tableConfigs.map((table) => {
      if (table.tableId !== tableId) return table
      const ordered = [...table.columns].sort((left, right) => left.order - right.order)
      const from = ordered.findIndex((column) => column.id === activeId)
      const to = ordered.findIndex((column) => column.id === overId)
      if (from < 0 || to < 0 || from === to) return table
      const next = [...ordered]
      const [item] = next.splice(from, 1)
      if (!item) return table
      next.splice(to, 0, item)
      return { ...table, columns: next.map((column, order) => ({ ...column, order })) }
    }),
  }
}

export function setTableFilter(draft: ConstructorDraft, tableId: string, filterId: string, enabled: boolean): ConstructorDraft {
  return {
    ...draft,
    tableConfigs: draft.tableConfigs.map((table) => table.tableId === tableId ? {
      ...table,
      filters: table.filters.map((filter) => filter.id === filterId ? { ...filter, enabled } : filter),
    } : table),
  }
}

export function setTableAccess(draft: ConstructorDraft, tableId: string, access: PersonnelAccessRule): ConstructorDraft {
  return {
    ...draft,
    tableConfigs: draft.tableConfigs.map((table) => table.tableId === tableId ? { ...table, access } : table),
  }
}

export function updateScheduleView(
  draft: ConstructorDraft,
  viewId: string,
  patch: Partial<Pick<PersonnelScheduleView, 'label' | 'visible' | 'order' | 'access'>>,
): ConstructorDraft {
  return {
    ...draft,
    scheduleViews: draft.scheduleViews.map((view) => view.id === viewId ? { ...view, ...patch, label: patch.label?.slice(0, 80) ?? view.label } : view),
  }
}

export function reorderScheduleViews(draft: ConstructorDraft, activeId: string, overId: string): ConstructorDraft {
  const ordered = [...draft.scheduleViews].sort((left, right) => left.order - right.order)
  const from = ordered.findIndex((view) => view.id === activeId)
  const to = ordered.findIndex((view) => view.id === overId)
  if (from < 0 || to < 0 || from === to) return draft
  const next = [...ordered]
  const [item] = next.splice(from, 1)
  if (!item) return draft
  next.splice(to, 0, item)
  return { ...draft, scheduleViews: next.map((view, order) => ({ ...view, order })) }
}

function applyOrder<T extends { id: string; order: number }>(items: T[], orderedIds: string[], same: (item: T) => boolean): T[] {
  const shown = new Map(orderedIds.map((id, index) => [id, index]))
  const hidden = items.filter((item) => !same(item))
  return items.map((item) => {
    if (shown.has(item.id)) return { ...item, order: shown.get(item.id) ?? item.order }
    const hiddenIndex = hidden.findIndex((entry) => entry.id === item.id)
    return { ...item, order: orderedIds.length + Math.max(hiddenIndex, 0) }
  })
}
