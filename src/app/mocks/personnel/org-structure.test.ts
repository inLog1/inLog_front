import { describe, expect, it } from 'vitest'
import { directoryId, personnelFieldId } from '../../../entities/personnel/model/template'
import { ORG_STRUCTURE_FIXTURE_GRANT_IDS } from '../db/personnel-grants'
import { orgTypeId } from '../../../entities/personnel/model/org-structure'
import { switchUser } from '../auth/flow'
import { createEmptyInstallation } from '../db/empty-installation'
import { migrateMockDocument } from '../db/migrate'
import type { MockState, MockUser } from '../db/types'
import { createSeed } from '../db/seed'
import { configureInstallation, createOrganization } from '../installation/service'
import { archiveDirectoryRecord, referenceOptions, updateDirectoryRecord } from './directories'
import { archiveEmployee, createEmployee, readPersonnelConfig } from './employees'
import { archiveOrgNode, archiveOrgWorkplace, createOrgNode, createOrgWorkplace, importOrgStructure, readOrgStructure, saveOrgConfig, saveOrgSchemeLayout, updateOrgNode, updateOrgWorkplace } from './org-structure'
import { defaultOrgConfig } from '../../../entities/personnel/model/org-structure'

const draft = {
  corporationName: 'Север',
  givenName: 'Алина',
  surname: 'Власова',
  email: 'owner@personal.test',
  salt: 'salt',
  hash: 'hash',
}

function tokenFor(state: MockState, userId = 1) {
  const issued = switchUser(state, userId)
  const token = issued.body && typeof issued.body === 'object' && 'access_token' in issued.body
    ? String(issued.body.access_token)
    : ''
  return { state: issued.state, token }
}

function opened() {
  const ready = configureInstallation(createEmptyInstallation('org-structure'), draft)
  const created = createOrganization(ready, 1, {
    fullName: 'Лаборатория Север',
    shortName: 'Север',
    address: 'Полевая, 1',
    kind: 'laboratory',
  })
  if (!('organization' in created)) throw new Error('organization')
  const session = tokenFor(created.state)
  return { ...session, organizationId: created.organization.id }
}

function bodyOf(result: { body: unknown }) {
  return result.body as {
    code?: string
    nodes: Array<{ id: string; name: string; parentId: string | null; revision: number; aggregatedActual: number; occupancy: number | null }>
    workplaces: Array<{ id: string; departmentId: string | null }>
    totals: { actual: number; staff: number | null; occupancy: number | null }
    permissions: { read: boolean; configure: boolean }
    config: { revision: number; nodeTypes: Array<{ id: string; label: string; allowRoot: boolean; parentTypeIds: string[] }> }
  }
}

