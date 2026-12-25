import { parseFieldValue } from '../../../entities/personnel/model/field-rules'
import { fieldOnRepeatingBlock } from '../../../entities/personnel/model/structure'
import {
  COLUMN_FIO,
  COLUMN_STATE,
  type DirectoryDefinition,
  type Employee,
  type PersonnelConfig,
  type PersonnelPermissions,
  type PersonnelRepeatRow,
  type PersonnelValue,
} from '../../../entities/personnel/model/types'
import { externalIdentityClash, valueOccupied } from '../../../entities/personnel/model/rules'
import { fieldHasData, parsePersonnelConfigWrite, viewerIsSuperadmin, viewerRoleIds } from './config-write'
import { assertTrainingCourses } from './records'
import { canEditField, editableFieldIds, projectConfig, projectRows, projectValues, viewerAccess } from './visibility'
import type { FlowResult } from '../auth/flow'
import type { MockState, MockUser } from '../db/types'
import { canCreateDirectoryRecord, directoryHasRecords, directoryPermissions, findReference, referenceOptions } from './directories'
import { sourceHasKnownReferences } from './source-usage'
import { allowedKeys, allows, done, enter, problem, revisionOf } from './gate'

function configs(state: MockState): PersonnelConfig[] {
  return state.personnelConfigs ?? []
}

function employees(state: MockState): Employee[] {
  return state.employees ?? []
}

function configOf(state: MockState, organizationId: number): PersonnelConfig | null {
  const config = configs(state).find((item) => item.organizationId === organizationId)
  // Writes validate the same source type and constraints that the card displays.
  return config ? projectConfig(state, config, { roleIds: [], superadmin: false, structure: true }) : null
}

export function personnelPermissions(state: MockState, userId: number, organizationId: number): PersonnelPermissions {
  return {
    create: allows(state, userId, organizationId, 'personnel', 'create'),
    update: allows(state, userId, organizationId, 'personnel', 'update'),
    archive: allows(state, userId, organizationId, 'personnel', 'archive'),
    structure: allows(state, userId, organizationId, 'personnel.structure', 'update'),
    account: allows(state, userId, organizationId, 'personnel.account', 'update'),
    users: allows(state, userId, organizationId, 'access-users', 'read'),
    roles: allows(state, userId, organizationId, 'roles', 'read'),
    directoriesUpdate: directoryPermissions(state, userId, organizationId).update,
  }
}

function workspaceReady(state: MockState, organizationId: number): boolean {
  return (state.organizationWorkspaces ?? []).some((item) => item.organizationId === organizationId) && configOf(state, organizationId) != null
}

function optionsFor(state: MockState, userId: number, config: PersonnelConfig) {
  const keys = [...new Set(config.fields.flatMap((field) => field.directoryKey ? [field.directoryKey] : []))]
  const options: Record<string, {
    directoryId: string
    title: string
    archived: boolean
    canAdd: boolean
    source: DirectoryDefinition['source']
    fields: DirectoryDefinition['fields']
    records: ReturnType<typeof referenceOptions>
  }> = {}
  for (const key of keys) {
    const definition = (state.directoryDefinitions ?? []).find((item) => item.organizationId === config.organizationId && item.key === key)
    if (!definition) continue
    options[key] = {
      directoryId: definition.id,
      title: definition.title,
      archived: definition.archived,
      canAdd: canCreateDirectoryRecord(state, userId, definition),
      source: definition.source,
      fields: definition.fields,
      records: referenceOptions(state, config.organizationId, key),
    }
  }
  return options
}

function configBody(state: MockState, userId: number, config: PersonnelConfig) {
  const permissions = personnelPermissions(state, userId, config.organizationId)
  const viewer = viewerAccess(state, userId, config.organizationId, permissions.structure)
  const projected = projectConfig(state, config, viewer)
  return {
    initialized: true,
    canInitialize: false,
    config: projected,
    options: optionsFor(state, userId, projected),
    permissions,
    accessRoles: permissions.structure ? accessRoles(state, config.organizationId) : [],
    occupiedFieldIds: permissions.structure
      ? config.fields.filter((field) => fieldHasData(state, config.organizationId, field.id)).map((field) => field.id)
      : [],
    viewer: { roleIds: viewer.roleIds, superadmin: viewer.superadmin },
  }
}

