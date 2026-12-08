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
  it('stores a browser user who can work and does not become a corporate superadmin', async () => {
    const input = await draft()
    const next = registerLocalUser(createSeed(), input)
    const user = next.users.find((item) => item.email === input.email)
    expect(user?.fixturePassword).toBe(false)
    expect(user?.legacyRole).toBe('member')
    expect(JSON.stringify(next)).not.toContain(secret)
    expect(next.localCredentials?.some((item) => item.userId === user?.id && item.hash === input.hash)).toBe(true)
    expect(next.systemCapabilities).toEqual(createSeed().systemCapabilities)
    if (!user) return

    const snapshot = toSnapshot(next)
    expect(hasCorporateSuperadmin(snapshot, user.id)).toBe(false)
    expect(accessFor(next, user).accessState).toBe('ready')
    expect(canReadOrganization(next, user.id, 101)).toBe(true)
    expect(canReadOrganization(next, user.id, 102)).toBe(true)
    expect(canReadOrganization(next, user.id, 201)).toBe(true)
    const organization = { type: 'organization' as const, organizationId: 101, corporationId: 1 }
    const project = { type: 'project' as const, projectId: 1001, organizationId: 101, corporationId: 1 }
    expect(can(snapshot, user.id, 'tasks', 'read', project)).toBe(true)
    expect(can(snapshot, user.id, 'requests', 'read', organization)).toBe(true)
    expect(can(snapshot, user.id, 'samples', 'create', organization)).toBe(true)
    expect(can(snapshot, user.id, 'personnel', 'read', organization)).toBe(true)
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

  it('adds the working grant catalog when the ready installation does not have it yet', async () => {
    const input = await draft('new@example.test')
    const ready = { ...createSeed(), grants: [], roles: [], assignments: [] }
    const next = registerLocalUser(ready, input)
    const user = next.users.find((item) => item.email === input.email)
    expect(next.grants.some((grant) => grant.id === 'g-tasks')).toBe(true)
    expect(user && accessFor(next, user).accessState).toBe('ready')
  })
})