describe('org structure mock api', () => {
  it('keeps personnel assignments when a department is renamed or moved', () => {
    const { state, token, organizationId } = opened()
    const laboratory = orgTypeId(organizationId, 'laboratory')
    const department = orgTypeId(organizationId, 'department')
    const group = orgTypeId(organizationId, 'group')
    const root = createOrgNode(state, token, {
      organizationId,
      name: 'Центр',
      code: 'Ц',
      parentId: null,
      kindId: laboratory,
      staffCount: 2,
      attributes: {},
    })
    expect(root.status).toBe(201)
    const rootId = bodyOf(root).nodes.find((node) => node.name === 'Центр')?.id ?? ''
    const child = createOrgNode(root.state, token, {
      organizationId,
      name: 'Химия',
      code: 'Х',
      parentId: rootId,
      kindId: department,
      staffCount: 2,
      attributes: {},
    })
    const childId = bodyOf(child).nodes.find((node) => node.name === 'Химия')?.id ?? ''
    const options = referenceOptions(child.state, organizationId, 'departments')
    expect(options.some((item) => item.id === childId && item.label === 'Химия')).toBe(true)
    const hired = createEmployee(child.state, token, {
      organizationId,
      values: {
        [personnelFieldId(organizationId, 'last-name')]: 'Иванов',
        [personnelFieldId(organizationId, 'first-name')]: 'Иван',
        [personnelFieldId(organizationId, 'department')]: childId,
      },
    })
    expect(hired.status).toBe(201)
    const renamed = updateOrgNode(hired.state, token, childId, {
      organizationId,
      expectedRevision: 1,
      name: 'Аналитика',
      code: 'Х',
      parentId: rootId,
      kindId: department,
      staffCount: 2,
      attributes: {},
    })
    expect(renamed.status).toBe(200)
    expect(hired.state.employees[0]?.values[personnelFieldId(organizationId, 'department')]).toBe(childId)
    expect(renamed.state.employees[0]?.values[personnelFieldId(organizationId, 'department')]).toBe(childId)
    expect(referenceOptions(renamed.state, organizationId, 'departments').find((item) => item.id === childId)?.label).toBe('Аналитика')
    const nested = createOrgNode(renamed.state, token, {
      organizationId,
      name: 'Группа',
      code: 'Г',
      parentId: childId,
      kindId: group,
      staffCount: 0,
      attributes: {},
    })
    const groupId = bodyOf(nested).nodes.find((node) => node.name === 'Группа')?.id ?? ''
    const deeper = createOrgNode(nested.state, token, {
      organizationId,
      name: 'Смена',
      code: '',
      parentId: groupId,
      kindId: group,
      staffCount: 0,
      attributes: {},
    })
    expect(deeper.status).toBe(201)
    const sameType = createOrgNode(deeper.state, token, {
      organizationId,
      name: 'Ещё отдел',
      code: '',
      parentId: childId,
      kindId: department,
      staffCount: null,
      attributes: {},
    })
    expect(sameType.status).toBe(201)
    expect(bodyOf(sameType).nodes.find((node) => node.name === 'Ещё отдел')?.parentId).toBe(childId)
    const moved = updateOrgNode(deeper.state, token, groupId, {
      organizationId,
      expectedRevision: 1,
      name: 'Группа',
      code: 'Г',
      parentId: rootId,
      kindId: group,
      staffCount: 0,
      attributes: {},
    })
    expect(moved.status).toBe(200)
    expect(bodyOf(moved).nodes.find((node) => node.id === groupId)?.parentId).toBe(rootId)
    expect(moved.state.employees[0]?.values[personnelFieldId(organizationId, 'department')]).toBe(childId)
    const cycle = updateOrgNode(nested.state, token, rootId, {
      organizationId,
      expectedRevision: 1,
      name: 'Центр',
      code: 'Ц',
      parentId: childId,
      kindId: laboratory,
      staffCount: 2,
      attributes: {},
    })
    expect((cycle.body as { code: string }).code).toBe('cycle')
    const counted = readOrgStructure(nested.state, token, organizationId)
    expect(bodyOf(counted).nodes.find((node) => node.id === childId)?.aggregatedActual).toBe(1)
    expect(bodyOf(counted).totals.actual).toBe(1)
    const config = readPersonnelConfig(nested.state, token, organizationId)
    const personnelOptions = (config.body as { options: Record<string, { records: Array<{ id: string; label: string }> }> }).options
    expect(personnelOptions.departments?.records.find((item) => item.id === childId)?.label).toBe('Аналитика')
  })

  it('creates another department inside a child department when saved rules stop after one step', () => {
    const { state, token, organizationId } = opened()
    const laboratory = orgTypeId(organizationId, 'laboratory')
    const department = orgTypeId(organizationId, 'department')
    const group = orgTypeId(organizationId, 'group')
    const strict = defaultOrgConfig(organizationId)
    const saved = saveOrgConfig(state, token, {
      organizationId,
      expectedRevision: 0,
      config: {
        ...strict,
        nodeTypes: strict.nodeTypes.map((type) => {
          if (type.id === laboratory) return { ...type, allowRoot: true, parentTypeIds: [] }
          if (type.id === department) return { ...type, allowRoot: false, parentTypeIds: [laboratory] }
          if (type.id === group) return { ...type, allowRoot: false, parentTypeIds: [department] }
          return { ...type, allowRoot: false, parentTypeIds: [] }
        }),
      },
    })
    expect(saved.status).toBe(200)
    const root = createOrgNode(saved.state, token, {
      organizationId, name: 'Центр', code: 'Ц', parentId: null, kindId: laboratory, staffCount: null, attributes: {},
    })
    const rootId = bodyOf(root).nodes.find((node) => node.name === 'Центр')?.id ?? ''
    const child = createOrgNode(root.state, token, {
      organizationId, name: 'Химия', code: '', parentId: rootId, kindId: department, staffCount: null, attributes: {},
    })
    const childId = bodyOf(child).nodes.find((node) => node.name === 'Химия')?.id ?? ''
    const nested = createOrgNode(child.state, token, {
      organizationId, name: 'Смена', code: '', parentId: childId, kindId: department, staffCount: null, attributes: {},
    })
    expect(nested.status).toBe(201)
    const nestedId = bodyOf(nested).nodes.find((node) => node.name === 'Смена')?.id ?? ''
    const deeper = createOrgNode(nested.state, token, {
      organizationId, name: 'Бригада', code: '', parentId: nestedId, kindId: group, staffCount: null, attributes: {},
    })
    expect(deeper.status).toBe(201)
    expect(bodyOf(deeper).nodes.find((node) => node.name === 'Бригада')?.parentId).toBe(nestedId)
  })

  it('blocks a workplace on a type that does not allow one and blocks removal of a used parent', () => {
    const { state, token, organizationId } = opened()
    const laboratory = orgTypeId(organizationId, 'laboratory')
    const created = createOrgNode(state, token, {
      organizationId,
      name: 'Центр',
      code: 'Ц',
      parentId: null,
      kindId: laboratory,
      staffCount: null,
      attributes: {},
    })
    const rootId = bodyOf(created).nodes[0]?.id ?? ''
    const seat = createOrgWorkplace(created.state, token, { organizationId, name: 'Стол', departmentId: rootId })
    expect((seat.body as { code: string }).code).toBe('workplaces_forbidden')
    const child = createOrgNode(created.state, token, {
      organizationId,
      name: 'Отдел',
      code: 'О',
      parentId: rootId,
      kindId: orgTypeId(organizationId, 'department'),
      staffCount: 1,
      attributes: {},
    })
    const archived = archiveOrgNode(child.state, token, rootId, { organizationId, expectedRevision: 1, archived: true })
    expect((archived.body as { code: string }).code).toBe('active_children')
    const zero = readOrgStructure(child.state, token, organizationId)
    expect(bodyOf(zero).nodes.find((node) => node.name === 'Отдел')?.occupancy).toBe(0)
    expect(bodyOf(zero).totals.occupancy).toBeNull()
  })

  it('does not show another organization and does not open the section without a grant', () => {
    const first = opened()
    const second = createOrganization(first.state, 1, {
      fullName: 'Южная',
      shortName: 'Юг',
      address: 'Речная, 2',
      kind: 'laboratory',
    })
    if (!('organization' in second)) throw new Error('second')
    const created = createOrgNode(second.state, first.token, {
      organizationId: first.organizationId,
      name: 'Только север',
      code: 'С',
      parentId: null,
      kindId: orgTypeId(first.organizationId, 'laboratory'),
      staffCount: 1,
      attributes: {},
    })
    const south = readOrgStructure(created.state, first.token, second.organization.id)
    expect(bodyOf(south).nodes.some((node) => node.name === 'Только север')).toBe(false)
    const user: MockUser = {
      id: 40,
      email: 'limited@lab.test',
      name: 'Пётр',
      patronymic: '',
      surname: 'Смирнов',
      position: 'Сотрудник',
      legacyRole: 'member',
      status: 'active',
    }
    const limited: MockState = {
      ...created.state,
      users: [...created.state.users, user],
      roles: [...created.state.roles, {
        id: 'role-limited',
        displayName: 'Без оргструктуры',
        description: '',
        grantIds: [],
        delegationGrantIds: [],
        ownerScope: { type: 'organization', organizationId: first.organizationId, corporationId: created.state.corporation.id },
      }],
      assignments: [...created.state.assignments, {
        id: 'assign-limited',
        userId: 40,
        roleId: 'role-limited',
        scope: { type: 'organization', organizationId: first.organizationId, corporationId: created.state.corporation.id },
      }],
      memberships: [...created.state.memberships, { id: 'mem-40', userId: 40, organizationId: first.organizationId, kind: 'laboratory' }],
    }
    const session = tokenFor(limited, 40)
    const denied = readOrgStructure(session.state, session.token, first.organizationId)
    expect(denied.status).toBe(403)
    const config = defaultOrgConfig(first.organizationId)
    const tightened = {
      ...config,
      nodeTypes: config.nodeTypes.map((type) => type.id === orgTypeId(first.organizationId, 'laboratory') ? { ...type, allowRoot: false } : type),
    }
    const rejected = saveOrgConfig(created.state, first.token, {
      organizationId: first.organizationId,
      expectedRevision: 0,
      config: tightened,
    })
    expect((rejected.body as { code: string }).code).toBe('rule_conflict')
    expect(directoryId(first.organizationId, 'departments')).toContain('departments')
  })

  it('adds org-structure grants only to the untouched laboratory administrator and keeps departments', () => {
    const seed = createSeed()
    const department = {
      id: 'dep-kept',
      organizationId: 101,
      name: 'Сохранённый',
      code: 'С',
      parentId: null,
      revision: 3,
      archived: false,
    }
    const historical = {
      ...seed,
      schemaVersion: 20,
      departments: [department],
      roles: seed.roles.map((role) => role.id === 'role-lab-admin'
        ? { ...role, grantIds: role.grantIds.filter((id) => !id.startsWith('g-org-structure')) }
        : role),
    }
    const migrated = migrateMockDocument(historical)
    expect(migrated?.state.departments.find((item) => item.id === 'dep-kept')).toMatchObject({ name: 'Сохранённый', revision: 3 })
    expect(migrated?.state.roles.find((role) => role.id === 'role-lab-admin')?.grantIds).toContain('g-org-structure-configure')
    const edited = migrateMockDocument({
      ...historical,
      roles: historical.roles.map((role) => role.id === 'role-lab-admin' ? { ...role, grantIds: ['g-projects'] } : role),
    })
    expect(edited?.state.roles.find((role) => role.id === 'role-lab-admin')?.grantIds).toEqual(['g-projects'])
  })

  it('gives both new organization kinds the org-structure grants and an empty department list', () => {
    const laboratory = opened()
    const laboratoryRole = laboratory.state.roles.find((role) => role.origin?.template === 'organization-administrator' && role.ownerScope?.type === 'organization' && role.ownerScope.organizationId === laboratory.organizationId)
    expect(laboratoryRole?.grantIds).toEqual(expect.arrayContaining([...ORG_STRUCTURE_FIXTURE_GRANT_IDS]))
    expect(laboratory.state.departments.filter((item) => item.organizationId === laboratory.organizationId)).toEqual([])
    const customer = createOrganization(laboratory.state, 1, {
      fullName: 'Заказчик Юг',
      shortName: 'Юг',
      address: 'Речная, 2',
      kind: 'customer',
    })
    if (!('organization' in customer)) throw new Error('customer')
    const customerRole = customer.state.roles.find((role) => role.origin?.template === 'organization-administrator' && role.ownerScope?.type === 'organization' && role.ownerScope.organizationId === customer.organization.id)
    expect(customerRole?.grantIds).toEqual(expect.arrayContaining([...ORG_STRUCTURE_FIXTURE_GRANT_IDS]))
    expect(customer.state.roles.find((role) => role.id === 'role-lab-admin')).toBeUndefined()
  })

  it('assigns a type to an old department and keeps its id', () => {
    const { state, token, organizationId } = opened()
    const current: MockState = {
      ...state,
      departments: [...state.departments, {
        id: 'dep-old',
        organizationId,
        name: 'Старый отдел',
        code: 'С',
        parentId: null,
        revision: 4,
        archived: false,
      }],
    }
    const assigned = updateOrgNode(current, token, 'dep-old', {
      organizationId,
      expectedRevision: 4,
      name: 'Старый отдел',
      code: 'С',
      parentId: null,
      kindId: orgTypeId(organizationId, 'laboratory'),
      staffCount: null,
      attributes: {},
    })
    expect(assigned.status).toBe(200)
    expect(assigned.state.departments.find((item) => item.id === 'dep-old')?.kindId).toBe(orgTypeId(organizationId, 'laboratory'))
    expect(assigned.state.departments.filter((item) => item.name === 'Старый отдел')).toHaveLength(1)
    const strict = defaultOrgConfig(organizationId)
    const saved = saveOrgConfig(current, token, {
      organizationId,
      expectedRevision: 0,
      config: {
        ...strict,
        nodeTypes: strict.nodeTypes.map((type) => type.key === 'department' ? { ...type, allowRoot: false } : type),
      },
    })
    expect(saved.status).toBe(200)
    const rejected = updateOrgNode(saved.state, token, 'dep-old', {
      organizationId,
      expectedRevision: 4,
      name: 'Старый отдел',
      code: 'С',
      parentId: null,
      kindId: orgTypeId(organizationId, 'department'),
      staffCount: null,
      attributes: {},
    })
    expect((rejected.body as { code: string }).code).toBe('root_forbidden')
    expect(rejected.state.departments.find((item) => item.id === 'dep-old')?.kindId).toBeUndefined()
  })

  it('imports a whole file or leaves the organization unchanged', () => {
    const { state, token, organizationId } = opened()
    const file = 'Идентификатор;Название;Родитель;Код;Вид\norg;Центр;;C;Лаборатория\nunit;Химия;org;H;Отдел\n'
    const preview = importOrgStructure(state, token, { organizationId, fileName: 'structure.csv', text: file, commit: false })
    expect(preview.status).toBe(200)
    expect(preview.state.departments.filter((item) => item.organizationId === organizationId)).toHaveLength(0)
    const committed = importOrgStructure(state, token, { organizationId, fileName: 'structure.csv', text: file, commit: true })
    expect(committed.status).toBe(201)
    expect(committed.state.departments.filter((item) => item.organizationId === organizationId)).toHaveLength(2)
    const again = importOrgStructure(committed.state, token, { organizationId, fileName: 'structure.csv', text: file, commit: true })
    expect(again.status).toBe(409)
    expect((again.body as { code: string }).code).toBe('structure_exists')
    expect(again.state.departments).toHaveLength(committed.state.departments.length)
    const broken = 'Идентификатор;Название;Родитель\na;А;b\nb;Б;a\n'
    const emptyOrg = importOrgStructure(state, token, { organizationId, fileName: 'bad.csv', text: broken, commit: true })
    expect(emptyOrg.state.departments.filter((item) => item.organizationId === organizationId)).toHaveLength(0)
    expect((emptyOrg.body as { errors: unknown[] }).errors.length).toBeGreaterThan(0)
  })

  it('uses the same workplace archive rule in the directory and in the org section', () => {
    const { state, token, organizationId } = opened()
    const department = orgTypeId(organizationId, 'department')
    const laboratory = orgTypeId(organizationId, 'laboratory')
    const root = createOrgNode(state, token, { organizationId, name: 'Центр', code: 'Ц', parentId: null, kindId: laboratory, staffCount: 1, attributes: {} })
    const rootId = bodyOf(root).nodes[0]?.id ?? ''
    const child = createOrgNode(root.state, token, { organizationId, name: 'Химия', code: 'Х', parentId: rootId, kindId: department, staffCount: 1, attributes: {} })
    const childId = bodyOf(child).nodes.find((node) => node.name === 'Химия')?.id ?? ''
    const seat = createOrgWorkplace(child.state, token, { organizationId, name: 'Стол', departmentId: childId })
    const seatId = bodyOf(seat).workplaces[0]?.id ?? ''
    const hired = createEmployee(seat.state, token, {
      organizationId,
      values: {
        [personnelFieldId(organizationId, 'last-name')]: 'Иванов',
        [personnelFieldId(organizationId, 'first-name')]: 'Иван',
        [personnelFieldId(organizationId, 'department')]: childId,
        [personnelFieldId(organizationId, 'workplace')]: seatId,
      },
    })
    const blocked = archiveDirectoryRecord(hired.state, token, directoryId(organizationId, 'workplaces'), seatId, {
      organizationId,
      expectedRevision: 1,
      archived: true,
    })
    expect((blocked.body as { code: string }).code).toBe('in_use')
    const same = archiveOrgWorkplace(hired.state, token, seatId, { organizationId, expectedRevision: 1, archived: true })
    expect((same.body as { code: string }).code).toBe('in_use')
    const employeeId = hired.state.employees.find((item) => item.organizationId === organizationId)?.id ?? ''
    const archivedPerson = archiveEmployee(hired.state, token, employeeId, { organizationId, expectedRevision: 1, archived: true })
    const released = archiveOrgWorkplace(archivedPerson.state, token, seatId, { organizationId, expectedRevision: 1, archived: true })
    expect(released.status).toBe(200)
  })

  it('refuses a move that would split an active employee from the workplace department', () => {
    const { state, token, organizationId } = opened()
    const laboratory = orgTypeId(organizationId, 'laboratory')
    const department = orgTypeId(organizationId, 'department')
    const root = createOrgNode(state, token, { organizationId, name: 'Центр', code: 'Ц', parentId: null, kindId: laboratory, staffCount: 1, attributes: {} })
    const rootId = bodyOf(root).nodes[0]?.id ?? ''
    const left = createOrgNode(root.state, token, { organizationId, name: 'Аналитика', code: 'А', parentId: rootId, kindId: department, staffCount: 1, attributes: {} })
    const leftId = bodyOf(left).nodes.find((node) => node.name === 'Аналитика')?.id ?? ''
    const right = createOrgNode(left.state, token, { organizationId, name: 'Смена', code: 'С', parentId: rootId, kindId: department, staffCount: 1, attributes: {} })
    const rightId = bodyOf(right).nodes.find((node) => node.name === 'Смена')?.id ?? ''
    const seat = createOrgWorkplace(right.state, token, { organizationId, name: 'Стол', departmentId: leftId })
    const seatId = bodyOf(seat).workplaces.find((item) => item.departmentId === leftId)?.id ?? ''
    const hired = createEmployee(seat.state, token, {
      organizationId,
      values: {
        [personnelFieldId(organizationId, 'last-name')]: 'Иванов',
        [personnelFieldId(organizationId, 'first-name')]: 'Иван',
        [personnelFieldId(organizationId, 'department')]: leftId,
        [personnelFieldId(organizationId, 'workplace')]: seatId,
      },
    })
    const moved = updateOrgWorkplace(hired.state, token, seatId, {
      organizationId,
      expectedRevision: 1,
      name: 'Стол',
      departmentId: rightId,
    })
    expect(moved.status).toBe(409)
    expect(moved.body).toMatchObject({ code: 'workplace_department', reasons: ['Иванов Иван'] })
    expect(moved.state.workplaces.find((item) => item.id === seatId)).toMatchObject({ departmentId: leftId, revision: 1 })
    const viaDirectory = updateDirectoryRecord(hired.state, token, directoryId(organizationId, 'workplaces'), seatId, {
      organizationId,
      expectedRevision: 1,
      name: 'Стол',
      departmentId: rightId,
    })
    expect(viaDirectory.status).toBe(409)
    expect((viaDirectory.body as { code: string }).code).toBe('workplace_department')
    expect(viaDirectory.state.workplaces.find((item) => item.id === seatId)?.departmentId).toBe(leftId)
    const renamed = updateOrgWorkplace(hired.state, token, seatId, {
      organizationId,
      expectedRevision: 1,
      name: 'Стол 2',
      departmentId: leftId,
    })
    expect(renamed.status).toBe(200)
    expect(renamed.state.workplaces.find((item) => item.id === seatId)).toMatchObject({ id: seatId, name: 'Стол 2', departmentId: leftId })
    const employeeId = hired.state.employees.find((item) => item.organizationId === organizationId)?.id ?? ''
    const archivedPerson = archiveEmployee(renamed.state, token, employeeId, { organizationId, expectedRevision: 1, archived: true })
    const released = updateOrgWorkplace(archivedPerson.state, token, seatId, {
      organizationId,
      expectedRevision: 2,
      name: 'Стол 2',
      departmentId: rightId,
    })
    expect(released.status).toBe(200)
    expect(released.state.workplaces.find((item) => item.id === seatId)?.departmentId).toBe(rightId)
    const workplaceField = personnelFieldId(organizationId, 'workplace')
    expect(released.state.employees.find((item) => item.id === employeeId)?.values[workplaceField]).toBe(seatId)
  })

  it('moves a free workplace without changing its id and rejects another organization', () => {
    const first = opened()
    const { token } = first
    const laboratory = orgTypeId(first.organizationId, 'laboratory')
    const department = orgTypeId(first.organizationId, 'department')
    const root = createOrgNode(first.state, token, { organizationId: first.organizationId, name: 'Центр', code: 'Ц', parentId: null, kindId: laboratory, staffCount: 1, attributes: {} })
    const rootId = bodyOf(root).nodes[0]?.id ?? ''
    const left = createOrgNode(root.state, token, { organizationId: first.organizationId, name: 'Аналитика', code: 'А', parentId: rootId, kindId: department, staffCount: 1, attributes: {} })
    const leftId = bodyOf(left).nodes.find((node) => node.name === 'Аналитика')?.id ?? ''
    const right = createOrgNode(left.state, token, { organizationId: first.organizationId, name: 'Смена', code: 'С', parentId: rootId, kindId: department, staffCount: 1, attributes: {} })
    const rightId = bodyOf(right).nodes.find((node) => node.name === 'Смена')?.id ?? ''
    const seat = createOrgWorkplace(right.state, token, { organizationId: first.organizationId, name: 'Стол', departmentId: leftId })
    const seatId = bodyOf(seat).workplaces.find((item) => item.departmentId === leftId)?.id ?? ''
    const moved = updateOrgWorkplace(seat.state, token, seatId, {
      organizationId: first.organizationId,
      expectedRevision: 1,
      name: 'Стол',
      departmentId: rightId,
    })
    expect(moved.status).toBe(200)
    expect(moved.state.workplaces.find((item) => item.id === seatId)?.departmentId).toBe(rightId)
    const second = createOrganization(moved.state, 1, {
      fullName: 'Южная',
      shortName: 'Юг',
      address: 'Речная, 2',
      kind: 'laboratory',
    })
    if (!('organization' in second)) throw new Error('second')
    const foreignRoot = createOrgNode(second.state, token, {
      organizationId: second.organization.id,
      name: 'Юг',
      code: 'Ю',
      parentId: null,
      kindId: orgTypeId(second.organization.id, 'laboratory'),
      staffCount: 1,
      attributes: {},
    })
    const foreignId = bodyOf(foreignRoot).nodes.find((node) => node.name === 'Юг')?.id ?? ''
    const crossed = updateOrgWorkplace(foreignRoot.state, token, seatId, {
      organizationId: first.organizationId,
      expectedRevision: 2,
      name: 'Стол',
      departmentId: foreignId,
    })
    expect((crossed.body as { code: string }).code).toBe('invalid_parent')
    expect(crossed.state.workplaces.find((item) => item.id === seatId)?.departmentId).toBe(rightId)
    const created = createOrgWorkplace(foreignRoot.state, token, { organizationId: first.organizationId, name: 'Чужой стол', departmentId: foreignId })
    expect((created.body as { code: string }).code).toBe('invalid_parent')
    expect(created.state.workplaces.some((item) => item.name === 'Чужой стол')).toBe(false)
  })

  it('archives a department that still has an active employee and keeps that assignment', () => {
    const { state, token, organizationId } = opened()
    const laboratory = orgTypeId(organizationId, 'laboratory')
    const root = createOrgNode(state, token, { organizationId, name: 'Центр', code: 'Ц', parentId: null, kindId: laboratory, staffCount: 1, attributes: {} })
    const rootId = bodyOf(root).nodes[0]?.id ?? ''
    const hired = createEmployee(root.state, token, {
      organizationId,
      values: {
        [personnelFieldId(organizationId, 'last-name')]: 'Иванов',
        [personnelFieldId(organizationId, 'first-name')]: 'Иван',
        [personnelFieldId(organizationId, 'department')]: rootId,
      },
    })
    const archived = archiveDirectoryRecord(hired.state, token, directoryId(organizationId, 'departments'), rootId, {
      organizationId,
      expectedRevision: 1,
      archived: true,
    })
    expect(archived.status).toBe(200)
    expect(archived.state.departments.find((item) => item.id === rootId)?.archived).toBe(true)
    const departmentField = personnelFieldId(organizationId, 'department')
    expect(archived.state.employees.find((item) => item.organizationId === organizationId)?.values[departmentField]).toBe(rootId)
  })

  it('stores scheme coordinates per organization without moving the hierarchy', () => {
    const first = opened()
    const laboratory = orgTypeId(first.organizationId, 'laboratory')
    const department = orgTypeId(first.organizationId, 'department')
    const root = createOrgNode(first.state, first.token, {
      organizationId: first.organizationId,
      name: 'Центр',
      code: 'Ц',
      parentId: null,
      kindId: laboratory,
      staffCount: 2,
      attributes: {},
    })
    const rootId = bodyOf(root).nodes[0]?.id ?? ''
    const child = createOrgNode(root.state, first.token, {
      organizationId: first.organizationId,
      name: 'Отдел',
      code: 'О',
      parentId: rootId,
      kindId: department,
      staffCount: null,
      attributes: {},
    })
    const childId = bodyOf(child).nodes.find((node) => node.name === 'Отдел')?.id ?? ''
    const seat = createOrgWorkplace(child.state, first.token, { organizationId: first.organizationId, name: 'Стол', departmentId: childId })
    const seatId = seat.state.workplaces.find((item) => item.name === 'Стол')?.id ?? ''
    const before = seat.state.departments.map((item) => ({ id: item.id, parentId: item.parentId, name: item.name }))
    const saved = saveOrgSchemeLayout(seat.state, first.token, {
      organizationId: first.organizationId,
      expectedRevision: 0,
      positions: [
        { kind: 'department', id: rootId, x: 40, y: 48 },
        { kind: 'department', id: childId, x: 380, y: 48 },
        { kind: 'workplace', id: seatId, x: 380, y: 220 },
        { kind: 'department', id: 'missing', x: 1, y: 1 },
      ],
    })
    expect(saved.status).toBe(200)
    const layout = (saved.body as { schemeLayout: { revision: number; positions: Array<{ id: string }> } }).schemeLayout
    expect(layout.revision).toBe(1)
    expect(layout.positions.map((item) => item.id).sort()).toEqual([childId, rootId, seatId].sort())
    expect(saved.state.departments.map((item) => ({ id: item.id, parentId: item.parentId, name: item.name }))).toEqual(before)
    expect(saved.state.workplaces.find((item) => item.id === seatId)?.departmentId).toBe(childId)
    const stale = saveOrgSchemeLayout(saved.state, first.token, {
      organizationId: first.organizationId,
      expectedRevision: 0,
      positions: [{ kind: 'department', id: rootId, x: 1, y: 1 }],
    })
    expect((stale.body as { code: string }).code).toBe('stale_write')
    expect(stale.state.orgSchemeLayouts?.find((item) => item.organizationId === first.organizationId)?.revision).toBe(1)
    const second = createOrganization(saved.state, 1, {
      fullName: 'Южная',
      shortName: 'Юг',
      address: 'Речная, 2',
      kind: 'laboratory',
    })
    if (!('organization' in second)) throw new Error('second')
    const other = readOrgStructure(second.state, first.token, second.organization.id)
    expect((other.body as { schemeLayout: { positions: unknown[] } }).schemeLayout.positions).toEqual([])
    const user: MockUser = {
      id: 41,
      email: 'reader@lab.test',
      name: 'Нина',
      patronymic: '',
      surname: 'Читатель',
      position: 'Сотрудник',
      legacyRole: 'member',
      status: 'active',
    }
    const readRole = {
      id: 'role-scheme-reader',
      displayName: 'Только просмотр схемы',
      description: '',
      grantIds: ['g-org-structure-read'],
      delegationGrantIds: [],
      ownerScope: { type: 'organization' as const, organizationId: first.organizationId, corporationId: saved.state.corporation.id },
    }
    const limited: MockState = {
      ...saved.state,
      users: [...saved.state.users, user],
      roles: [...saved.state.roles, readRole],
      assignments: [...saved.state.assignments, {
        id: 'assign-scheme-reader',
        userId: 41,
        roleId: readRole.id,
        scope: readRole.ownerScope,
      }],
      memberships: [...saved.state.memberships, { id: 'mem-41', userId: 41, organizationId: first.organizationId, kind: 'laboratory' }],
    }
    const session = tokenFor(limited, 41)
    const readable = readOrgStructure(session.state, session.token, first.organizationId)
    expect(readable.status).toBe(200)
    expect((readable.body as { permissions: { configure: boolean } }).permissions.configure).toBe(false)
    const denied = saveOrgSchemeLayout(session.state, session.token, {
      organizationId: first.organizationId,
      expectedRevision: 1,
      positions: [{ kind: 'department', id: rootId, x: 9, y: 9 }],
    })
    expect(denied.status).toBe(403)
    expect(denied.state.orgSchemeLayouts?.find((item) => item.organizationId === first.organizationId)?.positions.find((item) => item.id === rootId)?.x).toBe(40)
  })
})
