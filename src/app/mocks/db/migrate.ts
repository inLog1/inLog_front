import { draftFromRecord } from '../../../entities/request/model/draft'
import { migrateCreatedAtFilters } from '../../../entities/table-view/model/created-at'
import { taskFixturesForProjects } from '../tasks/fixtures'
import { FORM_GRANT_DEFINITIONS } from './form-grants'
import { ROLE_GRANT_DEFINITIONS } from './role-grants'
import { SECTION_GRANT_DEFINITIONS } from './section-grants'
import { TABLE_VIEW_GRANT_DEFINITIONS } from './table-view-grants'
import { mergeSystemStructure, systemDirectories } from '../../../entities/personnel/model/system-records'
import { personnelFieldId } from '../../../entities/personnel/model/template'
import { MOCK_SCHEMA_VERSION } from './constants'
import { DIRECTORY_CATALOG_GRANTS } from './organization-grants'
import { LABORATORY_FIXTURE_BASE_GRANT_IDS, LABORATORY_WITH_PERSONNEL_GRANT_IDS, ORG_STRUCTURE_FIXTURE_GRANT_IDS, PERSONNEL_FIXTURE_GRANT_IDS, PERSONNEL_GRANT_DEFINITIONS } from './personnel-grants'
import { REGISTRY_GRANT_DEFINITIONS } from './registry-grants'
import { REQUEST_GRANT_DEFINITIONS } from './request-grants'
import { SAMPLE_GRANT_DEFINITIONS, SAMPLE_GRANT_FROM_REQUEST } from './sample-grants'
import { ensureAssignedAdministratorStaff } from '../personnel/administrator-card'
import { ensureOrganizationWorkspaces } from '../personnel/workspace'
import { withResidentUsers } from './resident-users'
import { alignDemoLaboratories } from './align-demo-laboratories'
import { ensureSampleRegistrySchemas } from '../samples/registry-settings'
import { ensureSampleTypeDirectories } from '../samples/sample-type-directory'
import { ensureSampleListDirectories } from '../samples/sample-list-directories'
import { ensureDemoLaboratories } from './ensure-demo-laboratories'
import { directorySemanticKey } from '../../../entities/admin/model/constructor-rule-keys'
import { migrateLegacyDropdownFields } from '../constructor/legacy-dropdown'
import type { MockState } from './types'
import type { AccessRole } from '../../../entities/access/model/types'
import type { SampleCodeCounters } from '../../../entities/sample'