function accessRoles(state: MockState, organizationId: number) {
  const organization = state.organizations.find((item) => item.id === organizationId)
  if (!organization) return []
  return state.roles.flatMap((role) => {
    const scope = role.ownerScope
    const inOrganization = !scope
      || (scope.type === 'corporation' && scope.corporationId === organization.corporationId)
      || (scope.type === 'organization' && scope.organizationId === organizationId)
      || (role.organizationIds?.includes(organizationId) ?? false)
    return inOrganization ? [{
      id: role.id,
      displayName: role.displayName,
      personnel: {
        read: role.grantIds.includes('g-personnel-read'),
        create: role.grantIds.includes('g-personnel-create'),
        update: role.grantIds.includes('g-personnel-update'),
        archive: role.grantIds.includes('g-personnel-archive'),
      },
    }] : []
  })
}

export function readPersonnelConfig(state: MockState, token: string | null, organizationId: number): FlowResult {
  const who = enter(state, token, organizationId, 'personnel', 'read')
  if (!who.ok) return who.result
  const config = configOf(state, organizationId)
  if (!workspaceReady(state, organizationId) || !config) {
    return done(state, 200, {
      initialized: false,
      canInitialize: allows(state, who.user.id, organizationId, 'personnel.structure', 'update'),
      permissions: personnelPermissions(state, who.user.id, organizationId),
    })
  }
  return done(state, 200, configBody(state, who.user.id, config))
}

export function updatePersonnelConfig(
  state: MockState,
  token: string | null,
  body: Record<string, unknown>,
): FlowResult {
  const organizationId = typeof body.organizationId === 'number' ? body.organizationId : 0
  const who = enter(state, token, organizationId, 'personnel.structure', 'update')
  if (!who.ok) return who.result
  const current = configOf(state, organizationId)
  if (!current) return problem(state, 404, 'workspace_missing')
  const expected = revisionOf(body.expectedRevision)
  if (expected == null) return problem(state, 400, 'invalid_version')
  if (current.revision !== expected) return problem(state, 409, 'stale_write')
  if (Array.isArray(body.fields) && body.fields.some((item: { id?: unknown; origin?: { type?: unknown; attributeId?: unknown } }) => typeof item?.id === 'string' && item.id.startsWith('new:') && item.origin?.type === 'attribute' && typeof item.origin.attributeId === 'string' && item.origin.attributeId.startsWith('sample-attribute:')) && !allows(state, who.user.id, organizationId, 'samples', 'read')) return problem(state, 403, 'forbidden')
  const parsed = parsePersonnelConfigWrite(state, current, body)
  if ('error' in parsed) return problem(state, 400, parsed.error, parsed.fieldId ? { fieldId: parsed.fieldId } : undefined)
  const next = parsed.config
  const saved = {
    ...state,
    personnelConfigs: configs(state).map((item) => item.organizationId === organizationId ? next : item),
  }
  const previous = new Map((state.personnelConfigs ?? []).find((item) => item.organizationId === organizationId)?.fields.map((field) => [field.id, field]) ?? [])
  const removedDirectoryKeys = new Set<string>()
  for (const field of previous.values()) {
    if (next.fields.some((item) => item.id === field.id)) continue
    if (field.type === 'directory' && field.directoryKey) removedDirectoryKeys.add(field.directoryKey)
  }
  const removable = new Set<string>()
  const detachedSections = new Map<string, NonNullable<DirectoryDefinition['sections']>>()
  for (const key of removedDirectoryKeys) {
    const definition = (saved.directoryDefinitions ?? []).find((item) => item.organizationId === organizationId && item.key === key)
    if (!definition || definition.source.type === 'registry' || sourceHasKnownReferences(saved, definition) || directoryHasRecords(saved, definition.id)) continue
    if (definition.sections?.includes('personnel') && definition.sections.length > 1) {
      detachedSections.set(definition.id, definition.sections.filter((section) => section !== 'personnel'))
    } else if (!definition.sections || definition.sections.length <= 1) removable.add(definition.id)
  }
  const cleaned = removable.size || detachedSections.size ? {
    ...saved,
    directoryDefinitions: (saved.directoryDefinitions ?? []).filter((item) => !removable.has(item.id)).map((item) => detachedSections.has(item.id) ? { ...item, sections: detachedSections.get(item.id), revision: item.revision + 1 } : item),
    directoryEntries: (saved.directoryEntries ?? []).filter((item) => !removable.has(item.directoryId)),
  } : saved
  return done(cleaned, 200, configBody(cleaned, who.user.id, next))
}

