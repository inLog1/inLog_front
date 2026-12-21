import { emptySchemeLayout, type OrgSchemeLayout, type OrgSchemePosition } from '../../../entities/personnel/model/org-scheme'
import { directoryId, personnelFieldId } from '../../../entities/personnel/model/template'
import { prepareOrgImport } from '../../../entities/personnel/model/org-import'
import {
  configConflicts,
  defaultOrgConfig,
  departmentArchiveBlock,
  departmentPlacement,
  headcountFor,
  kindChangeIssue,
  parseOrgConfig,
  resolveOrgConfig,
  workplaceArchiveBlock,
  workplaceMoveConflicts,
  workplacePlacement,
  type OrgStructureConfig,
} from '../../../entities/personnel/model/org-structure'
import type { Department, Employee, PersonnelConfig, Workplace } from '../../../entities/personnel/model/types'
import type { FlowResult } from '../auth/flow'
import type { MockState } from '../db/types'
import { findReference, referenceOptions } from './directories'
import { allowedKeys, allows, authenticate, done, problem, requiredText } from './gate'

function configs(state: MockState): OrgStructureConfig[] {
  return state.orgStructureConfigs ?? []
}

function departments(state: MockState): Department[] {
  return state.departments ?? []
}

function workplaces(state: MockState): Workplace[] {
  return state.workplaces ?? []
}

function employees(state: MockState): Employee[] {
  return state.employees ?? []
}

function layouts(state: MockState): OrgSchemeLayout[] {
  return state.orgSchemeLayouts ?? []
}

function can(state: MockState, userId: number, organizationId: number, resource: string, action: string): boolean {
  return allows(state, userId, organizationId, resource, action)
}

export function orgPermissions(state: MockState, userId: number, organizationId: number) {
  const structure = can(state, userId, organizationId, 'org-structure', 'update')
  const registry = (action: string) => can(state, userId, organizationId, 'registry.departments.records', action)
  const seats = (action: string) => can(state, userId, organizationId, 'registry.workplaces.records', action)
  return {
    read: can(state, userId, organizationId, 'org-structure', 'read') || registry('read'),
    create: structure || registry('create'),
    update: structure || registry('update'),
    archive: can(state, userId, organizationId, 'org-structure', 'archive') || registry('archive'),
    configure: can(state, userId, organizationId, 'org-structure.configure', 'update'),
    delete: registry('delete'),
    personnel: can(state, userId, organizationId, 'personnel', 'read'),
    workplaces: structure || seats('create'),
  }
}

function storedConfig(state: MockState, organizationId: number): OrgStructureConfig | null {
  return configs(state).find((item) => item.organizationId === organizationId) ?? null
}

function linkedIds(employee: Employee, fieldId: string): string[] {
  const found: string[] = []
  const value = employee.values[fieldId]
  if (typeof value === 'string' && value) found.push(value)
  for (const row of employee.rows ?? []) {
    const cell = row.values[fieldId]
    if (typeof cell === 'string' && cell) found.push(cell)
  }
  return found
}

function personName(employee: Employee, organizationId: number): string {
  const last = employee.values[personnelFieldId(organizationId, 'last-name')]
  const first = employee.values[personnelFieldId(organizationId, 'first-name')]
  const name = [last, first].filter((part) => typeof part === 'string' && part.trim()).join(' ')
  return name || employee.id
}

function personDetails(state: MockState, employee: Employee): { lastName: string; firstName: string; position: string; photo: string | null } {
  const config = (state.personnelConfigs ?? []).find((item) => item.organizationId === employee.organizationId)
  const lastName = textValue(employee, 'last-name', config)
  const firstName = textValue(employee, 'first-name', config)
  const positionField = config?.fields.find((item) => item.key === 'position' && !item.archived)
  const positionId = textValue(employee, 'position', config)
  const position = positionId && positionField?.directoryKey
    ? findReference(state, employee.organizationId, positionField.directoryKey, positionId)?.label ?? ''
    : ''
  return { lastName, firstName, position, photo: photoOf(employee, config) }
}