/**
 * Document versions this build can open.
 * IndexedDB's own version stays at MOCK_DB_VERSION and is not a document version.
 * Version 1 is the snapshot from before delegationGrantIds was stored.
 * Version 2 has no task catalog. Missing task arrays are filled once.
 * Version 3 has no constructor arrays. Missing arrays are added empty once.
 * Version 4 has no access audit. An empty audit is added once.
 * Version 5 has no form collections. Empty collections are added once.
 * Version 6 has no table views. An empty tableViews array is added once.
 * Version 7 has table views and no section collections. Version 8 adds those collections empty.
 * Version 9 records the installation corporation, local password verifiers and the simulated directory.
 * Those collections start empty. Existing users without a verifier flag keep the demonstration password.
 * Organization and project catalog rows are added, including read, update and organization delete.
 * Stored role grant lists are not extended. A missing organization or project revision becomes 1.
 * A created-at filter stored as a bare calendar day is rewritten to an explicit UTC day.
 * Other created-at strings stay exact timestamp comparisons.
 * Missing form, table-view, section and role-administration catalog rows are added so the editor can offer them.
 * Role grant lists already stored are not extended. ownerScope is not filled in.
 * Version 10 adds empty personnel collections and the personnel grant rows.
 * Organizations that have no workspace row receive the starter once. Existing workspace rows,
 * edited records and stored role grant lists are left as they are. Role origin is not invented.
 * An assigned organization-administrator receives one personnel card and membership in that
 * organization when they are still missing. Existing cards keep their stored values.
 * A ready personal installation also receives the resident accounts when their emails are absent.
 * Those accounts have no grants. Other namespaces are not extended.
 * Version 11 adds the system-registry grant rows for departments and workplaces.
 * Stored role grant lists are not extended. directories.* stays on manual directories only.
 * Version 12 does not add a role field and does not rewrite ownerScope.
 * A missing ownerScope stays missing. Stored role ids, grant lists and assignments stay as they are.
 * Version 13 recognizes an optional organizationIds list on a local role.
 * The list is not invented for older roles. A missing list still means ownerScope alone.
 * Version 14 adds the request grant rows that were not already stored.
 * requests.read and requests.create keep their existing ids. Stored role grant lists are not extended.
 * The requests collection is not invented and serviceRequests is left in place.
 * Version 15 normalizes request details that were saved before fields and needs existed.
 * Records without details stay without details. Request revision, parties and title stay as stored.
 * Running the migration again does not append a second copy of a derived field or need.
 * Programme grants are added only to a role that already holds the full filing set or the full review set.
 * A role that was stored without that set is left unchanged. Employees do not receive the grants.
 * Version 16 adds the sample registry collections: samples, sample attachments and year counters.
 * A missing collection becomes empty. A collection that is already stored, including an empty one, is kept.
 * Registration counters that are already stored are kept. Rows are not invented and numbers are not cleared.
 * Requests, sessions, users and organizations are not rewritten. Running the migration again does not append a second copy.
 * Version 17 adds the sample-registry grant rows.
 * A stored role receives samples.read, samples.create or samples.update only when it already holds the matching request action.
 * The copy runs once, while the document is still older than version 17. A later removal of a sample grant stays removed.
 * A role without the request action is left unchanged. Employees do not receive the grants.
 * Version 20 adds personnel grants to the seeded laboratory administrator only when that role
 * still holds exactly the grant list from before those rows existed.
 * A role with any other grant list, including one a person edited, is left unchanged.
 * The match is the role id of the fixture together with that grant list, not the display name.
 * Delegation grants are not extended. Other roles are not extended.
 * Version 18 adds empty constructor template and setup lists when they are missing.
 * Dropdown fields that still store choices are copied into a constructor directory once.
 * Field ids and record ids stay the same. A second migration does not create another directory.
 * Working records, files and templates are not invented.
 * Version 22 adds the personnel course list when it is missing and the system blocks
 * the schedules, admissions and documents read. It does not invent employees, courses or rows.
 * Version 23 adds an empty reportTemplates list when it is missing.
 * Existing constructor rows, template ids and permissions are not rewritten.
 * Version 24 adds the Skoltech and NTC TMK demonstration laboratories when a saved
 * demo document was stored before those accounts existed. Personal installations
 * stay unchanged. Existing sessions, names and unrelated records are kept.
 * A later removal of those accounts is not restored.
 * Version 25 gives those demonstration roles constructor read and, when the
 * laboratory still has the previous demonstration template, installs the matching
 * one. Edited grant lists and a later template choice stay as they are.
 * Version 26 repeats that alignment for a document that already reached 25
 * without the matching template or with constructor writes still on those roles.
 * Version 27 writes the sample registry starter for organizations that have no
 * stored schema, and adds missing system fields and default groups to a stored
 * schema. User fields, labels, column settings, archived attributes and deleted
 * user groups stay as stored. A second run does not duplicate fields. Reading a
 * screen does not write this schema.
 * Version 28 creates the organization sample-type directory and rewrites stored
 * type labels to directory record refs. A second run does not restore a deleted
 * starter record.
 * Version 29 creates the sample-status and incoming-control directories, rewrites
 * stored labels to record refs, and adds the samples catalog section to constructor
 * directories that the sample registry already reads. A second run does not restore
 * a deleted starter record.
 */
