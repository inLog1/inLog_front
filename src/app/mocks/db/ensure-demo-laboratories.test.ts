import { describe, expect, it } from 'vitest'
import { loginWithPassword } from '../auth/flow'
import { effectiveGrants } from '../../../entities/access/model/grants'
import { toSnapshot } from '../auth/flow'
import { PERSONAL_MOCK_NAMESPACE } from '../../../shared/config/mock-scenario'
import { MOCK_SCHEMA_VERSION, PUBLIC_FIXTURE_PASSWORD } from './constants'
import { createEmptyInstallation } from './empty-installation'
import { migrateMockDocument } from './migrate'
import { ntcTmkClosedConstructorGrantIds, ntcTmkGrantIds } from './ntc-tmk-seed'
import { createSeed } from './seed'
import { skoltechClosedConstructorGrantIds } from './skoltech-seed'
import type { MockState } from './types'

const DEMO_EMAILS = [
  'skoltech.admin@example.test',
  'skoltech.lab@example.test',
  'ntc.tmk.admin@example.test',
  'ntc.tmk.lab@example.test',
] as const

function withoutDemoLaboratories(seed: MockState): MockState {
  const demoUsers = seed.users.filter((user) => DEMO_EMAILS.includes(user.email as typeof DEMO_EMAILS[number]))
  const demoUserIds = new Set(demoUsers.map((user) => user.id))
  const demoOrgs = new Set([401, 402])
  const demoProjects = new Set([1301, 1302])
  return {
    ...seed,
    schemaVersion: 23,
    users: seed.users.filter((user) => !demoUserIds.has(user.id)),
    identities: seed.identities.filter((item) => item.userId == null || !demoUserIds.has(item.userId)),
    organizations: seed.organizations.filter((item) => !demoOrgs.has(item.id)),
    projects: seed.projects.filter((item) => !demoProjects.has(item.id)),
    memberships: seed.memberships.filter((item) => !demoOrgs.has(item.organizationId)),
    roles: seed.roles.filter((role) => role.id !== 'role-skoltech-lab' && role.id !== 'role-ntc-tmk-lab'),
    assignments: seed.assignments.filter((item) => !demoUserIds.has(item.userId)),
    tasks: seed.tasks.filter((task) => !demoProjects.has(task.projectId)),
    taskStatuses: seed.taskStatuses.filter((item) => !demoProjects.has(item.projectId)),
    taskTags: seed.taskTags.filter((item) => !demoProjects.has(item.projectId)),
    constructorNodes: seed.constructorNodes.filter((item) => !demoOrgs.has(item.organizationId)),
    constructorTabs: seed.constructorTabs.filter((item) => !demoOrgs.has(item.organizationId)),
    constructorFields: seed.constructorFields.filter((item) => !demoOrgs.has(item.organizationId)),
    constructorRecords: seed.constructorRecords.filter((item) => !demoOrgs.has(item.organizationId)),
    constructorSetups: seed.constructorSetups?.filter((item) => !demoOrgs.has(item.organizationId)),
    employees: seed.employees.filter((item) => !demoOrgs.has(item.organizationId)),
    departments: seed.departments.filter((item) => !demoOrgs.has(item.organizationId)),
    workplaces: seed.workplaces.filter((item) => !demoOrgs.has(item.organizationId)),
    organizationWorkspaces: seed.organizationWorkspaces.filter((item) => !demoOrgs.has(item.organizationId)),
    samples: seed.samples?.filter((item) => !demoOrgs.has(item.organizationId)),
    requests: seed.requests?.filter((item) => !demoOrgs.has(item.executorOrganizationId) && !demoOrgs.has(item.customerOrganizationId)),
    labRequests: seed.labRequests?.filter((item) => !demoOrgs.has(item.organizationId)),
    sessions: [{ id: 'session-owner', userId: 1, accessToken: 'mock.1.keep', refreshToken: 'mock.refresh.1.keep' }],
  }
}