function accountOf(state: MockState, userId: number | null) {
  if (userId == null) return null
  const user = state.users.find((item) => item.id === userId)
  if (!user) return null
  const name = [user.surname, user.name, user.patronymic].filter((part) => part.trim()).join(' ')
  return { id: user.id, email: user.email, name }
}

export function assignedRoles(state: MockState, userId: number | null, organizationId: number) {
  return rolesOf(state, userId, organizationId)
}

function rolesOf(state: MockState, userId: number | null, organizationId: number) {
  if (userId == null) return []
  const organization = state.organizations.find((item) => item.id === organizationId)
  if (!organization) return []
  const assigned = state.assignments.filter((item) => {
    if (item.userId !== userId) return false
    if (item.scope.type === 'organization') return item.scope.organizationId === organizationId
    if (item.scope.type === 'project') return item.scope.organizationId === organizationId
    return item.scope.type === 'corporation' && item.scope.corporationId === organization.corporationId
  })
  return assigned.flatMap((item) => {
    const role = state.roles.find((entry) => entry.id === item.roleId)
    return role ? [{ id: role.id, displayName: role.displayName, assignmentId: item.id }] : []
  })
}

function referencesOf(state: MockState, config: PersonnelConfig, employee: Employee) {
  const references: Record<string, { id: string; label: string; archived: boolean; missing: boolean }> = {}
  for (const field of config.fields) {
    if (field.type !== 'directory') continue
    const value = employee.values[field.id]
    if (typeof value !== 'string' || !value) continue
    const found = findReference(state, employee.organizationId, field.directoryKey, value)
    references[field.id] = found
      ? { id: found.id, label: found.label, archived: found.archived, missing: false }
      : { id: value, label: '', archived: false, missing: true }
  }
  return references
}

function presentEmployee(state: MockState, viewerId: number, config: PersonnelConfig, employee: Employee) {
  const permissions = personnelPermissions(state, viewerId, employee.organizationId)
  const viewer = viewerAccess(state, viewerId, employee.organizationId, permissions.structure)
  const projected = projectConfig(state, config, { ...viewer, structure: false })
  const values = projectValues(projected, employee.values)
  const rows = projectRows(projected, employee.rows)
  return {
    id: employee.id,
    organizationId: employee.organizationId,
    revision: employee.revision,
    archived: employee.archived,
    source: employee.source,
    sourceId: employee.sourceId,
    externalId: employee.externalId,
    accountVisible: permissions.users,
    account: permissions.users ? accountOf(state, employee.accountId) : null,
    roles: permissions.roles ? rolesOf(state, employee.accountId, employee.organizationId) : null,
    values,
    rows,
    references: referencesOf(state, projected, { ...employee, values }),
    permissions,
    editableFieldIds: permissions.update || permissions.create
      ? editableFieldIds(projected, viewer)
      : [],
  }
}

function fio(config: PersonnelConfig, employee: Employee): string {
  const parts = ['last-name', 'first-name', 'patronymic'].map((key) => textFieldValue(config, employee, key)).filter(Boolean)
  return parts.join(' ')
}

function textFieldValue(config: PersonnelConfig, employee: Employee, key: string): string {
  const field = config.fields.find((item) => item.key === key)
  const value = field ? employee.values[field.id] : null
  return typeof value === 'string' ? value.trim() : ''
}

function directoryFact(
  state: MockState,
  config: PersonnelConfig,
  employee: Employee,
  key: string,
): { id: string; label: string } {
  const field = config.fields.find((item) => item.key === key)
  const id = textFieldValue(config, employee, key)
  if (!field || !id) return { id: '', label: '' }
  const found = findReference(state, employee.organizationId, field.directoryKey, id)
  return { id, label: found?.label ?? '' }
}

function employeeSummary(state: MockState, config: PersonnelConfig, employee: Employee) {
  const position = directoryFact(state, config, employee, 'position')
  const department = directoryFact(state, config, employee, 'department')
  const qualification = directoryFact(state, config, employee, 'qualification-status')
  return {
    name: fio(config, employee),
    email: textFieldValue(config, employee, 'email'),
    personnelNumber: textFieldValue(config, employee, 'personnel-number'),
    position: position.label,
    positionId: position.id,
    department: department.label,
    departmentId: department.id,
    qualification: qualification.label,
    qualificationId: qualification.id,
    certificationUntil: textFieldValue(config, employee, 'certification-until'),
  }
}

