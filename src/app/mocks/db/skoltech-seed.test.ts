import { describe, expect, it } from 'vitest'
import { loginWithPassword } from '../auth/flow'
import { listNodes, createNode, createRecord } from '../constructor/service'
import { applyConstructorTemplate, listConstructorTemplates } from '../constructor/templates'
import { listRequests } from '../requests/service'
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
  it('adds the core laboratory, two accounts and working data with constructor read', () => {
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
    expect(skoltechGrantIds()).toEqual(expect.arrayContaining([
      'g-constructor-schema-read',
      'g-constructor-records-read',
    ]))
    expect(skoltechGrantIds().some((id) => id.includes('constructor') && !id.endsWith('-read'))).toBe(false)
    expect(seed.roles.find((role) => role.id === 'role-skoltech-lab')?.ownerScope).toEqual({
      type: 'organization',
      organizationId: SKOLTECH_ORGANIZATION_ID,
      corporationId: 1,
    })
    expect(seed.constructorSetups?.some((item) => item.organizationId === SKOLTECH_ORGANIZATION_ID && item.templateId === 'oil-gas-core-lab')).toBe(true)
    expect(seed.samples?.filter((item) => item.organizationId === SKOLTECH_ORGANIZATION_ID).length).toBeGreaterThan(1)
    expect(seed.requests?.filter((item) => item.executorOrganizationId === SKOLTECH_ORGANIZATION_ID).length).toBeGreaterThan(1)
    expect(seed.employees?.filter((item) => item.organizationId === SKOLTECH_ORGANIZATION_ID).length).toBeGreaterThan(2)
    expect(seed.tasks.some((task) => task.projectId === 1301)).toBe(true)
    expect(SKOLTECH_ORGANIZATION_ID).toBe(401)
    expect(seed.sessions).toEqual([])
  })

  it('lets both Skoltech accounts open the constructor for reading and keeps writes closed', () => {
    for (const email of ['skoltech.admin@example.test', 'skoltech.lab@example.test']) {
      const session = signedIn(email)
      const userId = email.startsWith('skoltech.admin') ? SKOLTECH_ADMIN_USER_ID : SKOLTECH_LAB_USER_ID
      const grants = effectiveGrants(toSnapshot(session.state), userId)
      expect(grants.some((grant) => grant.resource === 'constructor.schema' && grant.action === 'read')).toBe(true)
      expect(grants.some((grant) => grant.resource === 'constructor.records' && grant.action === 'read')).toBe(true)
      expect(grants.some((grant) => grant.resource.startsWith('constructor.') && grant.action !== 'read')).toBe(false)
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
      expect(visible).toEqual(expect.arrayContaining(['tasks', 'requests', 'samples', 'reports', 'constructor', 'organizations-settings', 'access']))
      expect(sectionAccess(APP_SECTIONS.find((item) => item.id === 'constructor')!, input)).toBe('allowed')
      expect(listNodes(session.state, session.token, SKOLTECH_ORGANIZATION_ID).status).toBe(200)
      expect(createNode(session.state, session.token, SKOLTECH_ORGANIZATION_ID, { organization: SKOLTECH_ORGANIZATION_ID, name_en: 'X', name_ru: 'Х', parent: 0 }).status).toBe(403)
      const nodeId = session.state.constructorNodes.find((item) => item.organizationId === SKOLTECH_ORGANIZATION_ID)?.id
      expect(createRecord(session.state, session.token, SKOLTECH_ORGANIZATION_ID, { group: nodeId, data: {} }).status).toBe(403)
      const listed = listConstructorTemplates(session.state, session.token, SKOLTECH_ORGANIZATION_ID)
      expect(listed.status).toBe(200)
      expect((listed.body as { templates: { id: string; title: string }[] }).templates).toEqual([
        expect.objectContaining({ id: 'oil-gas-core-lab', title: 'Лаборатория кернохранилища' }),
      ])
      expect(listRequests(session.state, session.token, SKOLTECH_ORGANIZATION_ID).status).toBe(200)
      expect(listSamples(session.state, session.token, SKOLTECH_ORGANIZATION_ID).status).toBe(200)
    }
  })

  it('keeps only the core laboratory template available for Skoltech', () => {
    const owner = signedIn('owner@example.test')
    const listed = listConstructorTemplates(owner.state, owner.token, SKOLTECH_ORGANIZATION_ID)
    expect((listed.body as { templates: { id: string }[] }).templates.map((item) => item.id)).toEqual(['oil-gas-core-lab'])
    expect(applyConstructorTemplate(owner.state, owner.token, SKOLTECH_ORGANIZATION_ID, 'steel-pipe-production', { replace: true }).status).toBe(404)
    expect(applyConstructorTemplate(owner.state, owner.token, 101, 'steel-pipe-production').status).toBe(201)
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
