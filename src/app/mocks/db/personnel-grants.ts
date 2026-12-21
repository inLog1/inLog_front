import { REQUEST_GRANT_IDS } from './request-grants'
import { SAMPLE_GRANT_IDS } from './sample-grants'

/** Catalog rows. Migration adds them to the grant list and does not add them to stored roles. */
export const PERSONNEL_GRANT_DEFINITIONS = [
  { id: 'g-personnel-read', resource: 'personnel', action: 'read' },
  { id: 'g-personnel-create', resource: 'personnel', action: 'create' },
  { id: 'g-personnel-update', resource: 'personnel', action: 'update' },
  { id: 'g-personnel-archive', resource: 'personnel', action: 'archive' },
  { id: 'g-personnel-structure', resource: 'personnel.structure', action: 'update' },
  { id: 'g-personnel-account', resource: 'personnel.account', action: 'update' },
  { id: 'g-org-structure-read', resource: 'org-structure', action: 'read' },
  { id: 'g-org-structure-update', resource: 'org-structure', action: 'update' },
  { id: 'g-org-structure-archive', resource: 'org-structure', action: 'archive' },
  { id: 'g-org-structure-configure', resource: 'org-structure.configure', action: 'update' },
  { id: 'g-directories-read', resource: 'directories', action: 'read' },
  { id: 'g-directories-update', resource: 'directories', action: 'update' },
  { id: 'g-directories-archive', resource: 'directories', action: 'archive' },
  { id: 'g-directories-delete', resource: 'directories', action: 'delete' },
  { id: 'g-directories-structure', resource: 'directories.structure', action: 'update' },
] as const

/** Personnel rows of the seeded laboratory administrator. Directory rows stay off this fixture. */
export const PERSONNEL_FIXTURE_GRANT_IDS = [
  'g-personnel-read',
  'g-personnel-create',
  'g-personnel-update',
  'g-personnel-archive',
  'g-personnel-structure',
  'g-personnel-account',
] as const

/** Seeded laboratory administrator. A role that was edited is not this fixture. */
export const ORG_STRUCTURE_FIXTURE_GRANT_IDS = [
  'g-org-structure-read',
  'g-org-structure-update',
  'g-org-structure-archive',
  'g-org-structure-configure',
] as const

/**
 * Grant list the seeded laboratory administrator had before personnel rows existed.
 * A stored role receives the personnel rows only when its grants still equal this list.
 */
export const LABORATORY_FIXTURE_BASE_GRANT_IDS = [
  'g-members-manage',
  'g-assign',
  'g-projects',
  'g-test',
  'g-constructor-schema-read',
  'g-constructor-schema-create',
  'g-constructor-schema-update',
  'g-constructor-schema-delete',
  'g-constructor-records-read',
  'g-constructor-records-create',
  'g-constructor-records-update',
  'g-constructor-records-delete',
  'g-reports-read',
  'g-reports-generate',
  ...REQUEST_GRANT_IDS,
  ...SAMPLE_GRANT_IDS,
] as const

export const LABORATORY_WITH_PERSONNEL_GRANT_IDS = [
  ...LABORATORY_FIXTURE_BASE_GRANT_IDS,
  ...PERSONNEL_FIXTURE_GRANT_IDS,
] as const
