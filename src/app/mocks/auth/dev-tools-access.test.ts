import { describe, expect, it } from 'vitest'
import { createSeed } from '../db/seed'
import { PUBLIC_FIXTURE_PASSWORD } from '../db/constants'
import {
  canUseDevTools,
  denyDevToolsForRegularSession,
  loginWithPassword,
  sessionAccess,
} from './flow'
import { capabilityFromRoleDisplayName } from '../../../entities/access/model/grants'

function signedIn(email: string) {
  const login = loginWithPassword(createSeed(), email, PUBLIC_FIXTURE_PASSWORD)
  const token = login.state.sessions[0]?.accessToken ?? ''
  return { state: login.state, token }
}

describe('mock testing tools access', () => {
  it('lets an anonymous caller and administrative sessions use the tools', () => {
    const seed = createSeed()
    expect(denyDevToolsForRegularSession(seed, null)).toBeNull()

    const owner = signedIn('owner@example.test')
    expect(canUseDevTools(owner.state, 1)).toBe(true)
    expect(denyDevToolsForRegularSession(owner.state, owner.token)).toBeNull()

    const admin = signedIn('admin.a@example.test')
    expect(canUseDevTools(admin.state, 2)).toBe(true)
    expect(denyDevToolsForRegularSession(admin.state, admin.token)).toBeNull()
  })

  it('refuses a signed-in employee, customer and pending user', () => {
    for (const email of ['employee.a@example.test', 'customer@example.test', 'pending@example.test']) {
      const session = signedIn(email)
      const denied = denyDevToolsForRegularSession(session.state, session.token)
      expect(denied?.status).toBe(403)
      expect(denied?.body).toEqual({ code: 'forbidden' })
    }
  })

  it('does not treat a role name or a legacy admin label as testing authority', () => {
    expect(capabilityFromRoleDisplayName('Администратор лаборатории')).toEqual([])
    const employee = signedIn('employee.a@example.test')
    const named = {
      ...employee.state,
      roles: employee.state.roles.map((role) => (
        role.id === 'role-employee' ? { ...role, displayName: 'Администратор' } : role
      )),
      users: employee.state.users.map((user) => (
        user.id === 3 ? { ...user, legacyRole: 'admin' as const } : user
      )),
    }
    expect(canUseDevTools(named, 3)).toBe(false)
    expect(denyDevToolsForRegularSession(named, employee.token)?.status).toBe(403)

    const access = sessionAccess(named, employee.token)
    expect(access.status).toBe(200)
    expect((access.body as { systemCapabilities: string[] }).systemCapabilities).toEqual([])
  })
})
