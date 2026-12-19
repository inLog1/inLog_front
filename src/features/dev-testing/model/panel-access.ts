import type { SessionAccess } from '../../../entities/access'
import type { SessionPhase } from '../../../entities/session'

/**
 * The testing panel can switch accounts, so a signed-in person sees it only
 * with installation authority or the right to assign roles.
 * A role display name is not an input. An anonymous mock session still sees
 * the launcher, so a tester can enter without a prior admin login.
 */
export function canUseMockTestPanel(
  access: Pick<SessionAccess, 'systemCapabilities' | 'effectiveGrants'> | undefined,
): boolean {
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
  if (phase === 'anonymous') return true
  if (phase !== 'authenticated') return false
  return canUseMockTestPanel(access)
}