function textValue(employee: Employee, key: string, config: PersonnelConfig | undefined): string {
  const field = config?.fields.find((item) => item.key === key && !item.archived)
  const raw = employee.values[field?.id ?? personnelFieldId(employee.organizationId, key)]
  return typeof raw === 'string' ? raw.trim() : ''
}

function photoOf(employee: Employee, config: PersonnelConfig | undefined): string | null {
  const field = config?.fields.find((item) => item.type === 'photo' && item.visible && !item.archived)
  const raw = field ? employee.values[field.id] : null
  if (typeof raw !== 'string' || raw.length > 2_000_000) return null
  if (raw.startsWith('data:image/') || raw.startsWith('https://') || raw.startsWith('http://')) return raw
  return null
}

function snapshot(state: MockState, userId: number, organizationId: number): Record<string, unknown> {
  const permissions = orgPermissions(state, userId, organizationId)
  const config = resolveOrgConfig(configs(state), organizationId)
  const stored = storedConfig(state, organizationId)
  const visibleEmployees = permissions.personnel
    ? employees(state).filter((item) => item.organizationId === organizationId && !item.archived)
    : []
  const departmentField = personnelFieldId(organizationId, 'department')
  const workplaceField = personnelFieldId(organizationId, 'workplace')
  const assignments = visibleEmployees.map((employee) => ({
    employeeId: employee.id,
    departmentIds: linkedIds(employee, departmentField),
    workplaceIds: linkedIds(employee, workplaceField),
  }))
  const counts = headcountFor(departments(state), workplaces(state), assignments, organizationId)
  const nodes = departments(state)
    .filter((item) => item.organizationId === organizationId)
    .map((item) => {
      const head = counts.byId.get(item.id)
      return {
        id: item.id,
        name: item.name,
        code: item.code,
        kindId: item.kindId ?? null,
        parentId: item.parentId,
        revision: item.revision,
        archived: item.archived,
        staffCount: item.staffCount ?? null,
        attributes: item.attributes ?? {},
        directActual: permissions.personnel ? head?.directActual ?? 0 : 0,
        aggregatedActual: permissions.personnel ? head?.aggregatedActual ?? 0 : 0,
        aggregatedStaff: head?.aggregatedStaff ?? null,
        occupancy: permissions.personnel ? head?.occupancy ?? null : null,
        childDepartments: departments(state).filter((child) => child.organizationId === organizationId && child.parentId === item.id && !child.archived).length,
        workplaceCount: workplaces(state).filter((seat) => seat.organizationId === organizationId && seat.departmentId === item.id && !seat.archived).length,
        employeeCount: permissions.personnel ? head?.directActual ?? 0 : 0,
      }
    })
  return {
    organizationId,
    persisted: stored != null,
    headcountVisible: permissions.personnel,
    config,
    permissions,
    nodes,
    workplaces: workplaces(state)
      .filter((item) => item.organizationId === organizationId)
      .map((item) => ({
        id: item.id,
        name: item.name,
        departmentId: item.departmentId,
        revision: item.revision,
        archived: item.archived,
      })),
    employees: visibleEmployees.map((employee) => {
      const details = personDetails(state, employee)
      const departmentIds = linkedIds(employee, departmentField)
      const workplaceIds = linkedIds(employee, workplaceField)
      return {
        id: employee.id,
        name: [details.lastName, details.firstName].filter(Boolean).join(' ') || employee.id,
        lastName: details.lastName,
        firstName: details.firstName,
        position: details.position,
        photo: details.photo,
        departmentId: departmentIds[0] ?? null,
        workplaceId: workplaceIds[0] ?? null,
        departmentIds,
        workplaceIds,
      }
    }),
    schemeLayout: layouts(state).find((item) => item.organizationId === organizationId) ?? emptySchemeLayout(organizationId),
    directories: (state.directoryDefinitions ?? [])
      .filter((item) => item.organizationId === organizationId && !item.archived)
      .map((item) => ({
        key: item.key,
        title: item.title,
        records: referenceOptions(state, organizationId, item.key).map((record) => ({
          id: record.id,
          label: record.label,
          archived: record.archived,
        })),
      })),
    totals: permissions.personnel
      ? counts.totals
      : { staff: counts.totals.staff, actual: 0, occupancy: null },
    departmentDirectoryId: directoryId(organizationId, 'departments'),
    workplaceDirectoryId: directoryId(organizationId, 'workplaces'),
  }
}

