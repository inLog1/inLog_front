import { describe, expect, it } from 'vitest'
import { loginWithPassword } from '../auth/flow'
import { listNodes, createNode } from '../constructor/service'
import { readLabWorkspace } from '../requests/lab-requests'
import { listSamples } from '../samples/service'
import { APP_SECTIONS, sectionAccess, visibleNavigation } from '../../navigation/catalog'
import { effectiveGrants } from '../../../entities/access/model/grants'
import { toSnapshot } from '../auth/flow'
import { PUBLIC_FIXTURE_PASSWORD } from './constants'
import { migrateMockDocument } from './migrate'
import { createSeed } from './seed'
import { SKOLTECH_ADMIN_USER_ID, SKOLTECH_LAB_USER_ID, SKOLTECH_ORGANIZATION_ID, skoltechGrantIds } from './skoltech-seed'

function signedIn(email: string) {
  const login = loginWithPassword(createSeed(), email, PUBLIC_FIXTURE_PASSWORD)
  expect(login.status).toBe(200)
  return { state: login.state, token: (login.body as { access_token: string }).access_token }
}

describe('Skoltech demonstration seed', () => {
  it('adds the laboratory, two accounts and working data without constructor grants', () => {
    const seed = createSeed()
    const organization = seed.organizations.find((item) => item.id === SKOLTECH_ORGANIZATION_ID)
    expect(organization?.fullName).toBe('Сколтех')
    expect(seed.users.map((user) => user.email)).toEqual(expect.arrayContaining([
      'skoltech.admin@example.test',
      'skoltech.lab@example.test',
    ]))
    expect(seed.users.find((user) => user.email === 'skoltech.admin@example.test')).toMatchObject({
      name: 'Павел',
      surname: 'Гришин',
    })
    expect(seed.users.find((user) => user.email === 'skoltech.lab@example.test')).toMatchObject({
      name: 'Александр',
      surname: 'Борисов',
    })
    expect(skoltechGrantIds().some((id) => id.includes('constructor'))).toBe(false)
    expect(seed.roles.find((role) => role.id === 'role-skoltech-lab')?.ownerScope).toEqual({
      type: 'organization',
      organizationId: SKOLTECH_ORGANIZATION_ID,
      corporationId: 1,
    })
    expect(seed.constructorSetups?.some((item) => item.organizationId === SKOLTECH_ORGANIZATION_ID && item.templateId === 'steel-pipe-production')).toBe(true)
    expect(seed.samples?.filter((item) => item.organizationId === SKOLTECH_ORGANIZATION_ID).length).toBeGreaterThan(1)
    expect(seed.labRequests?.filter((item) => item.organizationId === SKOLTECH_ORGANIZATION_ID).length).toBeGreaterThan(1)
    expect(seed.employees?.filter((item) => item.organizationId === SKOLTECH_ORGANIZATION_ID).length).toBeGreaterThan(2)
    expect(seed.tasks.some((task) => task.projectId === 1301)).toBe(true)
    expect(SKOLTECH_ORGANIZATION_ID).toBe(401)
    expect(seed.sessions).toEqual([])
  })

  it('lets both Skoltech accounts open working sections and keeps the constructor closed', () => {
    for (const email of ['skoltech.admin@example.test', 'skoltech.lab@example.test']) {
      const session = signedIn(email)
      const userId = email.startsWith('skoltech.admin') ? SKOLTECH_ADMIN_USER_ID : SKOLTECH_LAB_USER_ID
      const grants = effectiveGrants(toSnapshot(session.state), userId)
      expect(grants.some((grant) => grant.resource.startsWith('constructor.'))).toBe(false)
      const input = {
        enforceGrants: true,
        grantsPending: false,
        grants,
        systemCapabilities: [] as const,
        organizationId: SKOLTECH_ORGANIZATION_ID,
        projectId: 1301,
        hasOrganizations: true,
      }
      const visible = visibleNavigation(input).map((item) => item.id)
      expect(visible).toEqual(expect.arrayContaining(['tasks', 'requests', 'samples', 'reports', 'organizations-settings', 'access']))
      expect(visible).not.toContain('constructor')
      expect(sectionAccess(APP_SECTIONS.find((item) => item.id === 'constructor')!, input)).toBe('unavailable')
      expect(listNodes(session.state, session.token, SKOLTECH_ORGANIZATION_ID).status).toBe(200)
      expect(createNode(session.state, session.token, SKOLTECH_ORGANIZATION_ID, { organization: SKOLTECH_ORGANIZATION_ID, name_en: 'X', name_ru: 'Х', parent: 0 }).status).toBe(403)
      expect(readLabWorkspace(session.state, session.token, SKOLTECH_ORGANIZATION_ID).status).toBe(200)
      expect(listSamples(session.state, session.token, SKOLTECH_ORGANIZATION_ID).status).toBe(200)
    }
  })

  it('renames stored Skoltech fixture people that still have the previous names', () => {
    const seed = createSeed()
    const stored = {
      ...seed,
      users: seed.users.map((user) => {
        if (user.email === 'skoltech.admin@example.test') {
          return { ...user, name: 'Марина', patronymic: 'Олеговна', surname: 'Савельева' }
        }
        if (user.email === 'skoltech.lab@example.test') {
          return { ...user, name: 'Дмитрий', patronymic: 'Андреевич', surname: 'Котов' }
        }
        return user
      }),
    }
    const migrated = migrateMockDocument(stored)
    expect(migrated?.changed).toBe(true)
    expect(migrated?.state.users.find((user) => user.email === 'skoltech.admin@example.test')).toMatchObject({
      name: 'Павел',
      patronymic: '',
      surname: 'Гришин',
    })
    expect(migrated?.state.users.find((user) => user.email === 'skoltech.lab@example.test')).toMatchObject({
      name: 'Александр',
      patronymic: '',
      surname: 'Борисов',
    })
  })
})