export function migrateMockDocument(record: MockState): { state: MockState; changed: boolean } | null {
  if (!Number.isInteger(record.schemaVersion) || record.schemaVersion < 1 || record.schemaVersion > MOCK_SCHEMA_VERSION) {
    return null
  }
  if (!Array.isArray(record.roles) || !Array.isArray(record.users)) return null

  let rolesChanged = false
  const roles = record.roles.map((role) => normalizeRole(role, () => {
    rolesChanged = true
  }))
  const recordRevision = typeof record.recordRevision === 'number' ? record.recordRevision : 0
  const revisionChanged = record.recordRevision !== recordRevision
  const versionChanged = record.schemaVersion !== MOCK_SCHEMA_VERSION
  const withTasks = ensureTaskCatalog(record)
  const tasksChanged = withTasks !== record
  const withConstructor = ensureConstructorCatalog(withTasks)
  const constructorChanged = withConstructor !== withTasks
  const withAudit = ensureAccessAudit(withConstructor)
  const auditChanged = withAudit !== withConstructor
  const withForms = ensureFormCatalog(withAudit)
  const formsChanged = withForms !== withAudit
  const withViews = ensureTableViews(withForms)
  const viewsChanged = withViews !== withForms
  const withDays = migrateStoredCreatedAtDays(withViews)
  const daysChanged = withDays !== withViews
  const withSections = ensureSections(withDays)
  const sectionsChanged = withSections !== withDays
  const withRoleGrants = ensureRoleAdminGrants(withSections)
  const roleGrantsChanged = withRoleGrants !== withSections
  const withInstallation = ensureInstallationRecord(withRoleGrants)
  const installationChanged = withInstallation !== withRoleGrants
  const withRevisions = ensureDirectoryRevisions(withInstallation)
  const revisionsChanged = withRevisions !== withInstallation
  const withPersonnel = ensurePersonnelCatalog(withRevisions)
  const personnelChanged = withPersonnel !== withRevisions
  const withAdminStaff = ensureAssignedAdministratorStaff(withPersonnel)
  const adminStaffChanged = withAdminStaff !== withPersonnel
  const withResidents = withResidentUsers(withAdminStaff)
  const residentsChanged = withResidents !== withAdminStaff
  const withRequests = ensureRequestGrants(withResidents)
  const requestsChanged = withRequests !== withResidents
  const withRequestBodies = migrateStoredRequestDetails(withRequests)
  const requestBodiesChanged = withRequestBodies !== withRequests
  const withRequestFiles = ensureRequestStorage(withRequestBodies)
  const requestFilesChanged = withRequestFiles !== withRequestBodies
  const withSamples = ensureSampleStorage(withRequestFiles)
  const samplesChanged = withSamples !== withRequestFiles
  const withSampleGrants = ensureSampleGrants(withSamples)
  const sampleGrantsChanged = withSampleGrants !== withSamples
  const programRoles = attachRequestProgramGrants(roles)
  const programRolesChanged = programRoles.changed
  const sampleRoles = attachSampleGrants(record, programRoles.roles)
  const sampleRolesChanged = sampleRoles.changed
  const fixturePersonnel = attachFixturePersonnelGrants(record, sampleRoles.roles)
  const fixturePersonnelChanged = fixturePersonnel.changed
  const fixtureOrg = attachFixtureOrgStructureGrants(record, fixturePersonnel.roles)
  const fixtureOrgChanged = fixtureOrg.changed
  const roleState = fixtureOrg.roles === withSampleGrants.roles
    ? withSampleGrants
    : { ...withSampleGrants, roles: fixtureOrg.roles }
  const withTemplates = ensureConstructorTemplates(roleState)
  const templatesChanged = withTemplates !== roleState
  const withDropdowns = record.schemaVersion < 18 ? migrateLegacyDropdownFields(withTemplates) : withTemplates
  const dropdownsChanged = withDropdowns !== withTemplates
  const withSemanticKeys = record.schemaVersion < 19 ? ensureDirectorySemanticKeys(withDropdowns) : withDropdowns
  const semanticKeysChanged = withSemanticKeys !== withDropdowns
  const withOrgConfigs = Array.isArray(withSemanticKeys.orgStructureConfigs)
    ? withSemanticKeys
    : { ...withSemanticKeys, orgStructureConfigs: [] }
  const orgConfigsChanged = withOrgConfigs !== withSemanticKeys
  const withSchemeLayouts = Array.isArray(withOrgConfigs.orgSchemeLayouts)
    ? withOrgConfigs
    : { ...withOrgConfigs, orgSchemeLayouts: [] }
  const schemeLayoutsChanged = withSchemeLayouts !== withOrgConfigs
  const withPersonnelRecords = ensurePersonnelRecords(withSchemeLayouts)
  const personnelRecordsChanged = withPersonnelRecords !== withSchemeLayouts
  const withReportTemplates = ensureReportTemplates(withPersonnelRecords)
  const reportTemplatesChanged = withReportTemplates !== withPersonnelRecords
  const withFixturePeople = renameFixturePeople(withReportTemplates)
  const fixturePeopleChanged = withFixturePeople !== withReportTemplates
  const withDemoLabs = record.schemaVersion < 24 ? ensureDemoLaboratories(withFixturePeople) : withFixturePeople
  const demoLabsChanged = withDemoLabs !== withFixturePeople
  const withAlignedLabs = record.schemaVersion < 26 ? alignDemoLaboratories(withDemoLabs) : withDemoLabs
  const alignedLabsChanged = withAlignedLabs !== withDemoLabs
  const withSampleSchema = record.schemaVersion < 27 ? ensureSampleRegistrySchemas(withAlignedLabs) : withAlignedLabs
  const sampleSchemaChanged = withSampleSchema !== withAlignedLabs
  const withSampleTypes = record.schemaVersion < 28 ? ensureSampleTypeDirectories(ensureSampleRegistrySchemas(withSampleSchema)) : withSampleSchema
  const sampleTypesChanged = withSampleTypes !== withSampleSchema
  const withSampleLists = ensureSampleListDirectories(record.schemaVersion < 29 ? ensureSampleRegistrySchemas(withSampleTypes) : withSampleTypes)
  const sampleListsChanged = withSampleLists !== withSampleTypes
  if (!rolesChanged && !revisionChanged && !versionChanged && !tasksChanged && !constructorChanged && !auditChanged && !formsChanged && !viewsChanged && !daysChanged && !sectionsChanged && !roleGrantsChanged && !installationChanged && !revisionsChanged && !personnelChanged && !adminStaffChanged && !residentsChanged && !requestsChanged && !requestBodiesChanged && !requestFilesChanged && !samplesChanged && !sampleGrantsChanged && !programRolesChanged && !sampleRolesChanged && !fixturePersonnelChanged && !fixtureOrgChanged && !templatesChanged && !dropdownsChanged && !semanticKeysChanged && !orgConfigsChanged && !schemeLayoutsChanged && !personnelRecordsChanged && !reportTemplatesChanged && !fixturePeopleChanged && !demoLabsChanged && !alignedLabsChanged && !sampleSchemaChanged && !sampleTypesChanged && !sampleListsChanged) {
    return { state: record, changed: false }
  }
  return {
    changed: true,
    state: {
      ...withSampleLists,
      schemaVersion: MOCK_SCHEMA_VERSION,
      recordRevision,
      roles: withSampleLists.roles,
    },
  }
}