export function readOrgStructure(state: MockState, token: string | null, organizationId: number): FlowResult {
  const who = authenticate(state, token, organizationId)
  if (!who.ok) return who.result
  const permissions = orgPermissions(state, who.user.id, organizationId)
  if (!permissions.read) return problem(state, 403, 'forbidden')
  return done(state, 200, snapshot(state, who.user.id, organizationId))
}

function nonNegative(value: unknown): number | null | undefined {
  if (value == null || value === '') return null
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 100000) return undefined
  return value
}

function attributesOf(
  config: OrgStructureConfig,
  kindId: string | null,
  raw: unknown,
): { attributes: Record<string, string> } | { error: string } {
  if (raw == null) raw = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { error: 'invalid_value' }
  const input = raw as Record<string, unknown>
  const fields = config.fields.filter((field) => field.typeId === kindId)
  const known = new Set(fields.map((field) => field.id))
  if (Object.keys(input).some((key) => !known.has(key))) return { error: 'invalid_value' }
  const attributes: Record<string, string> = {}
  for (const field of fields) {
    if (!(field.id in input)) {
      attributes[field.id] = ''
      continue
    }
    const value = input[field.id]
    if (typeof value !== 'string' || value.trim().length > 300) return { error: 'invalid_value' }
    attributes[field.id] = value.trim()
  }
  for (const field of fields) {
    if (field.archived || !field.required || !field.visible) continue
    if (!attributes[field.id]) return { error: 'required' }
  }
  return { attributes }
}

export function saveOrgConfig(state: MockState, token: string | null, body: Record<string, unknown>): FlowResult {
  const organizationId = typeof body.organizationId === 'number' ? body.organizationId : 0
  const who = authenticate(state, token, organizationId)
  if (!who.ok) return who.result
  if (!orgPermissions(state, who.user.id, organizationId).configure) return problem(state, 403, 'forbidden')
  if (!allowedKeys(body, ['organizationId', 'expectedRevision', 'config'])) return problem(state, 400, 'unknown_key')
  const expected = body.expectedRevision
  if (typeof expected !== 'number' || !Number.isInteger(expected) || expected < 0) return problem(state, 400, 'invalid_version')
  const current = storedConfig(state, organizationId)
  if ((current?.revision ?? 0) !== expected) return problem(state, 409, 'stale_write')
  const parsed = parseOrgConfig(organizationId, body.config, current ?? defaultOrgConfig(organizationId))
  if ('code' in parsed) return problem(state, 400, parsed.code, parsed.reasons ? { reasons: parsed.reasons } : undefined)
  const conflict = configConflicts(parsed.config, departments(state), workplaces(state), current)
  if (conflict) return problem(state, 409, conflict.code, conflict.reasons ? { reasons: conflict.reasons } : undefined)
  const next: OrgStructureConfig = { ...parsed.config, revision: expected + 1 }
  const list = current
    ? configs(state).map((item) => item.organizationId === organizationId ? next : item)
    : [...configs(state), next]
  const saved = { ...state, orgStructureConfigs: list }
  return done(saved, 200, snapshot(saved, who.user.id, organizationId))
}

