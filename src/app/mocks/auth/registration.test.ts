import { describe, expect, it } from 'vitest'
import { can, hasCorporateSuperadmin } from '../../../entities/access/model/grants'
import { createEmptyInstallation } from '../db/empty-installation'
import { createSeed } from '../db/seed'
import { PUBLIC_FIXTURE_PASSWORD } from '../db/constants'
import { accessFor, canReadOrganization, loginWithLocalDigest, loginWithPassword, toSnapshot } from './flow'
import { createSalt, digestPassword } from './password'
import { LocalRegistrationError, registerLocalUser } from './registration'

const secret = 'Secret123'

async function draft(email = 'anna@example.test') {
  const salt = createSalt()
  const hash = await digestPassword(secret, salt)
  return {
    givenName: 'Анна',
    surname: 'Иванова',
    email,
    salt,
    hash,
  }
}

describe('mock self-registration', () => {
  it('stores a separate user with no organization, role, or corporate power', async () => {
    const input = await draft()
    const seed = createSeed()
    const next = registerLocalUser(seed, input)
    const user = next.users.find((item) => item.email === input.email)
    expect(user?.fixturePassword).toBe(false)
    expect(user?.legacyRole).toBe('member')
    expect(JSON.stringify(next)).not.toContain(secret)
    expect(next.localCredentials?.some((item) => item.userId === user?.id && item.hash === input.hash)).toBe(true)
    expect(next.systemCapabilities).toEqual(seed.systemCapabilities)
    expect(next.organizations).toEqual(seed.organizations)
    expect(next.memberships).toEqual(seed.memberships)
    expect(next.assignments).toEqual(seed.assignments)
    expect(next.roles).toEqual(seed.roles)
    expect(next.grants).toEqual(seed.grants)
    expect(next.memberships.some((item) => item.userId === user?.id)).toBe(false)
    expect(next.assignments.some((item) => item.userId === user?.id)).toBe(false)
    if (!user) return

    const snapshot = toSnapshot(next)
    expect(hasCorporateSuperadmin(snapshot, user.id)).toBe(false)
    expect(accessFor(next, user).accessState).toBe('pending')
    expect(accessFor(next, user).memberships).toEqual([])
    expect(accessFor(next, user).effectiveGrants).toEqual([])
    expect(canReadOrganization(next, user.id, 101)).toBe(false)
    expect(canReadOrganization(next, user.id, 102)).toBe(false)
    expect(canReadOrganization(next, user.id, 201)).toBe(false)
    const organization = { type: 'organization' as const, organizationId: 101, corporationId: 1 }
    const project = { type: 'project' as const, projectId: 1001, organizationId: 101, corporationId: 1 }
    expect(can(snapshot, user.id, 'tasks', 'read', project)).toBe(false)
    expect(can(snapshot, user.id, 'requests', 'read', organization)).toBe(false)
    expect(can(snapshot, user.id, 'samples', 'create', organization)).toBe(false)
    expect(can(snapshot, user.id, 'personnel', 'read', organization)).toBe(false)
    expect(can(snapshot, user.id, 'constructor.schema', 'read', organization)).toBe(false)
    expect(can(snapshot, user.id, 'assignments', 'update', organization)).toBe(false)
    expect(can(snapshot, user.id, 'organizations', 'create', { type: 'corporation', corporationId: 1 })).toBe(false)

    const signedIn = loginWithLocalDigest(next, input.email, input.hash, input.salt)
    expect(signedIn.status).toBe(200)
    expect(loginWithPassword(next, input.email, secret).status).toBe(401)
    expect(loginWithPassword(next, input.email, PUBLIC_FIXTURE_PASSWORD).status).toBe(401)
  })

  it('rejects a duplicate email and an installation that is not ready', async () => {
    const input = await draft('owner@example.test')
    const seed = createSeed()
    expect(() => registerLocalUser(seed, input)).toThrow(LocalRegistrationError)
    expect(seed.users).toHaveLength(createSeed().users.length)

    const empty = createEmptyInstallation('registration-test')
    await expect(Promise.resolve().then(() => registerLocalUser(empty, input))).rejects.toBeInstanceOf(LocalRegistrationError)
    expect(empty.users).toHaveLength(0)
  })

  it('does not invent a grant catalog for an installation that has none', async () => {
    const input = await draft('new@example.test')
    const ready = { ...createSeed(), grants: [], roles: [], assignments: [], memberships: [] }
    const next = registerLocalUser(ready, input)
    const user = next.users.find((item) => item.email === input.email)
    expect(next.grants).toEqual([])
    expect(next.roles).toEqual([])
    expect(next.assignments).toEqual([])
    expect(next.memberships).toEqual([])
    expect(user && accessFor(next, user).accessState).toBe('pending')
  })
})
