import { hasCorporateSuperadmin } from '../../../entities/access/model/grants'
import { inheritAccess, layerAllows } from '../../../entities/personnel/model/access'
import { repeatingStorageId } from '../../../entities/personnel/model/projection'
import { stringTypesCompatible } from '../../../entities/personnel/model/field-rules'
import { compatibleSampleRegistryConfig } from '../../../entities/sample/model/registry-config'
import { valueOccupied } from '../../../entities/personnel/model/rules'
import { defaultScheduleViews } from '../../../entities/personnel/model/system-records'
import {
  personnelNamedTabId,
  standardTabKey,
} from '../../../entities/personnel/model/structure'
import { columnCatalog, filterCatalog, isPersonnelTableId, requiredColumn } from '../../../entities/personnel/model/table-config'
import {
  COLUMN_FIO,
  DIRECTORY_CATALOG_SECTIONS,
  COLUMN_STATE,
  IDENTITY_FIELD_KEYS,
  PERSONNEL_BLOCK_KINDS,
  PERSONNEL_FIELD_TYPES,
  PERSONNEL_GROUPS,
  STANDARD_CARD_TABS,
  STANDARD_SECTION_VIEWS,
  type CatalogAttributeType,
  type DirectoryField,
  type PersonnelAccessRule,
  type PersonnelBlock,
  type PersonnelConfig,
  type PersonnelField,
  type PersonnelFieldConstraints,
  type PersonnelFieldOrigin,
  type PersonnelFieldType,
  type PersonnelGroup,
  type PersonnelScheduleView,
  type PersonnelSectionView,
  type PersonnelTableConfig,
  type PersonnelTab,
  type PersonnelValue,
} from '../../../entities/personnel/model/types'
import { toSnapshot } from '../auth/flow'
import type { MockState } from '../db/types'
import { allowedKeys } from './gate'

const ACCESS_KEYS = ['mode', 'viewRoleIds', 'editRoleIds']
const CONSTRAINT_KEYS = [
  'maxLength', 'min', 'max', 'step', 'integer', 'minDate', 'maxDate', 'dateFormat',
  'extensions', 'maxFileSizeMb', 'maxFileCount', 'photoFormats', 'maxPhotoSizeMb', 'maxPhotoCount',
  'phoneMask', 'validateEmailFormat', 'maxEmailLength', 'compareDateFieldId', 'compareDateOp',
]
const FIELD_KEYS = [
  'id', 'label', 'tabId', 'blockId', 'group', 'type', 'directoryKey', 'required', 'visible',
  'archived', 'order', 'constraints', 'access', 'origin',
]
const TAB_KEYS = ['id', 'label', 'order', 'visible', 'archived', 'access', 'builtinKey']
const BLOCK_KEYS = ['id', 'label', 'tabId', 'kind', 'order', 'visible', 'archived', 'access', 'catalogSections']
const VIEW_KEYS = ['id', 'label', 'order', 'visible']

export type ConfigError = { error: string; fieldId?: string }

function isGroup(value: unknown): value is PersonnelGroup {
  return typeof value === 'string' && (PERSONNEL_GROUPS as readonly string[]).includes(value)
}

function isFieldType(value: unknown): value is PersonnelFieldType {
  return typeof value === 'string' && (PERSONNEL_FIELD_TYPES as readonly string[]).includes(value)
}

function identityKey(key: string): boolean {
  return (IDENTITY_FIELD_KEYS as readonly string[]).includes(key)
}

function roleIdsForOrganization(state: MockState, organizationId: number): Set<string> {
  const organization = state.organizations.find((item) => item.id === organizationId)
  if (!organization) return new Set()
  const ids = new Set<string>()
  for (const role of state.roles) {
    const scope = role.ownerScope
    if (!scope || scope.type === 'corporation') {
      if (!scope || scope.corporationId === organization.corporationId) ids.add(role.id)
      continue
    }
    if (scope.type === 'organization' && scope.organizationId === organizationId) ids.add(role.id)
    if (role.organizationIds?.includes(organizationId)) ids.add(role.id)
  }
  return ids
}

function parseAccess(raw: unknown, knownRoles: Set<string>): PersonnelAccessRule | ConfigError {
  if (raw == null) return inheritAccess()
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { error: 'invalid_config' }
  const body = raw as Record<string, unknown>
  if (!allowedKeys(body, ACCESS_KEYS)) return { error: 'unknown_key' }
  if (body.mode !== 'inherit' && body.mode !== 'roles') return { error: 'invalid_config' }
  const viewRoleIds = stringList(body.viewRoleIds)
  const editRoleIds = stringList(body.editRoleIds)
  if (!viewRoleIds || !editRoleIds) return { error: 'invalid_config' }
  if (body.mode === 'inherit') return inheritAccess()
  if (viewRoleIds.some((id) => !knownRoles.has(id)) || editRoleIds.some((id) => !knownRoles.has(id))) {
    return { error: 'invalid_config' }
  }
  if (editRoleIds.some((id) => !viewRoleIds.includes(id))) return { error: 'invalid_config' }
  return { mode: 'roles', viewRoleIds, editRoleIds }
}