export function createOrgNode(state: MockState, token: string | null, body: Record<string, unknown>): FlowResult {
  const organizationId = typeof body.organizationId === 'number' ? body.organizationId : 0
  const who = authenticate(state, token, organizationId)
  if (!who.ok) return who.result
  if (!orgPermissions(state, who.user.id, organizationId).create) return problem(state, 403, 'forbidden')
  if (!allowedKeys(body, ['organizationId', 'name', 'code', 'parentId', 'kindId', 'staffCount', 'attributes'])) return problem(state, 400, 'unknown_key')
  const name = requiredText(body.name, 200)
  const code = typeof body.code === 'string' ? body.code.trim() : ''
  if (!name || code.length > 80) return problem(state, 400, 'invalid_value')
  const parentId = body.parentId == null || body.parentId === '' ? null : body.parentId
  const kindId = typeof body.kindId === 'string' ? body.kindId : null
  if (parentId != null && typeof parentId !== 'string') return problem(state, 400, 'invalid_parent')
  if (!kindId) return problem(state, 400, 'invalid_type')
  const staffCount = nonNegative(body.staffCount)
  if (staffCount === undefined) return problem(state, 400, 'invalid_value')
  const config = resolveOrgConfig(configs(state), organizationId)
  const id = `dep-${crypto.randomUUID()}`
  const placement = departmentPlacement(config, departments(state), organizationId, id, parentId, kindId)
  if (placement) return problem(state, 400, placement)
  const attributes = attributesOf(config, kindId, body.attributes)
  if ('error' in attributes) return problem(state, 400, attributes.error)
  const row: Department = {
    id,
    organizationId,
    name,
    code,
    parentId,
    kindId,
    staffCount,
    revision: 1,
    archived: false,
    values: {},
    attributes: attributes.attributes,
  }
  const saved = { ...state, departments: [...departments(state), row] }
  return done(saved, 201, snapshot(saved, who.user.id, organizationId))
}

export function updateOrgNode(
  state: MockState,
  token: string | null,
  nodeId: string,
  body: Record<string, unknown>,
): FlowResult {
  const organizationId = typeof body.organizationId === 'number' ? body.organizationId : 0
  const who = authenticate(state, token, organizationId)
  if (!who.ok) return who.result
  if (!orgPermissions(state, who.user.id, organizationId).update) return problem(state, 403, 'forbidden')
  if (!allowedKeys(body, ['organizationId', 'expectedRevision', 'name', 'code', 'parentId', 'kindId', 'staffCount', 'attributes'])) {
    return problem(state, 400, 'unknown_key')
  }
  const current = departments(state).find((item) => item.id === nodeId && item.organizationId === organizationId)
  if (!current) return problem(state, 404, 'not_found')
  if (typeof body.expectedRevision !== 'number' || body.expectedRevision !== current.revision) return problem(state, 409, 'stale_write')
  const name = requiredText(body.name, 200)
  const code = typeof body.code === 'string' ? body.code.trim() : ''
  if (!name || code.length > 80) return problem(state, 400, 'invalid_value')
  const parentId = body.parentId == null || body.parentId === '' ? null : body.parentId
  if (parentId != null && typeof parentId !== 'string') return problem(state, 400, 'invalid_parent')
  const kindId = body.kindId == null || body.kindId === '' ? null : body.kindId
  if (kindId != null && typeof kindId !== 'string') return problem(state, 400, 'invalid_type')
  const staffCount = nonNegative(body.staffCount)
  if (staffCount === undefined) return problem(state, 400, 'invalid_value')
  const config = resolveOrgConfig(configs(state), organizationId)
  const nextRow: Department = { ...current, name, code, parentId, kindId, staffCount, revision: current.revision + 1 }
  const list = departments(state).map((item) => item.id === current.id ? nextRow : item)
  const changed = kindChangeIssue(config, list, workplaces(state), organizationId, current.id, parentId, kindId, current.kindId ?? null)
  if (changed) return problem(state, 400, changed.code, changed.reasons ? { reasons: changed.reasons } : undefined)
  const attributes = kindId
    ? attributesOf(config, kindId, body.attributes ?? current.attributes ?? {})
    : { attributes: current.attributes ?? {} }
  if ('error' in attributes) return problem(state, 400, attributes.error)
  nextRow.attributes = attributes.attributes
  const saved = { ...state, departments: list.map((item) => item.id === current.id ? nextRow : item) }
  return done(saved, 200, snapshot(saved, who.user.id, organizationId))
}

