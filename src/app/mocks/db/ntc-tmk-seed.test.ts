import { describe, expect, it } from 'vitest'
import { loginWithPassword } from '../auth/flow'
import { listNodes, createNode, createRecord } from '../constructor/service'
import { applyConstructorTemplate, listConstructorTemplates } from '../constructor/templates'
import { readLabWorkspace } from '../requests/lab-requests'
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
  it('adds the metallurgy laboratory, two accounts and working data with constructor read', () => {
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
    expect(ntcTmkGrantIds()).toEqual(expect.arrayContaining([
      'g-constructor-schema-read',
      'g-constructor-records-read',
    ]))
    expect(ntcTmkGrantIds().some((id) => id.includes('constructor') && !id.endsWith('-read'))).toBe(false)
    expect(seed.roles.find((role) => role.id === 'role-ntc-tmk-lab')?.ownerScope).toEqual({
      type: 'organization',
      organizationId: NTC_TMK_ORGANIZATION_ID,
      corporationId: 1,
    })
    expect(seed.constructorSetups?.some((item) => item.organizationId === NTC_TMK_ORGANIZATION_ID && item.templateId === 'steel-pipe-production')).toBe(true)
    expect(seed.samples?.filter((item) => item.organizationId === NTC_TMK_ORGANIZATION_ID).length).toBeGreaterThan(1)
    expect(seed.labRequests?.filter((item) => item.organizationId === NTC_TMK_ORGANIZATION_ID).length).toBeGreaterThan(1)
    expect(seed.employees?.filter((item) => item.organizationId === NTC_TMK_ORGANIZATION_ID).length).toBeGreaterThan(2)
    expect(seed.tasks.some((task) => task.projectId === 1302)).toBe(true)
    expect(NTC_TMK_ORGANIZATION_ID).toBe(402)
    expect(seed.sessions).toEqual([])
  })

  it('lets both NTC TMK accounts open the constructor for reading and keeps writes closed', () => {
    for (const email of ['ntc.tmk.admin@example.test', 'ntc.tmk.lab@example.test']) {
      const session = signedIn(email)
      const userId = email.startsWith('ntc.tmk.admin') ? NTC_TMK_ADMIN_USER_ID : NTC_TMK_LAB_USER_ID
      const grants = effectiveGrants(toSnapshot(session.state), userId)
      expect(grants.some((grant) => grant.resource === 'constructor.schema' && grant.action === 'read')).toBe(true)
      expect(grants.some((grant) => grant.resource === 'constructor.records' && grant.action === 'read')).toBe(true)
      expect(grants.some((grant) => grant.resource.startsWith('constructor.') && grant.action !== 'read')).toBe(false)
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
      expect(visible).toEqual(expect.arrayContaining(['tasks', 'requests', 'samples', 'reports', 'constructor', 'organizations-settings', 'access']))
      expect(sectionAccess(APP_SECTIONS.find((item) => item.id === 'constructor')!, input)).toBe('allowed')
      expect(listNodes(session.state, session.token, NTC_TMK_ORGANIZATION_ID).status).toBe(200)
      expect(createNode(session.state, session.token, NTC_TMK_ORGANIZATION_ID, { organization: NTC_TMK_ORGANIZATION_ID, name_en: 'X', name_ru: 'Х', parent: 0 }).status).toBe(403)
      const nodeId = session.state.constructorNodes.find((item) => item.organizationId === NTC_TMK_ORGANIZATION_ID)?.id
      expect(createRecord(session.state, session.token, NTC_TMK_ORGANIZATION_ID, { group: nodeId, data: {} }).status).toBe(403)
      const listed = listConstructorTemplates(session.state, session.token, NTC_TMK_ORGANIZATION_ID)
      expect(listed.status).toBe(200)
      expect((listed.body as { templates: { id: string; title: string }[] }).templates).toEqual([
        expect.objectContaining({ id: 'steel-pipe-production', title: 'Трубное производство' }),
      ])
      expect(readLabWorkspace(session.state, session.token, NTC_TMK_ORGANIZATION_ID).status).toBe(200)
      expect(listSamples(session.state, session.token, NTC_TMK_ORGANIZATION_ID).status).toBe(200)
    }
  })

  it('keeps only the pipe production template available for NTC TMK', () => {
    const owner = signedIn('owner@example.test')
    const listed = listConstructorTemplates(owner.state, owner.token, NTC_TMK_ORGANIZATION_ID)
    expect((listed.body as { templates: { id: string }[] }).templates.map((item) => item.id)).toEqual(['steel-pipe-production'])
    expect(applyConstructorTemplate(owner.state, owner.token, NTC_TMK_ORGANIZATION_ID, 'oil-gas-core-lab', { replace: true }).status).toBe(404)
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