type FixturePersonName = { name: string; patronymic: string; surname: string }

const FIXTURE_PEOPLE_RENAMES: Record<string, { from: FixturePersonName; to: FixturePersonName }> = {
  'skoltech.admin@example.test': {
    from: { name: 'Марина', patronymic: 'Олеговна', surname: 'Савельева' },
    to: { name: 'Павел', patronymic: '', surname: 'Гришин' },
  },
  'skoltech.lab@example.test': {
    from: { name: 'Дмитрий', patronymic: 'Андреевич', surname: 'Котов' },
    to: { name: 'Александр', patronymic: '', surname: 'Борисов' },
  },
  'ntc.tmk.admin@example.test': {
    from: { name: 'Анна', patronymic: 'Павловна', surname: 'Беляева' },
    to: { name: 'Радмир', patronymic: '', surname: 'Мухамеджанов' },
  },
}

function sameFixturePerson(person: FixturePersonName, expected: FixturePersonName) {
  return person.name === expected.name && person.patronymic === expected.patronymic && person.surname === expected.surname
}

/** Rewrites known demonstration people by email when the stored names are still the previous fixtures. */
function renameFixturePeople(state: MockState): MockState {
  let usersChanged = false
  const users = state.users.map((user) => {
    const rename = FIXTURE_PEOPLE_RENAMES[user.email]
    if (!rename || !sameFixturePerson(user, rename.from)) return user
    usersChanged = true
    return { ...user, ...rename.to }
  })
  let employeesChanged = false
  const employees = Array.isArray(state.employees)
    ? state.employees.map((employee) => {
      const email = employee.values[personnelFieldId(employee.organizationId, 'email')]
      const rename = typeof email === 'string' ? FIXTURE_PEOPLE_RENAMES[email] : undefined
      if (!rename) return employee
      const lastKey = personnelFieldId(employee.organizationId, 'last-name')
      const firstKey = personnelFieldId(employee.organizationId, 'first-name')
      const patronymicKey = personnelFieldId(employee.organizationId, 'patronymic')
      const stored: FixturePersonName = {
        name: typeof employee.values[firstKey] === 'string' ? employee.values[firstKey] as string : '',
        patronymic: typeof employee.values[patronymicKey] === 'string' ? employee.values[patronymicKey] as string : '',
        surname: typeof employee.values[lastKey] === 'string' ? employee.values[lastKey] as string : '',
      }
      if (!sameFixturePerson(stored, rename.from)) return employee
      employeesChanged = true
      return {
        ...employee,
        values: {
          ...employee.values,
          [lastKey]: rename.to.surname,
          [firstKey]: rename.to.name,
          [patronymicKey]: rename.to.patronymic,
        },
      }
    })
    : state.employees
  if (!usersChanged && !employeesChanged) return state
  return {
    ...state,
    ...(usersChanged ? { users } : {}),
    ...(employeesChanged && employees ? { employees } : {}),
  }
}

function ensurePersonnelRecords(state: MockState): MockState {
  let changed = false
  const trainingCourses = Array.isArray(state.trainingCourses) ? state.trainingCourses : []
  if (!Array.isArray(state.trainingCourses)) changed = true
  const personnelConfigs = (state.personnelConfigs ?? []).map((config) => {
    const merged = mergeSystemStructure(config)
    if (merged.changed) changed = true
    return merged.config
  })
  const directoryDefinitions = [...(state.directoryDefinitions ?? [])]
  for (const config of personnelConfigs) {
    for (const directory of systemDirectories(config.organizationId)) {
      if (directoryDefinitions.some((item) => item.organizationId === config.organizationId && item.key === directory.key)) continue
      directoryDefinitions.push(directory)
      changed = true
    }
  }
  if (!changed) return state
  return { ...state, trainingCourses, personnelConfigs, directoryDefinitions }
}

