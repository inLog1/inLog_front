import { describe, expect, it } from 'vitest'
import { can } from '../../../entities/access/model/grants'
import { createAssignment, revokeAssignment } from '../access/service'
import { listConstructorTemplates } from '../constructor/templates'
import { createSeed } from '../db/seed'
import { PUBLIC_FIXTURE_PASSWORD } from '../db/constants'
import type { MockState } from '../db/types'
import {
  accessFor,
  canReadOrganization,
  listOrganizations,
  listProjects,
  loginWithLocalDigest,
  loginWithPassword,
  logoutToken,
  readOrganization,
  readProject,
  toSnapshot,
} from './flow'
import { createSalt, digestPassword } from './password'
import { registerLocalUser } from './registration'

const secret = 'Secret123'
const org = (organizationId: number) => ({ type: 'organization' as const, organizationId, corporationId: 1 })

async function registered() {
  const salt = createSalt()
  const hash = await digestPassword(secret, salt)
  const state = registerLocalUser(createSeed(), {
    givenName: 'Анна',
    surname: 'Иванова',
    email: 'anna@example.test',
    salt,
    hash,
  })
  const user = state.users.find((item) => item.email === 'anna@example.test')
  if (!user) throw new Error('missing user')
  return { state, user, salt, hash }
}

function tokenOf(state: MockState, email: string, password = PUBLIC_FIXTURE_PASSWORD) {
  const login = loginWithPassword(state, email, password)
  return { state: login.state, token: login.state.sessions.at(-1)?.accessToken ?? '', status: login.status }
}

function names(body: unknown): string {
  return JSON.stringify(body)
}

