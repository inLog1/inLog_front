import { describe, expect, it } from 'vitest'
import { loginWithPassword } from '../auth/flow'
import { listNodes, createNode } from '../constructor/service'
import { listRequests } from '../requests/service'
import { listSamples } from '../samples/service'
import { APP_SECTIONS, sectionAccess, visibleNavigation } from '../../navigation/catalog'
import { effectiveGrants } from '../../../entities/access/model/grants'
import { toSnapshot } from '../auth/flow'
import { PUBLIC_FIXTURE_PASSWORD } from './constants'
import { migrateMockDocument } from './migrate'
import { createSeed } from './seed'
import { NTC_TMK_ADMIN_USER_ID, NTC_TMK_LAB_USER_ID, NTC_TMK_ORGANIZATION_ID, ntcTmkGrantIds } from './ntc-tmk-seed'

function signedIn(email: string) {
  const login = loginWithPassword(createSeed(), email, PUBLIC_FIXTURE_PASSWORD)
  expect(login.status).toBe(200)
  return { state: login.state, token: (login.body as { access_token: string }).access_token }
}

describe('NTC TMK demonstration seed', () => {
  it('adds the oil laboratory, two accounts and working data without constructor grants', () => {
    const seed = createSeed()
    const organization = seed.organizations.find((item) => item.id === NTC_TMK_ORGANIZATION_ID)
    expect(organization?.fullName).toBe('НТЦ ТМК')
    expect(seed.users.map((user) => user.email)).toEqual(expect.arrayContaining([
      'ntc.tmk.admin@example.test',
      'ntc.tmk.lab@example.test',
    ]))
    expect(seed.users.find((user) => user.email === 'ntc.tmk.admin@example.test')).toMatchObject({
      name: 'Радмир',
      surname: 'Мухамеджанов',
    })
    expect(ntcTmkGrantIds().some((id) => id.includes('constructor'))).toBe(false)
    expect(seed.roles.find((role) => role.id === 'role-ntc-tmk-lab')?.ownerScope).toEqual({
      type: 'organization',
      organizationId: NTC_TMK_ORGANIZATION_ID,
      corporationId: 1,
    })
    expect(seed.constructorSetups?.some((item) => item.organizationId === NTC_TMK_ORGANIZATION_ID && item.templateId === 'oil-gas-core-lab')).toBe(true)
    expect(seed.samples?.filter((item) => item.organizationId === NTC_TMK_ORGANIZATION_ID).length).toBeGreaterThan(1)
    expect(seed.requests?.filter((item) => item.executorOrganizationId === NTC_TMK_ORGANIZATION_ID).length).toBeGreaterThan(1)
    expect(seed.employees?.filter((item) => item.organizationId === NTC_TMK_ORGANIZATION_ID).length).toBeGreaterThan(2)
    expect(seed.tasks.some((task) => task.projectId === 1302)).toBe(true)
    expect(NTC_TMK_ORGANIZATION_ID).toBe(402)
    expect(seed.sessions).toEqual([])
  })

  it('lets both NTC TMK accounts open working sections and keeps the constructor closed', () => {
    for (const email of ['ntc.tmk.admin@example.test', 'ntc.tmk.lab@example.test']) {
      const session = signedIn(email)
      const userId = email.startsWith('ntc.tmk.admin') ? NTC_TMK_ADMIN_USER_ID : NTC_TMK_LAB_USER_ID
      const grants = effectiveGrants(toSnapshot(session.state), userId)
      expect(grants.some((grant) => grant.resource.startsWith('constructor.'))).toBe(false)
      const input = {
        enforceGrants: true,
        grantsPending: false,
        grants,
        systemCapabilities: [] as const,
        organizationId: NTC_TMK_ORGANIZATION_ID,
        projectId: 1302,
        hasOrganizations: true,
      }
      const visible = visibleNavigation(input).map((item) => item.id)
      expect(visible).toEqual(expect.arrayContaining(['tasks', 'requests', 'samples', 'reports', 'organizations-settings', 'access']))
      expect(visible).not.toContain('constructor')
      expect(sectionAccess(APP_SECTIONS.find((item) => item.id === 'constructor')!, input)).toBe('unavailable')
      expect(listNodes(session.state, session.token, NTC_TMK_ORGANIZATION_ID).status).toBe(200)
      expect(createNode(session.state, session.token, NTC_TMK_ORGANIZATION_ID, { organization: NTC_TMK_ORGANIZATION_ID, name_en: 'X', name_ru: 'Х', parent: 0 }).status).toBe(403)
      expect(listRequests(session.state, session.token, NTC_TMK_ORGANIZATION_ID).status).toBe(200)
      expect(listSamples(session.state, session.token, NTC_TMK_ORGANIZATION_ID).status).toBe(200)
    }
  })

  it('renames the stored NTC TMK head that still has the previous name', () => {
    const seed = createSeed()
    const stored = {
      ...seed,
      users: seed.users.map((user) => (
        user.email === 'ntc.tmk.admin@example.test'
          ? { ...user, name: 'Анна', patronymic: 'Павловна', surname: 'Беляева' }
          : user
      )),
    }
    const migrated = migrateMockDocument(stored)
    expect(migrated?.changed).toBe(true)
    expect(migrated?.state.users.find((user) => user.email === 'ntc.tmk.admin@example.test')).toMatchObject({
      name: 'Радмир',
      patronymic: '',
      surname: 'Мухамеджанов',
    })
  })
})