function ensureDirectorySemanticKeys(state: MockState): MockState {
  let changed = false
  const entries = (state.directoryEntries ?? []).map((entry) => {
    if (entry.semanticKey) return entry
    const definition = state.directoryDefinitions.find((item) => item.id === entry.directoryId)
    if (!definition) return entry
    const title = definition.fields.find((field) => field.key === 'title') ?? definition.fields[0]
    const label = title ? entry.values[title.id] ?? '' : ''
    const semanticKey = directorySemanticKey(label)
    if (!semanticKey) return entry
    changed = true
    return { ...entry, semanticKey }
  })
  if (!changed) return state
  return { ...state, directoryEntries: entries }
}

function migrateStoredCreatedAtDays(record: MockState): MockState {
  if (!Array.isArray(record.tableViews)) return record
  let changed = false
  const tableViews = record.tableViews.map((view) => {
    if (!Array.isArray(view.filters)) return view
    const rewritten = migrateCreatedAtFilters(view.filters)
    if (!rewritten.changed) return view
    changed = true
    return { ...view, filters: rewritten.filters }
  })
  if (!changed) return record
  return { ...record, tableViews }
}

function ensureSections(record: MockState): MockState {
  const source = record as MockState & {
    sections?: unknown
    sectionDrafts?: unknown
    sectionVersions?: unknown
  }
  const grants = Array.isArray(record.grants) ? [...record.grants] : []
  let grantsChanged = false
  for (const definition of SECTION_GRANT_DEFINITIONS) {
    if (!grants.some((grant) => grant.id === definition.id)) {
      grants.push({ id: definition.id, resource: definition.resource, action: definition.action })
      grantsChanged = true
    }
  }
  const missing = !Array.isArray(source.sections)
    || !Array.isArray(source.sectionDrafts)
    || !Array.isArray(source.sectionVersions)
  if (!missing && !grantsChanged) return record
  return {
    ...record,
    grants,
    sections: Array.isArray(source.sections) ? source.sections : [],
    sectionDrafts: Array.isArray(source.sectionDrafts) ? source.sectionDrafts : [],
    sectionVersions: Array.isArray(source.sectionVersions) ? source.sectionVersions : [],
  }
}

function ensureFormCatalog(record: MockState): MockState {
  const source = record as MockState & {
    forms?: unknown
    formDrafts?: unknown
    formVersions?: unknown
    formRecords?: unknown
  }
  const arraysMissing = !Array.isArray(source.forms)
    || !Array.isArray(source.formDrafts)
    || !Array.isArray(source.formVersions)
    || !Array.isArray(source.formRecords)
  const grants = Array.isArray(record.grants) ? [...record.grants] : []
  let grantsChanged = false
  for (const definition of FORM_GRANT_DEFINITIONS) {
    if (!grants.some((grant) => grant.id === definition.id)) {
      grants.push({ id: definition.id, resource: definition.resource, action: definition.action })
      grantsChanged = true
    }
  }
  if (!arraysMissing && !grantsChanged) return record
  return {
    ...record,
    grants,
    forms: Array.isArray(source.forms) ? source.forms : [],
    formDrafts: Array.isArray(source.formDrafts) ? source.formDrafts : [],
    formVersions: Array.isArray(source.formVersions) ? source.formVersions : [],
    formRecords: Array.isArray(source.formRecords) ? source.formRecords : [],
  }
}

function ensureTableViews(record: MockState): MockState {
  const source = record as MockState & { tableViews?: unknown }
  const grants = Array.isArray(record.grants) ? [...record.grants] : []
  let grantsChanged = false
  for (const definition of TABLE_VIEW_GRANT_DEFINITIONS) {
    if (!grants.some((grant) => grant.id === definition.id)) {
      grants.push({ id: definition.id, resource: definition.resource, action: definition.action })
      grantsChanged = true
    }
  }
  const missing = !Array.isArray(source.tableViews)
  if (!missing && !grantsChanged) return record
  return {
    ...record,
    grants,
    tableViews: Array.isArray(source.tableViews) ? source.tableViews : [],
  }
}

function ensureDirectoryRevisions(record: MockState): MockState {
  const organizations = Array.isArray(record.organizations) ? record.organizations : []
  const projects = Array.isArray(record.projects) ? record.projects : []
  let changed = false
  const nextOrganizations = organizations.map((organization) => {
    if (typeof organization.revision === 'number' && organization.revision > 0) return organization
    changed = true
    return { ...organization, revision: 1 }
  })
  const nextProjects = projects.map((project) => {
    if (typeof project.revision === 'number' && project.revision > 0) return project
    changed = true
    return { ...project, revision: 1 }
  })
  if (!changed) return record
  return { ...record, organizations: nextOrganizations, projects: nextProjects }
}

