import type { SessionAccess } from '../../../entities/access'
import type { SessionPhase } from '../../../entities/session'

/** The launcher stays hidden for every signed-in person until it is turned back on. */
const MOCK_TEST_PANEL_ENABLED = false

/**
 * The testing panel can switch accounts, so it is shown only to a signed-in
 * person with installation authority or the right to assign roles.
 * A role display name is not an input. Login and the other unsigned screens
 * stay without the launcher.
 */
export function canUseMockTestPanel(
  access: Pick<SessionAccess, 'systemCapabilities' | 'effectiveGrants'> | undefined,
): boolean {
  if (!MOCK_TEST_PANEL_ENABLED) return false
  if (!access) return false
  if (access.systemCapabilities.includes('corporate_superadmin')) return true
  return access.effectiveGrants.some(
    (grant) => grant.resource === 'assignments' && grant.action === 'update',
  )
}

export function mockTestPanelVisible(
  phase: SessionPhase,
  access: Pick<SessionAccess, 'systemCapabilities' | 'effectiveGrants'> | undefined,
): boolean {
  if (phase !== 'authenticated') return false
  return canUseMockTestPanel(access)
}
