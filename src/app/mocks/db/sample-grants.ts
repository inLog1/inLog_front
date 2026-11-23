/** Catalog rows. Migration adds missing rows. Stored roles receive a matching row only once, from the request action they already hold. */
export const SAMPLE_GRANT_DEFINITIONS = [
  { id: 'g-samples-read', resource: 'samples', action: 'read' },
  { id: 'g-samples-create', resource: 'samples', action: 'create' },
  { id: 'g-samples-update', resource: 'samples', action: 'update' },
] as const

export const SAMPLE_GRANT_IDS = SAMPLE_GRANT_DEFINITIONS.map((grant) => grant.id)

/**
 * The registry used these request actions before it had its own grants.
 * Read, registration and every later change stay independent of each other.
 */
export const SAMPLE_GRANT_FROM_REQUEST = [
  ['g-requests-read', 'g-samples-read'],
  ['g-requests-create', 'g-samples-create'],
  ['g-requests-update', 'g-samples-update'],
] as const