describe('saved demonstration laboratories', () => {
  it('adds the missing Skoltech and NTC TMK accounts to a document stored before they existed', () => {
    const stored = withoutDemoLaboratories(createSeed())
    expect(stored.users.map((user) => user.email)).not.toEqual(expect.arrayContaining([...DEMO_EMAILS]))
    expect(loginWithPassword(stored, 'skoltech.admin@example.test', PUBLIC_FIXTURE_PASSWORD).status).toBe(401)

    const migrated = migrateMockDocument(stored)
    expect(migrated?.changed).toBe(true)
    expect(migrated?.state.schemaVersion).toBe(MOCK_SCHEMA_VERSION)
    expect(migrated?.state.sessions).toEqual(stored.sessions)
    for (const email of DEMO_EMAILS) {
      const login = loginWithPassword(migrated!.state, email, PUBLIC_FIXTURE_PASSWORD)
      expect(login.status).toBe(200)
      const user = migrated!.state.users.find((item) => item.email === email)
      expect(user?.fixturePassword).toBe(true)
      const grants = effectiveGrants(toSnapshot(login.state), user!.id)
      expect(grants.some((grant) => grant.resource === 'constructor.schema' && grant.action === 'read')).toBe(true)
      expect(grants.some((grant) => grant.resource.startsWith('constructor.') && grant.action !== 'read')).toBe(false)
      expect(grants.some((grant) => grant.resource === 'tasks')).toBe(true)
    }
    expect(migrated?.state.organizations.some((item) => item.id === 401)).toBe(true)
    expect(migrated?.state.organizations.some((item) => item.id === 402)).toBe(true)

    const again = migrateMockDocument(migrated!.state)
    expect(again?.changed).toBe(false)
    expect(again?.state.users.filter((user) => DEMO_EMAILS.includes(user.email as typeof DEMO_EMAILS[number]))).toHaveLength(4)
  })

  it('does not add those laboratories to a personal installation', () => {
    const personal = {
      ...createEmptyInstallation(PERSONAL_MOCK_NAMESPACE),
      schemaVersion: 23,
      installationPhase: 'ready' as const,
      users: [{
        id: 1,
        email: 'owner@example.test',
        name: 'Алина',
        patronymic: 'Сергеевна',
        surname: 'Власова',
        position: 'Владелец',
        legacyRole: 'member' as const,
        status: 'active' as const,
        fixturePassword: true,
      }],
    }
    const migrated = migrateMockDocument(personal)
    expect(migrated?.state.users.some((user) => user.email === 'skoltech.admin@example.test')).toBe(false)
    expect(migrated?.state.organizations.some((item) => item.id === 401)).toBe(false)
  })

  it('keeps a colliding stored user id and still lets the demonstration accounts sign in', () => {
    const stored = withoutDemoLaboratories(createSeed())
    stored.users = [
      ...stored.users,
      {
        id: 10,
        email: 'registered.person@example.test',
        name: 'Иван',
        patronymic: '',
        surname: 'Тестов',
        position: 'Сотрудник',
        legacyRole: 'member',
        status: 'active',
        fixturePassword: false,
      },
    ]
    const migrated = migrateMockDocument(stored)
    expect(migrated?.state.users.find((user) => user.email === 'registered.person@example.test')?.id).toBe(10)
    const skoltech = migrated?.state.users.find((user) => user.email === 'skoltech.admin@example.test')
    expect(skoltech?.id).not.toBe(10)
    expect(loginWithPassword(migrated!.state, 'skoltech.admin@example.test', PUBLIC_FIXTURE_PASSWORD).status).toBe(200)
    expect(loginWithPassword(migrated!.state, 'ntc.tmk.lab@example.test', PUBLIC_FIXTURE_PASSWORD).status).toBe(200)
  })

  it('gives saved demonstration roles constructor read and the matching templates', () => {
    const seed = createSeed()
    const stored = {
      ...seed,
      schemaVersion: 24,
      roles: seed.roles.map((role) => {
        if (role.id === 'role-skoltech-lab') return { ...role, grantIds: skoltechClosedConstructorGrantIds() }
        if (role.id === 'role-ntc-tmk-lab') return { ...role, grantIds: ntcTmkClosedConstructorGrantIds() }
        return role
      }),
      constructorSetups: (seed.constructorSetups ?? []).map((item) => {
        if (item.organizationId === 401) return { ...item, templateId: 'steel-pipe-production' }
        if (item.organizationId === 402) return { ...item, templateId: 'oil-gas-core-lab' }
        return item
      }),
    }
    const migrated = migrateMockDocument(stored)
    expect(migrated?.changed).toBe(true)
    expect(migrated?.state.roles.find((role) => role.id === 'role-skoltech-lab')?.grantIds).toEqual(expect.arrayContaining([
      'g-constructor-schema-read',
      'g-constructor-records-read',
    ]))
    expect(migrated?.state.roles.find((role) => role.id === 'role-ntc-tmk-lab')?.grantIds.some((id) => id.includes('constructor') && !id.endsWith('-read'))).toBe(false)
    expect(migrated?.state.constructorSetups?.some((item) => item.organizationId === 401 && item.templateId === 'oil-gas-core-lab')).toBe(true)
    expect(migrated?.state.constructorSetups?.some((item) => item.organizationId === 402 && item.templateId === 'steel-pipe-production')).toBe(true)
    expect(migrated?.state.constructorNodes.some((node) => node.organizationId === 401 && node.nameRu === 'Месторождение')).toBe(true)
    expect(migrated?.state.constructorNodes.some((node) => node.organizationId === 402 && node.nameRu === 'Завод-заказчик')).toBe(true)
  })

  it('realigns a version-25 document that still has the previous demonstration templates', () => {
    const seed = createSeed()
    const stored = {
      ...seed,
      schemaVersion: 25,
      roles: seed.roles.map((role) => {
        if (role.id === 'role-skoltech-lab') return { ...role, grantIds: skoltechClosedConstructorGrantIds() }
        if (role.id === 'role-ntc-tmk-lab') {
          return { ...role, grantIds: [...ntcTmkGrantIds(), 'g-constructor-schema-update'] }
        }
        return role
      }),
      constructorSetups: (seed.constructorSetups ?? []).map((item) => {
        if (item.organizationId === 401) return { ...item, templateId: 'steel-pipe-production' }
        if (item.organizationId === 402) return { ...item, templateId: 'oil-gas-core-lab' }
        return item
      }),
      constructorNodes: seed.constructorNodes.map((node) => {
        if (node.organizationId === 401 && node.nameRu === 'Месторождение') return { ...node, nameRu: 'Завод-заказчик' }
        if (node.organizationId === 402 && node.nameRu === 'Завод-заказчик') return { ...node, nameRu: 'Месторождение' }
        return node
      }),
    }
    const migrated = migrateMockDocument(stored)
    expect(migrated?.changed).toBe(true)
    expect(migrated?.state.schemaVersion).toBe(MOCK_SCHEMA_VERSION)
    expect(migrated?.state.roles.find((role) => role.id === 'role-skoltech-lab')?.grantIds).toEqual(expect.arrayContaining([
      'g-constructor-schema-read',
      'g-constructor-records-read',
    ]))
    expect(migrated?.state.roles.find((role) => role.id === 'role-ntc-tmk-lab')?.grantIds).not.toContain('g-constructor-schema-update')
    expect(migrated?.state.constructorNodes.some((node) => node.organizationId === 401 && node.nameRu === 'Месторождение')).toBe(true)
    expect(migrated?.state.constructorNodes.some((node) => node.organizationId === 402 && node.nameRu === 'Завод-заказчик')).toBe(true)
  })
})