function listItem(state: MockState, config: PersonnelConfig, employee: Employee, viewerId: number) {
  const viewer = viewerAccess(state, viewerId, employee.organizationId, false)
  const projected = projectConfig(state, config, viewer)
  const cells: Record<string, string> = {}
  const marks: Record<string, 'archived' | 'missing' | null> = {}
  for (const columnId of projected.columns) {
    if (columnId === COLUMN_FIO) {
      cells[columnId] = fio(config, employee)
      marks[columnId] = null
      continue
    }
    if (columnId === COLUMN_STATE) {
      cells[columnId] = employee.archived ? 'archived' : 'active'
      marks[columnId] = null
      continue
    }
    const field = config.fields.find((item) => item.id === columnId)
    const value = field ? employee.values[field.id] : null
    if (field?.type === 'directory' && typeof value === 'string' && value) {
      const found = findReference(state, employee.organizationId, field.directoryKey, value)
      cells[columnId] = found?.label ?? ''
      marks[columnId] = found ? (found.archived ? 'archived' : null) : 'missing'
      continue
    }
    if (typeof value === 'boolean') cells[columnId] = value ? 'true' : 'false'
    else cells[columnId] = value == null ? '' : String(value)
    marks[columnId] = null
  }
  return {
    id: employee.id,
    revision: employee.revision,
    archived: employee.archived,
    cells,
    marks,
    summary: employeeSummary(state, projected, { ...employee, values: projectValues(projected, employee.values) }),
  }
}

export function listEmployees(
  state: MockState,
  token: string | null,
  organizationId: number,
  archived: boolean,
  query: string,
): FlowResult {
  const who = enter(state, token, organizationId, 'personnel', 'read')
  if (!who.ok) return who.result
  const config = configOf(state, organizationId)
  if (!config) {
    return done(state, 200, {
      initialized: false,
      employees: [],
      columns: [],
      permissions: personnelPermissions(state, who.user.id, organizationId),
    })
  }
  const needle = query.trim().toLowerCase()
  const viewer = viewerAccess(state, who.user.id, organizationId, false)
  const projected = projectConfig(state, config, viewer)
  const rows = employees(state).filter((employee) => {
    if (employee.organizationId !== organizationId || employee.archived !== archived) return false
    if (!needle) return true
    const visible = projectValues(projected, employee.values)
    const haystack = ['last-name', 'first-name', 'patronymic', 'email', 'personnel-number'].map((key) => {
      const field = projected.fields.find((item) => item.key === key)
      const value = field ? visible[field.id] : ''
      return typeof value === 'string' ? value : ''
    }).join(' ').toLowerCase()
    return haystack.includes(needle)
  })
  return done(state, 200, {
    initialized: true,
    columns: projected.columns,
    fields: projected.fields,
    employees: rows.map((employee) => listItem(state, config, employee, who.user.id)),
    permissions: personnelPermissions(state, who.user.id, organizationId),
  })
}

export function readEmployee(state: MockState, token: string | null, organizationId: number, employeeId: string): FlowResult {
  const who = enter(state, token, organizationId, 'personnel', 'read')
  if (!who.ok) return who.result
  const config = configOf(state, organizationId)
  const employee = employees(state).find((item) => item.id === employeeId && item.organizationId === organizationId)
  if (!config || !employee) return problem(state, 404, 'not_found')
  const viewer = viewerAccess(state, who.user.id, organizationId, false)
  const projected = projectConfig(state, config, viewer)
  return done(state, 200, {
    employee: presentEmployee(state, who.user.id, config, employee),
    config: projected,
    options: optionsFor(state, who.user.id, projected),
  })
}

function sameValue(left: PersonnelValue | undefined, right: PersonnelValue): boolean {
  return (left ?? null) === right
}