function stringList(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null
  if (value.some((item) => typeof item !== 'string' || !item.trim())) return null
  return value
}

function optionalNumber(value: unknown): number | null | undefined {
  if (value == null) return null
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined
  return value
}

function parseConstraints(raw: unknown): PersonnelFieldConstraints | null | ConfigError {
  if (raw == null) return null
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { error: 'invalid_config' }
  const body = raw as Record<string, unknown>
  if (!allowedKeys(body, CONSTRAINT_KEYS)) return { error: 'unknown_key' }
  const next: PersonnelFieldConstraints = {}
  for (const key of ['maxLength', 'min', 'max', 'step', 'maxFileSizeMb', 'maxFileCount', 'maxPhotoSizeMb', 'maxPhotoCount', 'maxEmailLength'] as const) {
    if (!(key in body)) continue
    const value = optionalNumber(body[key])
    if (value === undefined) return { error: 'invalid_config' }
    if (value != null) next[key] = value
  }
  if ('integer' in body) {
    if (typeof body.integer !== 'boolean') return { error: 'invalid_config' }
    if (body.integer) next.integer = true
  }
  if ('validateEmailFormat' in body) {
    if (typeof body.validateEmailFormat !== 'boolean') return { error: 'invalid_config' }
    if (body.validateEmailFormat) next.validateEmailFormat = true
  }
  for (const key of ['minDate', 'maxDate', 'extensions', 'photoFormats', 'phoneMask', 'compareDateFieldId'] as const) {
    if (!(key in body) || body[key] == null) continue
    if (typeof body[key] !== 'string') return { error: 'invalid_config' }
    const trimmed = body[key].trim()
    if (trimmed) next[key] = trimmed
  }
  if (body.dateFormat === 'dmy' || body.dateFormat === 'my' || body.dateFormat === 'y') next.dateFormat = body.dateFormat
  else if (body.dateFormat != null) return { error: 'invalid_config' }
  if (body.compareDateOp === 'gte' || body.compareDateOp === 'lte') next.compareDateOp = body.compareDateOp
  else if (body.compareDateOp != null) return { error: 'invalid_config' }
  return next
}

function parseOrigin(raw: unknown): PersonnelFieldOrigin | ConfigError {
  if (raw == null) return { type: 'custom' }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { error: 'invalid_config' }
  const body = raw as Record<string, unknown>
  if (!allowedKeys(body, ['type', 'attributeId'])) return { error: 'unknown_key' }
  if (body.type === 'custom' || body.type === 'directory') return { type: body.type }
  if ((body.type === 'attribute' || body.type === 'attribute-copy') && typeof body.attributeId === 'string' && body.attributeId.trim()) {
    return { type: body.type, attributeId: body.attributeId }
  }
  return { error: 'invalid_config' }
}

export function findCatalogAttribute(state: MockState, organizationId: number, attributeId: string, seen = new Set<string>()): Pick<DirectoryField, 'id' | 'label' | 'type' | 'required' | 'archived' | 'constraints'> | null {
  if (seen.has(attributeId)) return null
  seen.add(attributeId)
  for (const directory of state.directoryDefinitions ?? []) {
    if (directory.organizationId !== organizationId) continue
    const field = directory.fields.find((item) => item.id === attributeId && !item.archived)
    if (field) return field
  }
  const personnel = state.personnelConfigs.find((config) => config.organizationId === organizationId)?.fields.find((field) => field.id === attributeId && !field.archived && field.type !== 'directory')
  if (personnel && personnel.type !== 'directory') {
    if (personnel.origin?.type === 'attribute') return findCatalogAttribute(state, organizationId, personnel.origin.attributeId, seen)
    return { ...personnel, type: personnel.type }
  }
  if (attributeId.startsWith('sample-attribute:')) {
    const sample = compatibleSampleRegistryConfig(state.sampleRegistrySettings?.[organizationId]).fields.find((field) => field.id === attributeId.slice('sample-attribute:'.length) && !field.archived)
    if (sample && sample.type !== 'constructor' && sample.type !== 'select') {
      if (sample.attributeId) return findCatalogAttribute(state, organizationId, sample.attributeId, seen)
      return { id: attributeId, label: sample.label, type: sample.type === 'document' ? 'file' : sample.type, required: sample.requiredOverride ?? Boolean(sample.required), archived: false, constraints: sample.constraints }
    }
  }
  return null
}

function catalogType(type: CatalogAttributeType): PersonnelFieldType {
  return type
}

export function fieldHasData(state: MockState, organizationId: number, fieldId: string): boolean {
  return (state.employees ?? []).some((employee) => {
    if (employee.organizationId !== organizationId) return false
    if (valueOccupied(employee.values[fieldId])) return true
    return (employee.rows ?? []).some((row) => valueOccupied(row.values[fieldId]))
  })
}

function blockHasRows(state: MockState, organizationId: number, blockId: string): boolean {
  return (state.employees ?? []).some((employee) =>
    employee.organizationId === organizationId && (employee.rows ?? []).some((row) => row.blockId === blockId),
  )
}