export function archiveOrgNode(
  state: MockState,
  token: string | null,
  nodeId: string,
  body: Record<string, unknown>,
): FlowResult {
  const organizationId = typeof body.organizationId === 'number' ? body.organizationId : 0
  const who = authenticate(state, token, organizationId)
  if (!who.ok) return who.result
  if (!orgPermissions(state, who.user.id, organizationId).archive) return problem(state, 403, 'forbidden')
  if (!allowedKeys(body, ['organizationId', 'expectedRevision', 'archived'])) return problem(state, 400, 'unknown_key')
  if (typeof body.archived !== 'boolean') return problem(state, 400, 'invalid_value')
  const current = departments(state).find((item) => item.id === nodeId && item.organizationId === organizationId)
  if (!current) return problem(state, 404, 'not_found')
  if (typeof body.expectedRevision !== 'number' || body.expectedRevision !== current.revision) return problem(state, 409, 'stale_write')
  if (body.archived && departmentArchiveBlock(departments(state), workplaces(state), organizationId, current.id)) {
    return problem(state, 409, 'active_children')
  }
  const next = { ...current, archived: body.archived, revision: current.revision + 1 }
  const saved = { ...state, departments: departments(state).map((item) => item.id === current.id ? next : item) }
  return done(saved, 200, snapshot(saved, who.user.id, organizationId))
}

export function createOrgWorkplace(state: MockState, token: string | null, body: Record<string, unknown>): FlowResult {
  const organizationId = typeof body.organizationId === 'number' ? body.organizationId : 0
  const who = authenticate(state, token, organizationId)
  if (!who.ok) return who.result
  if (!orgPermissions(state, who.user.id, organizationId).workplaces) return problem(state, 403, 'forbidden')
  if (!allowedKeys(body, ['organizationId', 'name', 'departmentId'])) return problem(state, 400, 'unknown_key')
  const name = requiredText(body.name, 200)
  if (!name) return problem(state, 400, 'invalid_value')
  const departmentId = body.departmentId == null || body.departmentId === '' ? null : body.departmentId
  if (departmentId != null && typeof departmentId !== 'string') return problem(state, 400, 'invalid_parent')
  const config = resolveOrgConfig(configs(state), organizationId)
  const placement = workplacePlacement(config, departments(state), organizationId, departmentId)
  if (placement) return problem(state, 400, placement)
  const row: Workplace = {
    id: `wp-${crypto.randomUUID()}`,
    organizationId,
    name,
    departmentId,
    revision: 1,
    archived: false,
    values: {},
  }
  const saved = { ...state, workplaces: [...workplaces(state), row] }
  return done(saved, 201, snapshot(saved, who.user.id, organizationId))
}