function applyValues(
  state: MockState,
  config: PersonnelConfig,
  employee: Pick<Employee, 'organizationId' | 'source' | 'values'> & { id?: string },
  raw: unknown,
  viewer: { roleIds: string[]; superadmin: boolean },
): { values: Record<string, PersonnelValue> } | { error: string; fieldId?: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { error: 'invalid_value' }
  const input = raw as Record<string, unknown>
  const known = new Map(config.fields.map((field) => [field.id, field]))
  for (const key of Object.keys(input)) {
    if (!known.has(key)) return { error: 'unknown_field', fieldId: key }
  }
  const values: Record<string, PersonnelValue> = { ...employee.values }
  for (const [id, field] of known) {
    if (fieldOnRepeatingBlock(field, config.blocks ?? [])) {
      if (id in input) return { error: 'invalid_value', fieldId: id }
      continue
    }
    if (!(id in input)) continue
    const peers = { ...values }
    const parsed = parseFieldValue(field, input[id], employee.values[id], peers)
    if ('error' in parsed) return { error: parsed.error, fieldId: id }
    const changed = !sameValue(employee.values[id], parsed.value)
    if ((field.archived || !field.visible) && changed) return { error: 'invalid_value', fieldId: id }
    if (changed && !canEditField(config, field, { roleIds: viewer.roleIds, superadmin: viewer.superadmin })) return { error: 'field_forbidden', fieldId: id }
    if (employee.source === 'integration' && field.sourceOwned && changed) return { error: 'source_owned', fieldId: id }
    if (field.type === 'directory' && typeof parsed.value === 'string' && parsed.value && employee.values[id] !== parsed.value) {
      const found = findReference(state, employee.organizationId, field.directoryKey, parsed.value)
      if (!found) return { error: 'not_found', fieldId: id }
      const definition = (state.directoryDefinitions ?? []).find((item) => item.organizationId === employee.organizationId && item.key === field.directoryKey)
      if (found.archived || definition?.archived) return { error: 'archived_value', fieldId: id }
    }
    values[id] = parsed.value
  }
  for (const field of config.fields) {
    if (field.type !== 'date' || !field.constraints?.compareDateFieldId) continue
    const current = values[field.id]
    if (typeof current !== 'string') continue
    const otherId = field.constraints.compareDateFieldId
    const same = sameValue(employee.values[field.id], current) && sameValue(employee.values[otherId], values[otherId])
    if (same) continue
    const checked = parseFieldValue(field, current, undefined, values)
    if ('error' in checked) return { error: checked.error, fieldId: field.id }
  }
  for (const field of config.fields) {
    if (!field.required || !field.visible || field.archived || fieldOnRepeatingBlock(field, config.blocks ?? [])) continue
    if (!canEditField(config, field, viewer)) continue
    const value = values[field.id] ?? null
    if (field.type === 'checkbox') {
      if (value !== true) return { error: 'required', fieldId: field.id }
      continue
    }
    if (!valueOccupied(value)) return { error: 'required', fieldId: field.id }
  }
  const duplicate = duplicatePersonnelNumber(state, config, employee, values)
  if (duplicate) return duplicate
  const workplace = workplaceDepartment(state, config, employee.organizationId, values)
  if (workplace) return workplace
  return { values }
}

function duplicatePersonnelNumber(
  state: MockState,
  config: PersonnelConfig,
  employee: { id?: string; organizationId: number },
  values: Record<string, PersonnelValue>,
): { error: string; fieldId: string } | null {
  const field = config.fields.find((item) => item.key === 'personnel-number' && item.visible && !item.archived)
  if (!field) return null
  const value = values[field.id]
  if (typeof value !== 'string') return null
  const needle = value.trim().toLowerCase()
  if (!needle) return null
  const taken = employees(state).some((item) => {
    if (item.organizationId !== employee.organizationId || item.archived) return false
    if (employee.id && item.id === employee.id) return false
    const current = item.values[field.id]
    return typeof current === 'string' && current.trim().toLowerCase() === needle
  })
  return taken ? { error: 'duplicate_value', fieldId: field.id } : null
}

function workplaceDepartment(
  state: MockState,
  config: PersonnelConfig,
  organizationId: number,
  values: Record<string, PersonnelValue>,
): { error: string; fieldId: string } | null {
  const field = config.fields.find((item) => item.key === 'workplace' && item.visible && !item.archived)
  if (!field) return null
  const workplaceId = values[field.id]
  if (typeof workplaceId !== 'string' || !workplaceId) return null
  const workplace = (state.workplaces ?? []).find((item) => item.id === workplaceId && item.organizationId === organizationId)
  if (!workplace) return { error: 'not_found', fieldId: field.id }
  if (!workplace.departmentId) return null
  const departmentField = config.fields.find((item) => item.key === 'department')
  const departmentId = departmentField && typeof values[departmentField.id] === 'string' ? values[departmentField.id] : ''
  if (!departmentId || workplace.departmentId === departmentId) return null
  return { error: 'workplace_department', fieldId: field.id }
}