function ensureInstallationRecord(record: MockState): MockState {
  const source = record as MockState & {
    localCredentials?: unknown
    directoryEmployees?: unknown
    installationCorporationId?: unknown
  }
  const users = record.users.map((user) => (
    typeof user.fixturePassword === 'boolean' ? user : { ...user, fixturePassword: true }
  ))
  const usersChanged = users.some((user, index) => user !== record.users[index])
  const credentialsMissing = !Array.isArray(source.localCredentials)
  const directoryMissing = !Array.isArray(source.directoryEmployees)
  const identityMissing = source.installationCorporationId === undefined
  const grants = Array.isArray(record.grants) ? [...record.grants] : []
  const catalogGrants = DIRECTORY_CATALOG_GRANTS
  let grantsChanged = false
  for (const definition of catalogGrants) {
    if (grants.some((grant) => grant.id === definition.id)) continue
    grants.push({ id: definition.id, resource: definition.resource, action: definition.action })
    grantsChanged = true
  }
  if (!usersChanged && !credentialsMissing && !directoryMissing && !identityMissing && !grantsChanged) return record
  return {
    ...record,
    users,
    grants,
    localCredentials: Array.isArray(source.localCredentials) ? source.localCredentials : [],
    directoryEmployees: Array.isArray(source.directoryEmployees) ? source.directoryEmployees : [],
    installationCorporationId: identityMissing ? derivedInstallationId(record) : source.installationCorporationId as number | null,
  }
}

function derivedInstallationId(record: MockState): number | null {
  const stored = record.corporation?.id
  if (typeof stored !== 'number' || !Number.isInteger(stored) || stored <= 0) return null
  const ids = new Set<number>()
  for (const organization of record.organizations ?? []) ids.add(organization.corporationId)
  for (const project of record.projects ?? []) ids.add(project.corporationId)
  if (ids.size === 0 || (ids.size === 1 && ids.has(stored))) return stored
  return null
}

function ensureRoleAdminGrants(record: MockState): MockState {
  const grants = Array.isArray(record.grants) ? [...record.grants] : []
  let grantsChanged = false
  for (const definition of ROLE_GRANT_DEFINITIONS) {
    if (!grants.some((grant) => grant.id === definition.id)) {
      grants.push({ id: definition.id, resource: definition.resource, action: definition.action })
      grantsChanged = true
    }
  }
  if (!grantsChanged) return record
  return { ...record, grants }
}

function ensureAccessAudit(record: MockState): MockState {
  if (Array.isArray(record.accessAudit)) return record
  return { ...record, accessAudit: [] }
}

function ensureReportTemplates(record: MockState): MockState {
  if (Array.isArray(record.reportTemplates)) return record
  return { ...record, reportTemplates: [] }
}

function ensureConstructorTemplates(record: MockState): MockState {
  if (Array.isArray(record.constructorTemplates) && Array.isArray(record.constructorSetups)) return record
  return {
    ...record,
    constructorTemplates: Array.isArray(record.constructorTemplates) ? record.constructorTemplates : [],
    constructorSetups: Array.isArray(record.constructorSetups) ? record.constructorSetups : [],
  }
}

function ensureConstructorCatalog(record: MockState): MockState {
  const source = record as MockState & {
    constructorNodes?: unknown
    constructorTabs?: unknown
    constructorFields?: unknown
    constructorRecords?: unknown
    notifications?: unknown
  }
  const missing = !Array.isArray(source.constructorNodes)
    || !Array.isArray(source.constructorTabs)
    || !Array.isArray(source.constructorFields)
    || !Array.isArray(source.constructorRecords)
    || !Array.isArray(source.notifications)
  if (!missing) return record
  return {
    ...record,
    constructorNodes: Array.isArray(source.constructorNodes) ? source.constructorNodes : [],
    constructorTabs: Array.isArray(source.constructorTabs) ? source.constructorTabs : [],
    constructorFields: Array.isArray(source.constructorFields) ? source.constructorFields : [],
    constructorRecords: Array.isArray(source.constructorRecords) ? source.constructorRecords : [],
    notifications: Array.isArray(source.notifications) ? source.notifications : [],
  }
}