export function updateOrgWorkplace(
  state: MockState,
  token: string | null,
  workplaceId: string,
  body: Record<string, unknown>,
): FlowResult {
  const organizationId = typeof body.organizationId === 'number' ? body.organizationId : 0
  const who = authenticate(state, token, organizationId)
  if (!who.ok) return who.result
  if (!orgPermissions(state, who.user.id, organizationId).update && !can(state, who.user.id, organizationId, 'registry.workplaces.records', 'update')) {
    return problem(state, 403, 'forbidden')
  }
  if (!allowedKeys(body, ['organizationId', 'expectedRevision', 'name', 'departmentId'])) return problem(state, 400, 'unknown_key')
  const current = workplaces(state).find((item) => item.id === workplaceId && item.organizationId === organizationId)
  if (!current) return problem(state, 404, 'not_found')
  if (typeof body.expectedRevision !== 'number' || body.expectedRevision !== current.revision) return problem(state, 409, 'stale_write')
  const name = requiredText(body.name, 200)
  if (!name) return problem(state, 400, 'invalid_value')
  const departmentId = body.departmentId == null || body.departmentId === '' ? null : body.departmentId
  if (departmentId != null && typeof departmentId !== 'string') return problem(state, 400, 'invalid_parent')
  const config = resolveOrgConfig(configs(state), organizationId)
  const placement = workplacePlacement(config, departments(state), organizationId, departmentId)
  if (placement) return problem(state, 400, placement)
  if (departmentId !== current.departmentId) {
    const conflicts = workplaceMoveConflicts(
      employees(state),
      organizationId,
      personnelFieldId(organizationId, 'workplace'),
      personnelFieldId(organizationId, 'department'),
      current.id,
      departmentId,
    )
    if (conflicts.length > 0) {
      return problem(state, 409, 'workplace_department', {
        reasons: conflicts.map((employee) => personName(employee, organizationId)),
      })
    }
  }
  const next: Workplace = { ...current, name, departmentId, revision: current.revision + 1 }
  const saved = { ...state, workplaces: workplaces(state).map((item) => item.id === current.id ? next : item) }
  return done(saved, 200, snapshot(saved, who.user.id, organizationId))
}

export function archiveOrgWorkplace(
  state: MockState,
  token: string | null,
  workplaceId: string,
  body: Record<string, unknown>,
): FlowResult {
  const organizationId = typeof body.organizationId === 'number' ? body.organizationId : 0
  const who = authenticate(state, token, organizationId)
  if (!who.ok) return who.result
  const seatsArchive = can(state, who.user.id, organizationId, 'registry.workplaces.records', 'archive')
  if (!orgPermissions(state, who.user.id, organizationId).archive && !seatsArchive) return problem(state, 403, 'forbidden')
  if (!allowedKeys(body, ['organizationId', 'expectedRevision', 'archived'])) return problem(state, 400, 'unknown_key')
  if (typeof body.archived !== 'boolean') return problem(state, 400, 'invalid_value')
  const current = workplaces(state).find((item) => item.id === workplaceId && item.organizationId === organizationId)
  if (!current) return problem(state, 404, 'not_found')
  if (typeof body.expectedRevision !== 'number' || body.expectedRevision !== current.revision) return problem(state, 409, 'stale_write')
  if (body.archived && workplaceArchiveBlock(employees(state), organizationId, personnelFieldId(organizationId, 'workplace'), current.id)) {
    return problem(state, 409, 'in_use')
  }
  const next = { ...current, archived: body.archived, revision: current.revision + 1 }
  const saved = { ...state, workplaces: workplaces(state).map((item) => item.id === current.id ? next : item) }
  return done(saved, 200, snapshot(saved, who.user.id, organizationId))
}

export function importOrgStructure(state: MockState, token: string | null, body: Record<string, unknown>): FlowResult {
  const organizationId = typeof body.organizationId === 'number' ? body.organizationId : 0
  const who = authenticate(state, token, organizationId)
  if (!who.ok) return who.result
  if (!orgPermissions(state, who.user.id, organizationId).create) return problem(state, 403, 'forbidden')
  if (!allowedKeys(body, ['organizationId', 'fileName', 'text', 'commit'])) return problem(state, 400, 'unknown_key')
  if (typeof body.fileName !== 'string' || typeof body.text !== 'string' || typeof body.commit !== 'boolean') {
    return problem(state, 400, 'invalid_value')
  }
  if (body.fileName.trim().length === 0 || body.fileName.length > 200) return problem(state, 400, 'invalid_value')
  if (departments(state).some((item) => item.organizationId === organizationId && !item.archived)) {
    return problem(state, 409, 'structure_exists')
  }
  const config = resolveOrgConfig(configs(state), organizationId)
  const plan = prepareOrgImport(config, organizationId, body.fileName, body.text)
  const preview = {
    committed: false,
    errors: plan.errors,
    rows: plan.rows.map((row) => ({
      name: row.name,
      code: row.code,
      kindLabel: row.kindLabel,
      parentName: row.parentName,
      depth: row.depth,
    })),
  }
  if (plan.errors.length > 0 || !body.commit) return done(state, 200, preview)
  const ids = new Map(plan.rows.map((row) => [row.externalId, `dep-${crypto.randomUUID()}`]))
  const created: Department[] = plan.rows.map((row) => ({
    id: ids.get(row.externalId) ?? `dep-${crypto.randomUUID()}`,
    organizationId,
    name: row.name,
    code: row.code,
    parentId: row.parentExternalId ? ids.get(row.parentExternalId) ?? null : null,
    kindId: row.kindId,
    staffCount: null,
    revision: 1,
    archived: false,
    values: {},
    attributes: row.attributes,
  }))
  const saved = { ...state, departments: [...departments(state), ...created] }
  return done(saved, 201, { ...preview, committed: true })
}

