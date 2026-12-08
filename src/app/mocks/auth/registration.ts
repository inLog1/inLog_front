import type { RoleGrant } from '../../../entities/access/model/types'
import { FORM_GRANT_DEFINITIONS } from '../db/form-grants'
import { PERSONNEL_FIXTURE_GRANT_IDS, ORG_STRUCTURE_FIXTURE_GRANT_IDS, PERSONNEL_GRANT_DEFINITIONS } from '../db/personnel-grants'
import { REQUEST_GRANT_DEFINITIONS } from '../db/request-grants'
import { SAMPLE_GRANT_DEFINITIONS } from '../db/sample-grants'
import type { MockState, MockUser } from '../db/types'

export const SELF_REGISTERED_ROLE_ID = 'role-self-registered'

const WORK_GRANTS: readonly RoleGrant[] = [
  { id: 'g-tasks', resource: 'tasks', action: 'read' },
  { id: 'g-tasks-create', resource: 'tasks', action: 'create' },
  { id: 'g-tasks-update', resource: 'tasks', action: 'update' },
  { id: 'g-tasks-delete', resource: 'tasks', action: 'delete' },
  { id: 'g-tasks-assign', resource: 'tasks', action: 'assign' },
  { id: 'g-projects', resource: 'projects', action: 'read' },
  { id: 'g-projects-create', resource: 'projects', action: 'create' },
  { id: 'g-projects-update', resource: 'projects', action: 'update' },
  { id: 'g-organizations-read', resource: 'organizations', action: 'read' },
  { id: 'g-organizations-update', resource: 'organizations', action: 'update' },
  { id: 'g-reports-read', resource: 'reports', action: 'read' },
  { id: 'g-reports-generate', resource: 'reports', action: 'generate' },
  { id: 'g-constructor-schema-read', resource: 'constructor.schema', action: 'read' },
  { id: 'g-constructor-schema-create', resource: 'constructor.schema', action: 'create' },
  { id: 'g-constructor-schema-update', resource: 'constructor.schema', action: 'update' },
  { id: 'g-constructor-schema-delete', resource: 'constructor.schema', action: 'delete' },
  { id: 'g-constructor-records-read', resource: 'constructor.records', action: 'read' },
  { id: 'g-constructor-records-create', resource: 'constructor.records', action: 'create' },
  { id: 'g-constructor-records-update', resource: 'constructor.records', action: 'update' },
  { id: 'g-constructor-records-delete', resource: 'constructor.records', action: 'delete' },
  { id: 'g-members-read', resource: 'members', action: 'read' },
  ...REQUEST_GRANT_DEFINITIONS,
  ...SAMPLE_GRANT_DEFINITIONS,
  ...FORM_GRANT_DEFINITIONS,
]

const PERSONNEL_IDS = new Set<string>([
  ...PERSONNEL_FIXTURE_GRANT_IDS,
  ...ORG_STRUCTURE_FIXTURE_GRANT_IDS,
  'g-directories-read',
  'g-directories-update',
])

/** Operational grants for a self-registered mock user. This is not corporate_superadmin. */
export const SELF_SERVICE_GRANT_DEFINITIONS: readonly RoleGrant[] = [
  ...WORK_GRANTS,
  ...PERSONNEL_GRANT_DEFINITIONS.filter((grant) => PERSONNEL_IDS.has(grant.id)),
]

export type LocalRegistrationDraft = {
  givenName: string
  surname: string
  email: string
  salt: string
  hash: string
}

export class LocalRegistrationError extends Error {
  readonly code: 'invalid_registration' | 'email_taken' | 'installation_unavailable'
  readonly status: number

  constructor(code: 'invalid_registration' | 'email_taken' | 'installation_unavailable') {
    super(code)
    this.name = 'LocalRegistrationError'
    this.code = code
    this.status = code === 'invalid_registration' ? 400 : 409
  }
}

function cleanName(value: string): string | null {
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > 80) return null
  return trimmed
}

function cleanEmail(value: string): string | null {
  const email = value.trim().toLowerCase()
  if (!email || email.length > 254 || /\s/.test(email) || !email.includes('@')) return null
  return email
}

/**
 * Adds one local user to the current mock installation and stores a password verifier.
 * The plaintext password is not accepted here and is not written into the state.
 * The user can work in the installation. corporate_superadmin is not granted.
 */
export function registerLocalUser(state: MockState, draft: LocalRegistrationDraft): MockState {
  const corporationId = state.installationCorporationId
  if (state.installationPhase !== 'ready' || corporationId == null) {
    throw new LocalRegistrationError('installation_unavailable')
  }
  const givenName = cleanName(draft.givenName)
  const surname = cleanName(draft.surname)
  const email = cleanEmail(draft.email)
  if (!givenName || !surname || !email || !draft.salt || !draft.hash) {
    throw new LocalRegistrationError('invalid_registration')
  }
  if (state.users.some((user) => user.email.toLowerCase() === email)) {
    throw new LocalRegistrationError('email_taken')
  }

  const known = new Set(state.grants.map((grant) => grant.id))
  const missing = SELF_SERVICE_GRANT_DEFINITIONS.filter((grant) => !known.has(grant.id))
  const grants = missing.length > 0 ? [...state.grants, ...missing] : state.grants
  const grantIds = SELF_SERVICE_GRANT_DEFINITIONS.map((grant) => grant.id)
  const role = {
    id: SELF_REGISTERED_ROLE_ID,
    displayName: 'Участник',
    grantIds,
    delegationGrantIds: [],
    ownerScope: { type: 'corporation' as const, corporationId },
  }
  const roles = state.roles.some((item) => item.id === SELF_REGISTERED_ROLE_ID)
    ? state.roles.map((item) => item.id === SELF_REGISTERED_ROLE_ID ? { ...item, grantIds } : item)
    : [...state.roles, role]

  const userId = state.users.reduce((max, user) => Math.max(max, user.id), 0) + 1
  const user: MockUser = {
    id: userId,
    email,
    name: givenName,
    patronymic: '',
    surname,
    position: '',
    legacyRole: 'member',
    status: 'active',
    fixturePassword: false,
  }
  const organizations = state.organizations.filter((item) => item.corporationId === corporationId)
  return {
    ...state,
    grants,
    roles,
    accessVersion: state.accessVersion + 1,
    users: [...state.users, user],
    localCredentials: [...(state.localCredentials ?? []), { userId, salt: draft.salt, hash: draft.hash }],
    memberships: [
      ...state.memberships,
      ...organizations.map((organization) => ({
        id: `mem-self-${userId}-${organization.id}`,
        userId,
        organizationId: organization.id,
        kind: organization.kind,
      })),
    ],
    assignments: [
      ...state.assignments,
      {
        id: `asg-self-${userId}`,
        userId,
        roleId: SELF_REGISTERED_ROLE_ID,
        scope: { type: 'corporation' as const, corporationId },
      },
    ],
  }
}
