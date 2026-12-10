import type { MockState, MockUser } from '../db/types'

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
 * The user starts without memberships, role assignments, or organizational grants.
 * legacyRole stays `member`: that label is not a permission, and corporate_superadmin is not granted.
 * Registration does not create an organization and does not join an existing one.
 */
export function registerLocalUser(state: MockState, draft: LocalRegistrationDraft): MockState {
  if (state.installationPhase !== 'ready' || state.installationCorporationId == null) {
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
  return {
    ...state,
    accessVersion: state.accessVersion + 1,
    users: [...state.users, user],
    localCredentials: [...(state.localCredentials ?? []), { userId, salt: draft.salt, hash: draft.hash }],
  }
}