export function parsePersonnelConfigWrite(
  state: MockState,
  current: PersonnelConfig,
  body: Record<string, unknown>,
): { config: PersonnelConfig } | ConfigError {
  if (!allowedKeys(body, ['organizationId', 'expectedRevision', 'tabs', 'blocks', 'fields', 'columns', 'sectionViews', 'tableConfigs', 'scheduleViews'])) {
    return { error: 'unknown_key' }
  }
  if (!Array.isArray(body.tabs) || !Array.isArray(body.fields) || !Array.isArray(body.columns)) return { error: 'invalid_config' }
  const knownRoles = roleIdsForOrganization(state, current.organizationId)
  const tabs = parseTabs(current, body.tabs, knownRoles)
  if ('error' in tabs) return tabs
  const blocksInput = Array.isArray(body.blocks)
    ? body.blocks.map((item) => rewriteTabId(item, tabs.idMap))
    : body.blocks
  const blocks = parseBlocks(current, tabs.tabs, blocksInput, knownRoles)
  if ('error' in blocks) return blocks
  const fieldsInput = body.fields.map((item) => rewriteFieldPlacement(item, tabs.idMap, blocks.idMap))
  const fields = parseFields(state, current, tabs.tabs, blocks.blocks, fieldsInput, knownRoles)
  if ('error' in fields) return fields
  const compared = checkComparisons(fields.fields)
  if (compared) return compared
  const required = checkRequiredAccess(state, current.organizationId, tabs.tabs, blocks.blocks, fields.fields)
  if (required) return required
  const columns = parseColumns(fields.fields, blocks.blocks, body.columns)
  if ('error' in columns) return columns
  const views = parseViews(current, body.sectionViews)
  if ('error' in views) return views
  const tables = parseTableConfigs(current, body.tableConfigs, knownRoles)
  if ('error' in tables) return tables
  const schedules = parseScheduleViews(current, body.scheduleViews, knownRoles)
  if ('error' in schedules) return schedules
  const loss = checkRemovals(state, current, tabs.tabs, blocks.blocks, fields.fields)
  if (loss) return loss
  return {
    config: {
      ...current,
      revision: current.revision + 1,
      tabs: tabs.tabs,
      blocks: blocks.blocks,
      fields: fields.fields,
      columns: columns.columns,
      sectionViews: views.views,
      tableConfigs: tables.tables,
      scheduleViews: schedules.views,
      createdAt: current.createdAt ?? new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  }
}

function rewriteTabId(item: unknown, tabMap: Map<string, string>): unknown {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return item
  const block = item as Record<string, unknown>
  const tabId = typeof block.tabId === 'string' ? tabMap.get(block.tabId) ?? block.tabId : block.tabId
  return { ...block, tabId }
}

function rewriteFieldPlacement(item: unknown, tabMap: Map<string, string>, blockMap: Map<string, string>): unknown {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return item
  const field = item as Record<string, unknown>
  const next: Record<string, unknown> = { ...field }
  if (typeof field.tabId === 'string') next.tabId = tabMap.get(field.tabId) ?? field.tabId
  if (typeof field.blockId === 'string') next.blockId = blockMap.get(field.blockId) ?? field.blockId
  return next
}

function parseTabs(current: PersonnelConfig, raw: unknown[], knownRoles: Set<string>): { tabs: PersonnelTab[]; idMap: Map<string, string> } | ConfigError {
  const tabs: PersonnelTab[] = []
  const seen = new Set<string>()
  const idMap = new Map<string, string>()
  for (const item of raw) {
    if (!item || typeof item !== 'object') return { error: 'invalid_config' }
    const tab = item as Record<string, unknown>
    if (!allowedKeys(tab, TAB_KEYS)) return { error: 'unknown_key' }
    if (typeof tab.label !== 'string' || !tab.label.trim() || tab.label.trim().length > 80) return { error: 'invalid_config' }
    if (typeof tab.order !== 'number' || !Number.isInteger(tab.order)) return { error: 'invalid_config' }
    const visible = tab.visible == null ? true : tab.visible
    const archived = tab.archived == null ? false : tab.archived
    if (typeof visible !== 'boolean' || typeof archived !== 'boolean') return { error: 'invalid_config' }
    const id = typeof tab.id === 'string' ? tab.id : ''
    const previous = id.startsWith('new:') ? undefined : current.tabs.find((entry) => entry.id === id)
    const access = tab.access === undefined && previous
      ? (previous.access ?? inheritAccess())
      : parseAccess(tab.access, knownRoles)
    if ('error' in access) return access
    const builtin = typeof tab.builtinKey === 'string' ? tab.builtinKey : standardTabKey(id)
    if (id.startsWith('new:')) {
      const key = builtin && STANDARD_CARD_TABS.some((item) => item.key === builtin) ? builtin : null
      const stable = key ? personnelNamedTabId(current.organizationId, key) : `tab-${crypto.randomUUID()}`
      if (seen.has(stable) || current.tabs.some((entry) => entry.id === stable)) return { error: 'invalid_config' }
      if (key === 'employee') return { error: 'system_field' }
      tabs.push({
        id: stable,
        label: tab.label.trim(),
        order: tab.order,
        system: false,
        builtinKey: key,
        visible,
        archived,
        access,
      })
      seen.add(stable)
      idMap.set(id, stable)
      continue
    }
    if (!previous || seen.has(previous.id)) return { error: 'invalid_config' }
    if (previous.system && (!visible || archived)) return { error: 'system_field' }
    seen.add(previous.id)
    tabs.push({
      ...previous,
      label: tab.label.trim(),
      order: tab.order,
      visible,
      archived,
      access,
      builtinKey: previous.builtinKey ?? builtin,
    })
    idMap.set(id, previous.id)
  }
  if (!current.tabs.filter((tab) => tab.system).every((tab) => seen.has(tab.id))) return { error: 'system_field' }
  return { tabs, idMap }
}

function parseBlocks(
  current: PersonnelConfig,
  tabs: PersonnelTab[],
  raw: unknown,
  knownRoles: Set<string>,
): { blocks: PersonnelBlock[]; idMap: Map<string, string> } | ConfigError {
  if (raw == null) {
    const idMap = new Map((current.blocks ?? []).map((block) => [block.id, block.id]))
    return { blocks: current.blocks ?? [], idMap }
  }
  if (!Array.isArray(raw)) return { error: 'invalid_config' }
  const source = raw
  const tabIds = new Set(tabs.map((tab) => tab.id))
  const blocks: PersonnelBlock[] = []
  const seen = new Set<string>()
  const idMap = new Map<string, string>()
  for (const item of source) {
    if (!item || typeof item !== 'object') return { error: 'invalid_config' }
    const block = item as Record<string, unknown>
    if (!allowedKeys(block, BLOCK_KEYS)) return { error: 'unknown_key' }
    if (typeof block.label !== 'string' || !block.label.trim() || block.label.trim().length > 80) return { error: 'invalid_config' }
    if (typeof block.tabId !== 'string' || !tabIds.has(block.tabId)) return { error: 'invalid_config' }
    if (typeof block.kind !== 'string' || !(PERSONNEL_BLOCK_KINDS as readonly string[]).includes(block.kind)) return { error: 'invalid_config' }
    if (typeof block.order !== 'number' || !Number.isInteger(block.order)) return { error: 'invalid_config' }
    if (typeof block.visible !== 'boolean' || typeof block.archived !== 'boolean') return { error: 'invalid_config' }
    const access = parseAccess(block.access, knownRoles)
    if ('error' in access) return access
    const id = typeof block.id === 'string' ? block.id : ''
    const catalogSections = block.catalogSections as PersonnelBlock['catalogSections']
    if (catalogSections !== undefined && (!Array.isArray(catalogSections) || catalogSections.length === 0 || catalogSections.some((section) => !(DIRECTORY_CATALOG_SECTIONS as readonly string[]).includes(section)) || new Set(catalogSections).size !== catalogSections.length)) return { error: 'invalid_config' }
    if (id.startsWith('new:')) {
      const nextId = `block-${crypto.randomUUID()}`
      blocks.push({
        id: nextId,
        catalogSections,
        tabId: block.tabId,
        label: block.label.trim(),
        kind: block.kind as PersonnelBlock['kind'],
        order: block.order,
        system: false,
        visible: block.visible,
        archived: block.archived,
        access,
      })
      idMap.set(id, nextId)
      continue
    }
    const previous = (current.blocks ?? []).find((entry) => entry.id === id)
    if (previous) {
      if (seen.has(previous.id)) return { error: 'invalid_config' }
      if (previous.system && previous.kind !== block.kind) return { error: 'system_field' }
      if (previous.id.endsWith(':personal') && (!block.visible || block.archived)) return { error: 'system_field' }
      if (previous.id.endsWith(':personal') && catalogSections && !catalogSections.includes('personnel')) return { error: 'system_field' }
      seen.add(previous.id)
      blocks.push({
        ...previous,
        catalogSections: catalogSections ?? previous.catalogSections,
        tabId: block.tabId,
        label: block.label.trim(),
        kind: previous.system ? previous.kind : block.kind as PersonnelBlock['kind'],
        order: block.order,
        visible: block.visible,
        archived: block.archived,
        access,
      })
      idMap.set(id, previous.id)
      continue
    }
    if (!id || seen.has(id)) return { error: 'invalid_config' }
    seen.add(id)
    blocks.push({
      id,
      catalogSections,
      tabId: block.tabId,
      label: block.label.trim(),
      kind: block.kind as PersonnelBlock['kind'],
      order: block.order,
      system: false,
      visible: block.visible,
      archived: block.archived,
      access,
    })
    idMap.set(id, id)
  }
  if ((current.blocks ?? []).some((block) => block.id.endsWith(':personal') && !seen.has(block.id))) return { error: 'system_field' }
  return { blocks, idMap }
}

function parseFields(
  state: MockState,
  current: PersonnelConfig,
  tabs: PersonnelTab[],
  blocks: PersonnelBlock[],
  raw: unknown[],
  knownRoles: Set<string>,
): { fields: PersonnelField[] } | ConfigError {
  const fields: PersonnelField[] = []
  const seen = new Set<string>()
  const clientIds = new Map<string, string>()
  const tabIds = new Set(tabs.map((tab) => tab.id))
  const blockIds = new Set(blocks.map((block) => block.id))
  for (const item of raw) {
    if (!item || typeof item !== 'object') return { error: 'invalid_config' }
    const field = item as Record<string, unknown>
    if (!allowedKeys(field, FIELD_KEYS)) return { error: 'unknown_key' }
    if (typeof field.label !== 'string' || !field.label.trim() || field.label.trim().length > 120) return { error: 'invalid_config' }
    if (typeof field.tabId !== 'string' || !tabIds.has(field.tabId)) return { error: 'invalid_config' }
    if (!isGroup(field.group) || !isFieldType(field.type)) return { error: 'invalid_config' }
    if (typeof field.required !== 'boolean' || typeof field.visible !== 'boolean' || typeof field.archived !== 'boolean') {
      return { error: 'invalid_config' }
    }
    if (typeof field.order !== 'number' || !Number.isInteger(field.order)) return { error: 'invalid_config' }
    if (field.required && (!field.visible || field.archived)) return { error: 'invalid_config' }
    const directoryKey = field.directoryKey == null ? null : field.directoryKey
    if (directoryKey != null && typeof directoryKey !== 'string') return { error: 'invalid_config' }
    const id = typeof field.id === 'string' ? field.id : ''
    const previous = id.startsWith('new:') ? undefined : current.fields.find((entry) => entry.id === id)
    const blockId = resolveBlockId(field, previous, blocks, String(field.tabId))
    if (typeof blockId !== 'string' && blockId !== null) return blockId
    if (typeof blockId === 'string' && !blockIds.has(blockId)) return { error: 'invalid_config' }
    const constraints = resolveConstraints(field, previous)
    if (constraints && 'error' in constraints) return constraints
    const access = resolveAccess(field, previous, knownRoles)
    if ('error' in access) return access
    const origin = resolveOrigin(field, previous)
    if ('error' in origin) return origin
    const tab = tabs.find((entry) => entry.id === field.tabId)
    if (field.required && tab && (tab.visible === false || tab.archived)) return { error: 'invalid_config' }
    if (id.startsWith('new:')) {
      const created = createField(state, current, field, directoryKey, blockId, constraints, access, origin)
      if ('error' in created) return created
      clientIds.set(id, created.field.id)
      fields.push(created.field)
      continue
    }
    if (!previous || seen.has(previous.id)) return { error: 'unknown_field' }
    seen.add(previous.id)
    const previousHost = repeatingStorageId(current.blocks, previous.blockId)
    const nextHost = repeatingStorageId(blocks, blockId)
    if (previousHost !== nextHost && fieldHasData(state, current.organizationId, previous.id)) {
      return { error: 'placement_blocked', fieldId: previous.id }
    }
    const next = applyExistingField(state, current, previous, field, directoryKey, blockId, constraints, access, origin)
    if ('error' in next) return next
    fields.push(next.field)
  }
  for (const previous of current.fields) {
    if (!seen.has(previous.id) && fields.some((field) => field.origin?.type === 'attribute' && field.origin.attributeId === previous.id)) return { error: 'field_in_use', fieldId: previous.id }
    if (previous.system && !seen.has(previous.id)) return { error: 'system_field', fieldId: previous.id }
    if (!previous.system && !seen.has(previous.id) && fieldHasData(state, current.organizationId, previous.id)) {
      return { error: 'field_in_use', fieldId: previous.id }
    }
  }
  const visibleTabs = new Set(tabs.filter((tab) => tab.visible !== false && !tab.archived).map((tab) => tab.id))
  const rewritten = fields.map((field) => {
    const other = field.constraints?.compareDateFieldId
    const stable = other ? clientIds.get(other) : undefined
    if (!other || !stable) return field
    return { ...field, constraints: { ...field.constraints, compareDateFieldId: stable } }
  })
  for (const field of rewritten) {
    if (identityKey(field.key) && (!field.visible || !field.required || field.archived || !visibleTabs.has(field.tabId))) {
      return { error: 'system_field', fieldId: field.id }
    }
  }
  return { fields: rewritten }
}

function resolveBlockId(
  field: Record<string, unknown>,
  previous: PersonnelField | undefined,
  blocks: PersonnelBlock[],
  tabId: string,
): string | null | ConfigError {
  if (!('blockId' in field)) {
    const kept = previous?.blockId
    const host = kept ? blocks.find((block) => block.id === kept) : undefined
    return host && host.tabId === tabId ? kept ?? null : null
  }
  if (field.blockId == null || field.blockId === '') return null
  if (typeof field.blockId !== 'string') return { error: 'invalid_config' }
  const host = blocks.find((block) => block.id === field.blockId)
  if (!host || host.tabId !== tabId) return { error: 'invalid_config' }
  return field.blockId
}

function resolveConstraints(
  field: Record<string, unknown>,
  previous: PersonnelField | undefined,
): PersonnelFieldConstraints | null | ConfigError {
  if (!('constraints' in field)) return previous?.constraints ?? null
  return parseConstraints(field.constraints)
}

function resolveAccess(
  field: Record<string, unknown>,
  previous: PersonnelField | undefined,
  knownRoles: Set<string>,
): PersonnelAccessRule | ConfigError {
  if (!('access' in field) && previous) return previous.access ?? inheritAccess()
  return parseAccess(field.access, knownRoles)
}

function resolveOrigin(
  field: Record<string, unknown>,
  previous: PersonnelField | undefined,
): PersonnelFieldOrigin | ConfigError {
  if (!('origin' in field) && previous) return previous.origin ?? { type: 'custom' }
  return parseOrigin(field.origin)
}

function createField(
  state: MockState,
  current: PersonnelConfig,
  field: Record<string, unknown>,
  directoryKey: string | null,
  blockId: string | null,
  constraints: PersonnelFieldConstraints | null,
  access: PersonnelAccessRule,
  origin: PersonnelFieldOrigin,
): { field: PersonnelField } | ConfigError {
  let type = field.type as PersonnelFieldType
  let label = String(field.label).trim()
  let nextConstraints = constraints
  let nextDirectory = directoryKey
  if (origin.type === 'attribute' || origin.type === 'attribute-copy') {
    const attribute = findCatalogAttribute(state, current.organizationId, origin.attributeId)
    if (!attribute) return { error: 'invalid_config' }
    type = catalogType(attribute.type)
    if (origin.type === 'attribute') {
      label = attribute.label
      nextConstraints = { ...(attribute.constraints ?? {}), ...(constraints ?? {}) }
    } else if (!nextConstraints) nextConstraints = attribute.constraints ?? null
    nextDirectory = null
  }
  if (type === 'directory') {
    const definition = (state.directoryDefinitions ?? []).find((entry) => entry.organizationId === current.organizationId && entry.key === nextDirectory && !entry.archived)
    if (!definition) return { error: 'invalid_config' }
  } else if (nextDirectory != null) return { error: 'invalid_config' }
  return {
    field: {
      id: `pf:${current.organizationId}:custom:${crypto.randomUUID()}`,
      key: 'custom',
      label,
      tabId: String(field.tabId),
      blockId,
      group: field.group as PersonnelGroup,
      type,
      directoryKey: nextDirectory,
      required: Boolean(field.required),
      visible: Boolean(field.visible),
      system: false,
      archived: Boolean(field.archived),
      order: Number(field.order),
      sourceOwned: false,
      constraints: nextConstraints ?? undefined,
      access,
      origin: type === 'directory' ? { type: 'directory' } : origin,
    },
  }
}

function applyExistingField(
  state: MockState,
  current: PersonnelConfig,
  previous: PersonnelField,
  field: Record<string, unknown>,
  directoryKey: string | null,
  blockId: string | null,
  constraints: PersonnelFieldConstraints | null,
  access: PersonnelAccessRule,
  origin: PersonnelFieldOrigin,
): { field: PersonnelField } | ConfigError {
  let type = field.type as PersonnelFieldType
  let label = String(field.label).trim()
  let nextDirectory = directoryKey
  let nextConstraints = constraints
  const linked = previous.origin?.type === 'attribute' ? previous.origin : origin.type === 'attribute' ? origin : null
  if (linked && linked.type === 'attribute') {
    const attribute = findCatalogAttribute(state, current.organizationId, linked.attributeId)
    if (!attribute) {
      if (type !== previous.type || nextDirectory != null) return { error: 'type_change_blocked', fieldId: previous.id }
      type = previous.type
      label = previous.label
      nextDirectory = null
    } else {
      const attributeType = catalogType(attribute.type)
      const occupied = fieldHasData(state, current.organizationId, previous.id)
      if (occupied && !stringTypesCompatible(previous.type, attributeType)) return { error: 'type_change_blocked', fieldId: previous.id }
      type = occupied && !stringTypesCompatible(previous.type, attributeType) ? previous.type : attributeType
      label = attribute.label
      nextDirectory = null
      nextConstraints = { ...(attribute.constraints ?? {}), ...(constraints ?? {}) }
    }
  }
  if (previous.system && (previous.type !== type || (previous.directoryKey ?? null) !== nextDirectory)) {
    return { error: 'system_field', fieldId: previous.id }
  }
  if (!previous.system && (previous.type !== type || (previous.directoryKey ?? null) !== nextDirectory) && fieldHasData(state, current.organizationId, previous.id) && !stringTypesCompatible(previous.type, type)) {
    return { error: 'type_change_blocked', fieldId: previous.id }
  }
  if (previous.type !== type && !stringTypesCompatible(previous.type, type) && current.fields.some((consumer) => consumer.origin?.type === 'attribute' && consumer.origin.attributeId === previous.id && fieldHasData(state, current.organizationId, consumer.id))) return { error: 'type_change_blocked', fieldId: previous.id }
  if (type === 'directory') {
    const definition = (state.directoryDefinitions ?? []).find((entry) => entry.organizationId === current.organizationId && entry.key === nextDirectory)
    if (!definition) return { error: 'invalid_config' }
  } else if (nextDirectory != null) return { error: 'invalid_config' }
  return {
    field: {
      ...previous,
      label,
      tabId: String(field.tabId),
      blockId,
      group: field.group as PersonnelGroup,
      type: previous.system ? previous.type : type,
      directoryKey: previous.system ? previous.directoryKey : nextDirectory,
      required: Boolean(field.required),
      visible: Boolean(field.visible),
      archived: Boolean(field.archived),
      order: Number(field.order),
      constraints: nextConstraints ?? undefined,
      access,
      origin: previous.origin ?? (type === 'directory' ? { type: 'directory' } : origin),
    },
  }
}

function checkComparisons(fields: PersonnelField[]): ConfigError | null {
  const dates = new Map(fields.filter((field) => field.type === 'date').map((field) => [field.id, field]))
  for (const field of fields) {
    const other = field.constraints?.compareDateFieldId
    if (!other) continue
    if (other === field.id || !dates.has(other)) return { error: 'invalid_config', fieldId: field.id }
  }
  return null
}

function checkRequiredAccess(
  state: MockState,
  organizationId: number,
  tabs: PersonnelTab[],
  blocks: PersonnelBlock[],
  fields: PersonnelField[],
): ConfigError | null {
  const creators = state.roles.filter((role) => role.grantIds.includes('g-personnel-create') && roleIdsForOrganization(state, organizationId).has(role.id))
  for (const field of fields) {
    if (!field.required || !field.visible || field.archived) continue
    const tab = tabs.find((item) => item.id === field.tabId)
    const block = field.blockId ? blocks.find((item) => item.id === field.blockId) : undefined
    for (const role of creators) {
      if (!layerAllows([tab?.access, block?.access, field.access], [role.id], 'edit', false)) {
        return { error: 'required_inaccessible', fieldId: field.id }
      }
    }
  }
  return null
}

function parseTableConfigs(
  current: PersonnelConfig,
  raw: unknown,
  knownRoles: Set<string>,
): { tables: PersonnelTableConfig[] | undefined } | ConfigError {
  if (raw == null) return { tables: current.tableConfigs }
  if (!Array.isArray(raw)) return { error: 'invalid_config' }
  const tables: PersonnelTableConfig[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return { error: 'invalid_config' }
    const body = item as Record<string, unknown>
    if (!allowedKeys(body, ['tableId', 'columns', 'filters', 'access'])) return { error: 'unknown_key' }
    if (typeof body.tableId !== 'string' || !isPersonnelTableId(body.tableId) || seen.has(body.tableId)) return { error: 'invalid_config' }
    seen.add(body.tableId)
    if (!Array.isArray(body.columns) || !Array.isArray(body.filters)) return { error: 'invalid_config' }
    const allowedColumns = new Set(columnCatalog(body.tableId))
    const columns: PersonnelTableConfig['columns'] = []
    for (const column of body.columns) {
      if (!column || typeof column !== 'object' || Array.isArray(column)) return { error: 'invalid_config' }
      const entry = column as Record<string, unknown>
      if (!allowedKeys(entry, ['id', 'visible', 'order', 'label'])) return { error: 'unknown_key' }
      if (typeof entry.id !== 'string' || !allowedColumns.has(entry.id) || columns.some((item) => item.id === entry.id)) return { error: 'invalid_config' }
      if (typeof entry.visible !== 'boolean' || typeof entry.order !== 'number' || typeof entry.label !== 'string') return { error: 'invalid_config' }
      if (entry.label.trim().length > 80) return { error: 'invalid_config' }
      if (requiredColumn(body.tableId, entry.id) && !entry.visible) return { error: 'system_field' }
      columns.push({ id: entry.id, visible: entry.visible, order: entry.order, label: entry.label.trim() })
    }
    if (columns.length !== allowedColumns.size) return { error: 'invalid_config' }
    const allowedFilters = new Set(filterCatalog(body.tableId))
    const filters: PersonnelTableConfig['filters'] = []
    for (const filter of body.filters) {
      if (!filter || typeof filter !== 'object' || Array.isArray(filter)) return { error: 'invalid_config' }
      const entry = filter as Record<string, unknown>
      if (!allowedKeys(entry, ['id', 'enabled'])) return { error: 'unknown_key' }
      if (typeof entry.id !== 'string' || !allowedFilters.has(entry.id) || filters.some((item) => item.id === entry.id)) return { error: 'invalid_config' }
      if (typeof entry.enabled !== 'boolean') return { error: 'invalid_config' }
      filters.push({ id: entry.id, enabled: entry.enabled })
    }
    if (filters.length !== allowedFilters.size) return { error: 'invalid_config' }
    const access = parseAccess(body.access, knownRoles)
    if ('error' in access) return access
    tables.push({ tableId: body.tableId, columns, filters, access })
  }
  return { tables }
}

function parseScheduleViews(
  current: PersonnelConfig,
  raw: unknown,
  knownRoles: Set<string>,
): { views: PersonnelScheduleView[] | undefined } | ConfigError {
  if (raw == null) return { views: current.scheduleViews }
  if (!Array.isArray(raw)) return { error: 'invalid_config' }
  const defaults = defaultScheduleViews(current.organizationId)
  const views: PersonnelScheduleView[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return { error: 'invalid_config' }
    const body = item as Record<string, unknown>
    if (!allowedKeys(body, ['id', 'label', 'order', 'visible', 'access'])) return { error: 'unknown_key' }
    if (typeof body.id !== 'string' || typeof body.label !== 'string' || !body.label.trim() || body.label.trim().length > 80) return { error: 'invalid_config' }
    if (typeof body.order !== 'number' || typeof body.visible !== 'boolean') return { error: 'invalid_config' }
    const previous = defaults.find((view) => view.id === body.id)
    if (!previous || seen.has(previous.id)) return { error: 'invalid_config' }
    seen.add(previous.id)
    const access = parseAccess(body.access, knownRoles)
    if ('error' in access) return access
    views.push({ ...previous, label: body.label.trim(), order: body.order, visible: body.visible, access })
  }
  if (defaults.some((view) => !seen.has(view.id))) return { error: 'invalid_config' }
  return { views }
}

function parseColumns(fields: PersonnelField[], blocks: PersonnelBlock[], raw: unknown[]): { columns: string[] } | ConfigError {
  if (!raw.includes(COLUMN_FIO)) return { error: 'system_field' }
  const repeating = new Set(blocks.filter((block) => block.kind === 'repeating').map((block) => block.id))
  const allowed = new Set(fields.filter((field) => field.visible && !field.archived && !(field.blockId && repeating.has(field.blockId))).map((field) => field.id))
  allowed.add(COLUMN_FIO)
  allowed.add(COLUMN_STATE)
  const columns: string[] = []
  for (const item of raw) {
    if (typeof item !== 'string' || !allowed.has(item) || columns.includes(item)) return { error: 'invalid_config' }
    if (item !== COLUMN_STATE) columns.push(item)
  }
  return { columns }
}

function parseViews(current: PersonnelConfig, raw: unknown): { views: PersonnelSectionView[] } | ConfigError {
  const defaults = current.sectionViews && current.sectionViews.length > 0
    ? current.sectionViews
    : STANDARD_SECTION_VIEWS.map((item, order) => ({
      id: `view:${current.organizationId}:${item.key}`,
      key: item.key,
      label: item.label,
      order,
      visible: true,
      system: item.system,
      configurable: item.configurable,
    }))
  if (raw == null) return { views: defaults }
  if (!Array.isArray(raw)) return { error: 'invalid_config' }
  const views: PersonnelSectionView[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    if (!item || typeof item !== 'object') return { error: 'invalid_config' }
    const view = item as Record<string, unknown>
    if (!allowedKeys(view, VIEW_KEYS)) return { error: 'unknown_key' }
    if (typeof view.id !== 'string' || typeof view.label !== 'string' || !view.label.trim()) return { error: 'invalid_config' }
    if (typeof view.order !== 'number' || typeof view.visible !== 'boolean') return { error: 'invalid_config' }
    const previous = defaults.find((entry) => entry.id === view.id)
    if (!previous || seen.has(previous.id)) return { error: 'invalid_config' }
    if (previous.system && !view.visible) return { error: 'system_field' }
    seen.add(previous.id)
    views.push({ ...previous, label: view.label.trim(), order: view.order, visible: view.visible })
  }
  if (defaults.some((view) => !seen.has(view.id))) return { error: 'invalid_config' }
  return { views }
}

function checkRemovals(
  state: MockState,
  current: PersonnelConfig,
  tabs: PersonnelTab[],
  blocks: PersonnelBlock[],
  fields: PersonnelField[],
): ConfigError | null {
  const blockIds = new Set(blocks.map((block) => block.id))
  for (const previous of current.blocks ?? []) {
    if (blockIds.has(previous.id)) continue
    if (blockHasRows(state, current.organizationId, previous.id)) return { error: 'block_in_use', fieldId: previous.id }
    if (fields.some((field) => field.blockId === previous.id)) return { error: 'invalid_config' }
  }
  const tabIds = new Set(tabs.map((tab) => tab.id))
  for (const previous of current.tabs) {
    if (tabIds.has(previous.id)) continue
    if (fields.some((field) => field.tabId === previous.id)) return { error: 'tab_in_use' }
  }
  return null
}

export function viewerRoleIds(state: MockState, userId: number, organizationId: number): string[] {
  const organization = state.organizations.find((item) => item.id === organizationId)
  if (!organization) return []
  return state.assignments.flatMap((assignment) => {
    if (assignment.userId !== userId) return []
    const scope = assignment.scope
    if (scope.type === 'corporation' && scope.corporationId === organization.corporationId) return [assignment.roleId]
    if ((scope.type === 'organization' || scope.type === 'project') && scope.organizationId === organizationId) return [assignment.roleId]
    return []
  })
}

export function viewerIsSuperadmin(state: MockState, userId: number): boolean {
  return hasCorporateSuperadmin(toSnapshot(state), userId)
}

export function storedValue(values: Record<string, PersonnelValue>, fieldId: string): PersonnelValue | undefined {
  return values[fieldId]
}