function applyRows(
  config: PersonnelConfig,
  employee: Employee,
  raw: unknown,
  viewer: { roleIds: string[]; superadmin: boolean },
): { rows: PersonnelRepeatRow[] } | { error: string; fieldId?: string } {
  if (raw == null) return { rows: employee.rows ?? [] }
  if (!Array.isArray(raw)) return { error: 'invalid_value' }
  const blocks = new Map((config.blocks ?? []).filter((block) => block.kind === 'repeating').map((block) => [block.id, block]))
  const rows: PersonnelRepeatRow[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return { error: 'invalid_value' }
    const body = item as Record<string, unknown>
    if (!allowedKeys(body, ['id', 'blockId', 'values'])) return { error: 'unknown_key' }
    if (typeof body.blockId !== 'string' || !blocks.has(body.blockId)) return { error: 'invalid_value' }
    if (!body.values || typeof body.values !== 'object' || Array.isArray(body.values)) return { error: 'invalid_value' }
    const input = body.values as Record<string, unknown>
    const fields = config.fields.filter((field) => field.blockId === body.blockId)
    const known = new Set(fields.map((field) => field.id))
    for (const key of Object.keys(input)) {
      if (!known.has(key)) return { error: 'unknown_field', fieldId: key }
    }
    const clientId = typeof body.id === 'string' ? body.id : ''
    const previous = (employee.rows ?? []).find((row) => row.id === clientId && row.blockId === body.blockId)
    if (clientId && !clientId.startsWith('new:') && !previous) return { error: 'not_found' }
    const id = previous ? previous.id : `row-${crypto.randomUUID()}`
    if (seen.has(id)) return { error: 'invalid_value' }
    seen.add(id)
    const values: Record<string, PersonnelValue> = { ...(previous?.values ?? {}) }
    for (const field of fields) {
      if (!(field.id in input)) continue
      const peers = { ...employee.values, ...values }
      const parsed = parseFieldValue(field, input[field.id], previous?.values[field.id], peers)
      if ('error' in parsed) return { error: parsed.error, fieldId: field.id }
      const changed = !sameValue(previous?.values[field.id], parsed.value)
      if (changed && !canEditField(config, field, { roleIds: viewer.roleIds, superadmin: viewer.superadmin })) {
        return { error: 'field_forbidden', fieldId: field.id }
      }
      values[field.id] = parsed.value
    }
    for (const field of fields) {
      if (field.type !== 'date' || !field.constraints?.compareDateFieldId) continue
      const current = values[field.id]
      if (typeof current !== 'string') continue
      const otherId = field.constraints.compareDateFieldId
      const same = sameValue(previous?.values[field.id], current) && sameValue(previous?.values[otherId], values[otherId])
      if (same) continue
      const checked = parseFieldValue(field, current, undefined, { ...employee.values, ...values })
      if ('error' in checked) return { error: checked.error, fieldId: field.id }
    }
    for (const field of fields) {
      if (!field.required || !field.visible || field.archived) continue
      if (!canEditField(config, field, viewer)) continue
      const value = values[field.id] ?? null
      if (field.type === 'checkbox') {
        if (value !== true) return { error: 'required', fieldId: field.id }
        continue
      }
      if (!valueOccupied(value)) return { error: 'required', fieldId: field.id }
    }
    rows.push({ id, blockId: body.blockId, values })
  }
  for (const [blockId, block] of blocks) {
    const fields = config.fields.filter((field) => field.blockId === block.id && field.visible && !field.archived)
    const editable = fields.every((field) => canEditField(config, field, { roleIds: viewer.roleIds, superadmin: viewer.superadmin }))
    if (editable) continue
    const before = (employee.rows ?? []).filter((row) => row.blockId === blockId)
    const after = rows.filter((row) => row.blockId === blockId)
    if (JSON.stringify(before) !== JSON.stringify(after)) return { error: 'field_forbidden', fieldId: fields[0]?.id }
  }
  return { rows }
}