function ensureTaskCatalog(record: MockState): MockState {
  const source = record as MockState & {
    tasks?: unknown
    taskStatuses?: unknown
    taskTags?: unknown
    taskComments?: unknown
    taskFiles?: unknown
  }
  const missing = !Array.isArray(source.tasks)
    || !Array.isArray(source.taskStatuses)
    || !Array.isArray(source.taskTags)
    || !Array.isArray(source.taskComments)
    || !Array.isArray(source.taskFiles)
  if (!missing) return record
  const projectIds = Array.isArray(record.projects) ? record.projects.map((project) => project.id) : []
  const catalog = taskFixturesForProjects(projectIds)
  return {
    ...record,
    tasks: Array.isArray(source.tasks) ? source.tasks : catalog.tasks,
    taskStatuses: Array.isArray(source.taskStatuses) ? source.taskStatuses : catalog.taskStatuses,
    taskTags: Array.isArray(source.taskTags) ? source.taskTags : catalog.taskTags,
    taskComments: Array.isArray(source.taskComments) ? source.taskComments : catalog.taskComments,
    taskFiles: Array.isArray(source.taskFiles) ? source.taskFiles : catalog.taskFiles,
  }
}

function isSampleCounterMap(value: unknown): value is SampleCodeCounters {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  return Object.entries(value).every(([year, sequence]) =>
    /^\d{4}$/.test(year) && typeof sequence === 'number' && Number.isSafeInteger(sequence) && sequence >= 0,
  )
}

function ensureSampleStorage(record: MockState): MockState {
  const samples = Array.isArray(record.samples) ? record.samples : []
  const sampleAttachments = Array.isArray(record.sampleAttachments) ? record.sampleAttachments : []
  const sampleCodeCounters = isSampleCounterMap(record.sampleCodeCounters) ? record.sampleCodeCounters : {}
  if (
    samples === record.samples
    && sampleAttachments === record.sampleAttachments
    && sampleCodeCounters === record.sampleCodeCounters
  ) return record
  return { ...record, samples, sampleAttachments, sampleCodeCounters }
}

function ensureRequestStorage(record: MockState): MockState {
  const source = record as MockState & { requestBasisFiles?: unknown; requestEvents?: unknown }
  const missing = !Array.isArray(source.requestBasisFiles) || !Array.isArray(source.requestEvents)
  if (!missing) return record
  return {
    ...record,
    requestBasisFiles: Array.isArray(source.requestBasisFiles) ? source.requestBasisFiles : [],
    requestEvents: Array.isArray(source.requestEvents) ? source.requestEvents : [],
  }
}

function migrateStoredRequestDetails(record: MockState): MockState {
  if (!Array.isArray(record.requests)) return record
  let changed = false
  const requests = record.requests.map((request) => {
    if (request.details == null) return request
    const details = draftFromRecord({ title: request.title, details: request.details })
    if (JSON.stringify(request.details) === JSON.stringify(details)) return request
    changed = true
    return { ...request, details }
  })
  if (!changed) return record
  return { ...record, requests }
}

const REQUEST_REVIEW_ROLE_GRANTS = [
  'g-requests-read',
  'g-requests-create',
  'g-requests-update',
  'g-requests-send',
  'g-requests-accept',
  'g-requests-reject',
  'g-requests-assign',
  'g-requests-cancel',
] as const

const REQUEST_AUTHOR_ROLE_GRANTS = [
  'g-requests-read',
  'g-requests-create',
  'g-requests-update',
  'g-requests-send',
  'g-requests-cancel',
] as const

const REQUEST_PROGRAM_ROLE_GRANTS = ['g-requests-manage-program', 'g-requests-approve-program'] as const

function grantListCovers(ids: readonly string[], required: readonly string[]): boolean {
  return required.every((id) => ids.includes(id))
}

function withProgramGrants(ids: readonly string[], patterns: readonly (readonly string[])[]): { ids: string[]; changed: boolean } {
  if (!patterns.some((pattern) => grantListCovers(ids, pattern))) return { ids: [...ids], changed: false }
  const missing = REQUEST_PROGRAM_ROLE_GRANTS.filter((id) => !ids.includes(id))
  if (missing.length === 0) return { ids: [...ids], changed: false }
  return { ids: [...ids, ...missing], changed: true }
}

/**
 * Demo filing and review roles already name a complete request set.
 * Those roles gain programme preparation and approval. A shorter list is not completed.
 */
function attachRequestProgramGrants(roles: AccessRole[]): { roles: AccessRole[]; changed: boolean } {
  let changed = false
  const next = roles.map((role) => {
    const grants = withProgramGrants(role.grantIds, [REQUEST_REVIEW_ROLE_GRANTS, REQUEST_AUTHOR_ROLE_GRANTS])
    const delegation = withProgramGrants(role.delegationGrantIds ?? [], [REQUEST_REVIEW_ROLE_GRANTS])
    if (!grants.changed && !delegation.changed) return role
    changed = true
    return { ...role, grantIds: grants.ids, delegationGrantIds: delegation.ids }
  })
  return { roles: changed ? next : roles, changed }
}

