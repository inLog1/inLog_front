import { describe, expect, it } from 'vitest'
import type { EffectiveGrant, SessionAccess } from '../../../entities/access'
import { canUseMockTestPanel, mockTestPanelVisible } from './panel-access'

const orgGrant = (resource: string, action: string): EffectiveGrant => ({
  id: `${resource}:${action}`,
  resource,
  action,
  scope: { type: 'organization', organizationId: 101, corporationId: 1 },
})

function access(partial: Partial<SessionAccess>): SessionAccess {
  return {
    identityId: 3,
    memberships: [],
    effectiveGrants: [],
    delegationGrants: [],
    accessVersion: 1,
    systemCapabilities: [],
    accessState: 'ready',
    ...partial,
  }
}

describe('mock test panel access', () => {
  it('hides the launcher before a signed-in administrative session is ready', () => {
    expect(mockTestPanelVisible('anonymous', undefined)).toBe(false)
    expect(mockTestPanelVisible('loading', undefined)).toBe(false)
    expect(mockTestPanelVisible('unknown', undefined)).toBe(false)
    expect(mockTestPanelVisible('error', undefined)).toBe(false)
    expect(mockTestPanelVisible('authenticated', undefined)).toBe(false)
  })

  it('shows the panel to the installation owner and to a person who can assign roles', () => {
    expect(canUseMockTestPanel(access({
      identityId: 1,
      systemCapabilities: ['corporate_superadmin'],
    }))).toBe(true)
    expect(canUseMockTestPanel(access({
      identityId: 2,
      effectiveGrants: [orgGrant('assignments', 'update')],
    }))).toBe(true)
    expect(mockTestPanelVisible('authenticated', access({
      identityId: 2,
      effectiveGrants: [orgGrant('assignments', 'update')],
    }))).toBe(true)
  })

  it('hides the panel from a regular employee even when a role is named like an administrator', () => {
    expect(canUseMockTestPanel(access({
      effectiveGrants: [orgGrant('tasks', 'read'), orgGrant('projects', 'read')],
    }))).toBe(false)
    expect(mockTestPanelVisible('authenticated', access({
      effectiveGrants: [orgGrant('members', 'read')],
    }))).toBe(false)
    expect(canUseMockTestPanel(access({
      systemCapabilities: [],
      effectiveGrants: [],
      accessState: 'pending',
    }))).toBe(false)
  })
})