/** Inserts a card. Manual HTTP creation always uses source manual and an empty external id. */
export function insertEmployee(state: MockState, employee: Employee): { state: MockState } | { error: 'external_id_taken' } {
  if (externalIdentityClash(employees(state), employee)) return { error: 'external_id_taken' }
  return { state: { ...state, employees: [...employees(state), employee] } }
}

export function createEmployee(state: MockState, token: string | null, body: Record<string, unknown>): FlowResult {
  const organizationId = typeof body.organizationId === 'number' ? body.organizationId : 0
  const who = enter(state, token, organizationId, 'personnel', 'create')
  if (!who.ok) return who.result
  if (!allowedKeys(body, ['organizationId', 'values', 'rows'])) return problem(state, 400, 'unknown_key')
  const config = configOf(state, organizationId)
  if (!config) return problem(state, 404, 'workspace_missing')
  const viewer = { roleIds: viewerRoleIds(state, who.user.id, organizationId), superadmin: viewerIsSuperadmin(state, who.user.id) }
  const draft: Employee = {
    id: `emp-${crypto.randomUUID()}`,
    organizationId,
    accountId: null,
    revision: 1,
    archived: false,
    source: 'manual',
    sourceId: null,
    externalId: null,
    values: {},
    rows: [],
  }
  const applied = applyValues(state, config, draft, body.values, viewer)
  if ('error' in applied) return problem(state, 400, applied.error, applied.fieldId ? { fieldId: applied.fieldId } : undefined)
  const rows = applyRows(config, draft, body.rows, viewer)
  if ('error' in rows) return problem(state, 400, rows.error, rows.fieldId ? { fieldId: rows.fieldId } : undefined)
  draft.values = applied.values
  draft.rows = rows.rows
  const linked = assertTrainingCourses(state, config, draft.rows)
  if (linked) return problem(state, 400, linked.error, { fieldId: linked.fieldId })
  const saved = insertEmployee(state, draft)
  if ('error' in saved) return problem(state, 409, saved.error)
  return done(saved.state, 201, { employee: presentEmployee(saved.state, who.user.id, config, draft) })
}

export function updateEmployee(
  state: MockState,
  token: string | null,
  employeeId: string,
  body: Record<string, unknown>,
): FlowResult {
  const organizationId = typeof body.organizationId === 'number' ? body.organizationId : 0
  const who = enter(state, token, organizationId, 'personnel', 'update')
  if (!who.ok) return who.result
  if (!allowedKeys(body, ['organizationId', 'expectedRevision', 'values', 'rows'])) return problem(state, 400, 'unknown_key')
  const config = configOf(state, organizationId)
  const current = employees(state).find((item) => item.id === employeeId && item.organizationId === organizationId)
  if (!config || !current) return problem(state, 404, 'not_found')
  const expected = revisionOf(body.expectedRevision)
  if (expected == null) return problem(state, 400, 'invalid_version')
  if (current.revision !== expected) return problem(state, 409, 'stale_write')
  const viewer = { roleIds: viewerRoleIds(state, who.user.id, organizationId), superadmin: viewerIsSuperadmin(state, who.user.id) }
  const applied = applyValues(state, config, current, body.values, viewer)
  if ('error' in applied) return problem(state, 400, applied.error, applied.fieldId ? { fieldId: applied.fieldId } : undefined)
  const rows = applyRows(config, current, body.rows, viewer)
  if ('error' in rows) return problem(state, 400, rows.error, rows.fieldId ? { fieldId: rows.fieldId } : undefined)
  const linked = assertTrainingCourses(state, config, rows.rows)
  if (linked) return problem(state, 400, linked.error, { fieldId: linked.fieldId })
  const next: Employee = { ...current, values: applied.values, rows: rows.rows, revision: current.revision + 1 }
  const saved = { ...state, employees: employees(state).map((item) => item.id === current.id ? next : item) }
  return done(saved, 200, { employee: presentEmployee(saved, who.user.id, config, next) })
}

function activeAccountTaken(state: MockState, organizationId: number, accountId: number, exceptEmployeeId: string): boolean {
  return employees(state).some((item) =>
    item.id !== exceptEmployeeId
    && item.organizationId === organizationId
    && !item.archived
    && item.accountId === accountId,
  )
}