function withMappedSampleGrants(ids: readonly string[]): { ids: string[]; changed: boolean } {
  const missing = SAMPLE_GRANT_FROM_REQUEST
    .filter(([requestId, sampleId]) => ids.includes(requestId) && !ids.includes(sampleId))
    .map(([, sampleId]) => sampleId)
  if (missing.length === 0) return { ids: [...ids], changed: false }
  return { ids: [...ids, ...missing], changed: true }
}

/**
 * Documents saved before the registry had its own grants keep the access they already had.
 * The match is the stored request action, not the role display name.
 * Version 17 and later do not copy the grants again.
 */
function attachSampleGrants(record: MockState, roles: AccessRole[]): { roles: AccessRole[]; changed: boolean } {
  if (record.schemaVersion >= 17) return { roles, changed: false }
  let changed = false
  const next = roles.map((role) => {
    const grants = withMappedSampleGrants(role.grantIds)
    const delegation = withMappedSampleGrants(role.delegationGrantIds ?? [])
    if (!grants.changed && !delegation.changed) return role
    changed = true
    return { ...role, grantIds: grants.ids, delegationGrantIds: delegation.ids }
  })
  return { roles: changed ? next : roles, changed }
}

function ensureSampleGrants(record: MockState): MockState {
  const grants = Array.isArray(record.grants) ? [...record.grants] : []
  let changed = false
  for (const definition of SAMPLE_GRANT_DEFINITIONS) {
    if (!grants.some((grant) => grant.id === definition.id)) {
      grants.push({ id: definition.id, resource: definition.resource, action: definition.action })
      changed = true
    }
  }
  if (!changed) return record
  return { ...record, grants }
}

function ensureRequestGrants(record: MockState): MockState {
  const grants = Array.isArray(record.grants) ? [...record.grants] : []
  let changed = false
  for (const definition of REQUEST_GRANT_DEFINITIONS) {
    if (!grants.some((grant) => grant.id === definition.id)) {
      grants.push({ id: definition.id, resource: definition.resource, action: definition.action })
      changed = true
    }
  }
  if (!changed) return record
  return { ...record, grants }
}

function sameGrantIds(left: readonly string[], right: readonly string[]): boolean {
  if (left.length !== right.length) return false
  const sortedLeft = [...left].sort()
  const sortedRight = [...right].sort()
  return sortedLeft.every((id, index) => id === sortedRight[index])
}

/**
 * The demonstration laboratory administrator was stored before personnel grants existed.
 * Only that untouched fixture receives them. A renamed or edited copy is not a fixture.
 */
function attachFixturePersonnelGrants(record: MockState, roles: AccessRole[]): { roles: AccessRole[]; changed: boolean } {
  if (record.schemaVersion >= 20) return { roles, changed: false }
  let changed = false
  const next = roles.map((role) => {
    if (role.id !== 'role-lab-admin') return role
    if (!sameGrantIds(role.grantIds, LABORATORY_FIXTURE_BASE_GRANT_IDS)) return role
    changed = true
    return { ...role, grantIds: [...role.grantIds, ...PERSONNEL_FIXTURE_GRANT_IDS] }
  })
  return { roles: changed ? next : roles, changed }
}

/**
 * The seeded laboratory administrator receives org-structure grants once.
 * A role whose grant list was edited is left untouched, and saving a configuration does not grant anything.
 */
function attachFixtureOrgStructureGrants(record: MockState, roles: AccessRole[]): { roles: AccessRole[]; changed: boolean } {
  if (record.schemaVersion >= 21) return { roles, changed: false }
  let changed = false
  const next = roles.map((role) => {
    if (role.id !== 'role-lab-admin') return role
    if (!sameGrantIds(role.grantIds, LABORATORY_WITH_PERSONNEL_GRANT_IDS)) return role
    changed = true
    return { ...role, grantIds: [...role.grantIds, ...ORG_STRUCTURE_FIXTURE_GRANT_IDS] }
  })
  return { roles: changed ? next : roles, changed }
}

function ensurePersonnelCatalog(record: MockState): MockState {
  const grants = Array.isArray(record.grants) ? [...record.grants] : []
  let grantsChanged = false
  for (const definition of [...PERSONNEL_GRANT_DEFINITIONS, ...REGISTRY_GRANT_DEFINITIONS]) {
    if (!grants.some((grant) => grant.id === definition.id)) {
      grants.push({ id: definition.id, resource: definition.resource, action: definition.action })
      grantsChanged = true
    }
  }
  const withGrants = grantsChanged ? { ...record, grants } : record
  const ensured = ensureOrganizationWorkspaces(withGrants)
  return ensured
}

function normalizeRole(role: AccessRole, onChange: () => void): AccessRole {
  if (role && Array.isArray(role.delegationGrantIds)) return role
  onChange()
  const next: AccessRole = { ...role, delegationGrantIds: [] }
  return next
}