/**
 * Replaces the visual coordinates of one organization.
 * Department parentId, workplace departmentId and employee assignments stay as they were.
 */
export function saveOrgSchemeLayout(state: MockState, token: string | null, body: Record<string, unknown>): FlowResult {
  const organizationId = typeof body.organizationId === 'number' ? body.organizationId : 0
  const who = authenticate(state, token, organizationId)
  if (!who.ok) return who.result
  if (!orgPermissions(state, who.user.id, organizationId).configure) return problem(state, 403, 'forbidden')
  if (!allowedKeys(body, ['organizationId', 'expectedRevision', 'positions'])) return problem(state, 400, 'unknown_key')
  const expected = body.expectedRevision
  if (typeof expected !== 'number' || !Number.isInteger(expected) || expected < 0) return problem(state, 400, 'invalid_version')
  const current = layouts(state).find((item) => item.organizationId === organizationId) ?? emptySchemeLayout(organizationId)
  if (current.revision !== expected) return problem(state, 409, 'stale_write')
  const positions = parseSchemePositions(state, organizationId, body.positions)
  if ('error' in positions) return problem(state, 400, positions.error)
  const next: OrgSchemeLayout = { organizationId, revision: expected + 1, positions: positions.positions }
  const list = layouts(state).some((item) => item.organizationId === organizationId)
    ? layouts(state).map((item) => item.organizationId === organizationId ? next : item)
    : [...layouts(state), next]
  const saved = { ...state, orgSchemeLayouts: list }
  return done(saved, 200, snapshot(saved, who.user.id, organizationId))
}

function parseSchemePositions(
  state: MockState,
  organizationId: number,
  raw: unknown,
): { positions: OrgSchemePosition[] } | { error: string } {
  if (!Array.isArray(raw) || raw.length > 2000) return { error: 'invalid_value' }
  const departmentsById = new Set(departments(state).filter((item) => item.organizationId === organizationId).map((item) => item.id))
  const workplacesById = new Set(workplaces(state).filter((item) => item.organizationId === organizationId).map((item) => item.id))
  const byKey = new Map<string, OrgSchemePosition>()
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return { error: 'invalid_value' }
    const record = entry as Record<string, unknown>
    if (!allowedKeys(record, ['kind', 'id', 'x', 'y'])) return { error: 'unknown_key' }
    if (record.kind !== 'department' && record.kind !== 'workplace') return { error: 'invalid_value' }
    if (typeof record.id !== 'string' || record.id.length < 1 || record.id.length > 120) return { error: 'invalid_value' }
    if (!Number.isFinite(record.x) || !Number.isFinite(record.y)) return { error: 'invalid_value' }
    const x = Math.round(record.x as number)
    const y = Math.round(record.y as number)
    if (x < -50_000 || x > 500_000 || y < -50_000 || y > 500_000) return { error: 'invalid_value' }
    const exists = record.kind === 'department' ? departmentsById.has(record.id) : workplacesById.has(record.id)
    if (!exists) continue
    byKey.set(`${record.kind}:${record.id}`, { kind: record.kind, id: record.id, x, y })
  }
  return { positions: [...byKey.values()] }
}