export function archiveEmployee(
  state: MockState,
  token: string | null,
  employeeId: string,
  body: Record<string, unknown>,
): FlowResult {
  const organizationId = typeof body.organizationId === 'number' ? body.organizationId : 0
  const who = enter(state, token, organizationId, 'personnel', 'archive')
  if (!who.ok) return who.result
  if (!allowedKeys(body, ['organizationId', 'expectedRevision', 'archived'])) return problem(state, 400, 'unknown_key')
  if (typeof body.archived !== 'boolean') return problem(state, 400, 'invalid_value')
  const config = configOf(state, organizationId)
  const current = employees(state).find((item) => item.id === employeeId && item.organizationId === organizationId)
  if (!config || !current) return problem(state, 404, 'not_found')
  const expected = revisionOf(body.expectedRevision)
  if (expected == null) return problem(state, 400, 'invalid_version')
  if (current.revision !== expected) return problem(state, 409, 'stale_write')
  if (!body.archived && current.accountId != null && activeAccountTaken(state, organizationId, current.accountId, current.id)) {
    return problem(state, 409, 'account_taken')
  }
  const next: Employee = { ...current, archived: body.archived, revision: current.revision + 1 }
  const saved = { ...state, employees: employees(state).map((item) => item.id === current.id ? next : item) }
  return done(saved, 200, { employee: presentEmployee(saved, who.user.id, config, next) })
}

export function linkEmployeeAccount(
  state: MockState,
  token: string | null,
  employeeId: string,
  body: Record<string, unknown>,
): FlowResult {
  const organizationId = typeof body.organizationId === 'number' ? body.organizationId : 0
  const who = enter(state, token, organizationId, 'personnel.account', 'update')
  if (!who.ok) return who.result
  if (!allowedKeys(body, ['organizationId', 'expectedRevision', 'accountId'])) return problem(state, 400, 'unknown_key')
  const config = configOf(state, organizationId)
  const current = employees(state).find((item) => item.id === employeeId && item.organizationId === organizationId)
  if (!config || !current) return problem(state, 404, 'not_found')
  const expected = revisionOf(body.expectedRevision)
  if (expected == null) return problem(state, 400, 'invalid_version')
  if (current.revision !== expected) return problem(state, 409, 'stale_write')
  const accountId = body.accountId == null ? null : body.accountId
  if (accountId != null && (typeof accountId !== 'number' || !Number.isInteger(accountId))) return problem(state, 400, 'invalid_value')
  if (accountId != null) {
    const user = state.users.find((item) => item.id === accountId)
    const member = state.memberships.some((item) => item.userId === accountId && item.organizationId === organizationId)
    if (!user || user.status !== 'active' || !member) return problem(state, 400, 'account_unavailable')
    if (!current.archived && activeAccountTaken(state, organizationId, accountId, current.id)) return problem(state, 409, 'account_taken')
  }
  const next: Employee = { ...current, accountId, revision: current.revision + 1 }
  const saved = { ...state, employees: employees(state).map((item) => item.id === current.id ? next : item) }
  if (saved.memberships !== state.memberships || saved.assignments !== state.assignments || saved.users !== state.users) {
    return problem(state, 500, 'empty')
  }
  return done(saved, 200, { employee: presentEmployee(saved, who.user.id, config, next) })
}

export function listLinkableAccounts(state: MockState, token: string | null, organizationId: number): FlowResult {
  const who = enter(state, token, organizationId, 'access-users', 'read')
  if (!who.ok) return who.result
  if (!allows(state, who.user.id, organizationId, 'personnel.account', 'update') && !allows(state, who.user.id, organizationId, 'personnel', 'read')) {
    return problem(state, 403, 'forbidden')
  }
  const accounts = state.memberships
    .filter((item) => item.organizationId === organizationId)
    .flatMap((item) => {
      const user = state.users.find((entry) => entry.id === item.userId && entry.status === 'active')
      if (!user) return []
      const name = [user.surname, user.name, user.patronymic].filter((part) => part.trim()).join(' ')
      return [{ id: user.id, email: user.email, name }]
    })
  return done(state, 200, { accounts })
}

export function memberUser(state: MockState, organizationId: number, userId: number): MockUser | null {
  const user = state.users.find((item) => item.id === userId && item.status === 'active')
  if (!user) return null
  return state.memberships.some((item) => item.userId === userId && item.organizationId === organizationId) ? user : null
}