describe('new mock users stay outside seeded organizations', () => {
  it('opens an empty workspace and refuses another organization by id', async () => {
    const { state, user, salt, hash } = await registered()
    const signedIn = loginWithLocalDigest(state, user.email, hash, salt)
    const token = signedIn.state.sessions.at(-1)?.accessToken ?? ''
    expect(signedIn.status).toBe(200)
    expect(accessFor(signedIn.state, user).accessState).toBe('pending')
    expect(listOrganizations(signedIn.state, token).body).toEqual([])
    expect(listProjects(signedIn.state, token, null).body).toEqual([])
    expect(readOrganization(signedIn.state, token, 101).status).toBe(403)
    expect(readProject(signedIn.state, token, 1001).status).toBe(403)
    expect(listProjects(signedIn.state, token, 101).status).toBe(403)
    expect(listConstructorTemplates(signedIn.state, token, 101).status).toBe(403)
    const leaked = names([
      listOrganizations(signedIn.state, token).body,
      readOrganization(signedIn.state, token, 101).body,
      listConstructorTemplates(signedIn.state, token, 101).body,
    ])
    expect(leaked).not.toContain('Лаборатория')
    expect(leaked).not.toContain('oil-gas-core-lab')
  })

  it('does not open organization data from a membership that has no role', async () => {
    const { state, user, salt, hash } = await registered()
    const joined: MockState = {
      ...state,
      memberships: [...state.memberships, { id: 'mem-anna-101', userId: user.id, organizationId: 101, kind: 'laboratory' }],
    }
    const signedIn = loginWithLocalDigest(joined, user.email, hash, salt)
    const token = signedIn.state.sessions.at(-1)?.accessToken ?? ''
    expect(joined.assignments.some((item) => item.userId === user.id)).toBe(false)
    expect(canReadOrganization(joined, user.id, 101)).toBe(false)
    expect(listOrganizations(signedIn.state, token).body).toEqual([])
    expect(readOrganization(signedIn.state, token, 101).status).toBe(403)
    expect(listConstructorTemplates(signedIn.state, token, 101).status).toBe(403)
  })

  it('opens only the assigned organization and the grants of that role', async () => {
    const { state, user, salt, hash } = await registered()
    const owner = tokenOf(state, 'owner@example.test')
    const assigned = createAssignment(owner.state, owner.token, {
      userId: user.id,
      roleId: 'role-employee',
      scope: org(101),
    })
    expect(assigned.status).toBe(201)
    const signedIn = loginWithLocalDigest(assigned.state, user.email, hash, salt)
    const token = signedIn.state.sessions.at(-1)?.accessToken ?? ''
    const snapshot = toSnapshot(assigned.state)
    expect(names(listOrganizations(signedIn.state, token).body)).toContain('Лаборатория А')
    expect(names(listOrganizations(signedIn.state, token).body)).not.toContain('Лаборатория Б')
    expect(names(listProjects(signedIn.state, token, 101).body)).toContain('Проект А-1')
    expect(listProjects(signedIn.state, token, 102).status).toBe(403)
    expect(can(snapshot, user.id, 'tasks', 'read', { type: 'project', projectId: 1001, organizationId: 101, corporationId: 1 })).toBe(true)
    expect(can(snapshot, user.id, 'constructor.schema', 'read', org(101))).toBe(false)
    expect(listConstructorTemplates(signedIn.state, token, 101).status).toBe(403)
    expect(readOrganization(signedIn.state, token, 102).status).toBe(403)
  })

  it('keeps two organizations on the roles assigned in each one', async () => {
    const { state, user, salt, hash } = await registered()
    const owner = tokenOf(state, 'owner@example.test')
    const first = createAssignment(owner.state, owner.token, {
      userId: user.id,
      roleId: 'role-employee',
      scope: org(101),
    })
    const second = createAssignment(first.state, owner.token, {
      userId: user.id,
      roleId: 'role-customer',
      scope: org(201),
    })
    expect(second.status).toBe(201)
    const signedIn = loginWithLocalDigest(second.state, user.email, hash, salt)
    const token = signedIn.state.sessions.at(-1)?.accessToken ?? ''
    const snapshot = toSnapshot(second.state)
    const listed = names(listOrganizations(signedIn.state, token).body)
    expect(listed).toContain('Лаборатория А')
    expect(listed).toContain('Организация-заказчик')
    expect(listed).not.toContain('Лаборатория Б')
    expect(can(snapshot, user.id, 'tasks', 'read', { type: 'project', projectId: 1001, organizationId: 101, corporationId: 1 })).toBe(true)
    expect(can(snapshot, user.id, 'tasks', 'read', { type: 'organization', organizationId: 201, corporationId: 1 })).toBe(false)
    expect(can(snapshot, user.id, 'requests', 'read', org(201))).toBe(true)
    expect(can(snapshot, user.id, 'requests', 'read', org(101))).toBe(false)
    expect(listProjects(signedIn.state, token, 102).status).toBe(403)
    expect(names(listProjects(signedIn.state, token, 101).body)).not.toContain('Проект Б-1')
  })

  it('closes the organization in the same session after the role is revoked', async () => {
    const { state, user, salt, hash } = await registered()
    const owner = tokenOf(state, 'owner@example.test')
    const assigned = createAssignment(owner.state, owner.token, {
      userId: user.id,
      roleId: 'role-constructor-reader',
      scope: org(101),
    })
    const assignmentId = (assigned.body as { assignment: { id: string } }).assignment.id
    const signedIn = loginWithLocalDigest(assigned.state, user.email, hash, salt)
    const token = signedIn.state.sessions.at(-1)?.accessToken ?? ''
    expect(listConstructorTemplates(signedIn.state, token, 101).status).toBe(200)
    expect(names(listConstructorTemplates(signedIn.state, token, 101).body)).toContain('oil-gas-core-lab')
    expect(listConstructorTemplates(signedIn.state, token, 102).status).toBe(403)

    const revoked = revokeAssignment(signedIn.state, owner.token, assignmentId)
    expect(revoked.status).toBe(200)
    expect(revoked.state.users).toEqual(signedIn.state.users)
    expect(revoked.state.organizations).toEqual(signedIn.state.organizations)
    expect(listOrganizations(revoked.state, token).body).toEqual([])
    expect(readOrganization(revoked.state, token, 101).status).toBe(403)
    expect(listConstructorTemplates(revoked.state, token, 101).status).toBe(403)
    expect(names(listConstructorTemplates(revoked.state, token, 101).body)).not.toContain('oil-gas-core-lab')
  })

  it('does not carry the previous account into the next session', async () => {
    const { state, user, salt, hash } = await registered()
    const owner = tokenOf(state, 'owner@example.test')
    expect(names(listOrganizations(owner.state, owner.token).body)).toContain('Лаборатория А')
    const left = logoutToken(owner.state, owner.token)
    expect(listOrganizations(left.state, owner.token).status).toBe(401)

    const fresh = loginWithLocalDigest(left.state, user.email, hash, salt)
    const freshToken = fresh.state.sessions.at(-1)?.accessToken ?? ''
    expect(listOrganizations(fresh.state, freshToken).body).toEqual([])
    expect(readOrganization(fresh.state, freshToken, 101).status).toBe(403)
    expect(accessFor(fresh.state, user).effectiveGrants).toEqual([])

    const returned = tokenOf(fresh.state, 'owner@example.test')
    expect(names(listOrganizations(returned.state, returned.token).body)).toContain('Лаборатория Б')
    expect(listOrganizations(returned.state, freshToken).body).toEqual([])
  })

  it('hides a local template of another organization and marks system and corporate scopes', async () => {
    const seed = createSeed()
    const owner = tokenOf(seed, 'owner@example.test')
    const planted: MockState = {
      ...owner.state,
      constructorTemplates: [
        {
          id: 'ctpl-local-101',
          organizationId: 101,
          system: false,
          visibility: 'local',
          title: 'Локальный А',
          industry: 'Нефть',
          description: 'Только лаборатория А',
          payload: { nodes: [], directories: [] },
          createdAt: '2026-12-10T00:00:00.000Z',
        },
        {
          id: 'ctpl-local-102',
          organizationId: 102,
          system: false,
          visibility: 'local',
          title: 'Локальный Б',
          industry: 'Нефть',
          description: 'Только лаборатория Б',
          payload: { nodes: [], directories: [] },
          createdAt: '2026-12-10T00:00:00.000Z',
        },
        {
          id: 'ctpl-corporate',
          organizationId: 101,
          system: false,
          visibility: 'corporate',
          title: 'Корпоративный',
          industry: 'Нефть',
          description: 'Вся корпорация',
          payload: { nodes: [], directories: [] },
          createdAt: '2026-12-10T00:00:00.000Z',
        },
      ],
    }
    const listed = listConstructorTemplates(planted, owner.token, 102)
    expect(listed.status).toBe(200)
    const templates = (listed.body as { templates: Array<{ id: string; scope: string }> }).templates
    expect(templates.map((item) => item.id)).toEqual(['oil-gas-core-lab', 'steel-pipe-production', 'ctpl-corporate', 'ctpl-local-102'])
    expect(templates.map((item) => item.scope)).toEqual(['system', 'system', 'corporate', 'local'])
    expect(names(listed.body)).not.toContain('Локальный А')

    const reader = createAssignment(planted, owner.token, {
      userId: 8,
      roleId: 'role-constructor-reader',
      scope: org(101),
    })
    const readerLogin = tokenOf(reader.state, 'constructor.reader@example.test')
    const own = listConstructorTemplates(readerLogin.state, readerLogin.token, 101)
    const foreign = listConstructorTemplates(readerLogin.state, readerLogin.token, 102)
    expect(foreign.status).toBe(403)
    expect(names(own.body)).toContain('Локальный А')
    expect(names(own.body)).toContain('Корпоративный')
    expect(names(own.body)).not.toContain('Локальный Б')
  })
})
