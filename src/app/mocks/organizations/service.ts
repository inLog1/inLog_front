import { can, roleOrganizationIds } from '../../../entities/access/model/grants'
import { ensureOrganizationAdministrator } from './organization-admin-role'
import type { AccessRole, AccessScope } from '../../../entities/access/model/types'
import { principal, toSnapshot, type FlowResult } from '../auth/flow'
import type { MockOrganization, MockProject, MockState } from '../db/types'

/**
 * Management directory. It is not the workspace list.
 * listOrganizations still admits an organization when any operational grant reaches it,
 * so a person with tasks.read keeps a working selector.
 * This directory returns full organization requisites only for organizations.read
 * and projects only for projects.read.
 */

export type OrganizationContextMinimum = {
  id: number
  short_name: string
}

export type DirectoryOrganization = {
  id: number
  full_name: string
  short_name: string
  address: string
  inn: string
  kpp: string
  kind: 'laboratory' | 'customer'
  revision: number
  can_update: boolean
}

export type DirectoryProject = {
  id: number
  name: string
  reservoir: string
  organization_id: number
  revision: number
  can_update: boolean
  organization: OrganizationContextMinimum
}

export type DirectoryBody = {
  corporation_empty: boolean
  organizations_hidden: boolean
  create_organization: boolean
  organizations: DirectoryOrganization[]
  projects: DirectoryProject[]
  project_create_targets: OrganizationContextMinimum[]
  projects_concealed_organization_ids: number[]
}

export type OrganizationPatch = {
  fullName?: string
  shortName?: string
  address?: string
  inn?: string
  kpp?: string
  kind?: string
  expectedRevision: number | null
  id?: unknown
  corporationId?: unknown
  organizationId?: unknown
}

function storedDigits(value: string | undefined): string | null | undefined {
  if (value === undefined) return undefined
  const trimmed = value.trim()
  if (trimmed === '') return ''
  return /^\d+$/.test(trimmed) ? trimmed : null
}

export type ProjectPatch = {
  name?: string
  reservoir?: string
  expectedRevision: number | null
  id?: unknown
  corporationId?: unknown
  organizationId?: unknown
}

function fail(state: MockState, status: number, code: string): FlowResult {
  return { state, status, body: { code } }
}

export function objectRevision(revision: number | undefined): number {
  return typeof revision === 'number' && Number.isInteger(revision) && revision > 0 ? revision : 1
}

/** The installation id is authoritative. A corporation id from a URL or body is not. */
export function verifiedInstallationId(state: MockState): number | null {
  const explicit = state.installationCorporationId
  if (typeof explicit !== 'number' || !Number.isInteger(explicit) || explicit <= 0) return null
  if (state.corporation.id !== explicit) return null
  return explicit
}

function installationOrganizations(state: MockState, corporationId: number): MockOrganization[] {
  return state.organizations.filter((item) => item.corporationId === corporationId)
}

function installationProjects(state: MockState, corporationId: number): MockProject[] {
  const organizations = new Set(installationOrganizations(state, corporationId).map((item) => item.id))
  return state.projects.filter((item) => item.corporationId === corporationId && organizations.has(item.organizationId))
}

function organizationScope(organization: MockOrganization): AccessScope {
  return { type: 'organization', organizationId: organization.id, corporationId: organization.corporationId }
}

function projectScope(project: MockProject): AccessScope {
  return {
    type: 'project',
    projectId: project.id,
    organizationId: project.organizationId,
    corporationId: project.corporationId,
  }
}

function contextMinimum(organization: MockOrganization): OrganizationContextMinimum {
  return { id: organization.id, short_name: organization.shortName }
}

function canReadOrganizationRecord(state: MockState, userId: number, organization: MockOrganization): boolean {
  return can(toSnapshot(state), userId, 'organizations', 'read', organizationScope(organization))
}

function canUpdateOrganizationRecord(state: MockState, userId: number, organization: MockOrganization): boolean {
  return can(toSnapshot(state), userId, 'organizations', 'update', organizationScope(organization))
}

function canDeleteOrganizationRecord(state: MockState, userId: number, organization: MockOrganization): boolean {
  return can(toSnapshot(state), userId, 'organizations', 'delete', organizationScope(organization))
}

function canReadProjectRecord(state: MockState, userId: number, project: MockProject): boolean {
  return can(toSnapshot(state), userId, 'projects', 'read', projectScope(project))
}

function canUpdateProjectRecord(state: MockState, userId: number, project: MockProject): boolean {
  return can(toSnapshot(state), userId, 'projects', 'update', projectScope(project))
}

function canCreateProjectIn(state: MockState, userId: number, organization: MockOrganization): boolean {
  return can(toSnapshot(state), userId, 'projects', 'create', organizationScope(organization))
}

export function readDirectory(state: MockState, token: string | null): FlowResult {
  const who = principal(state, token)
  if (!who.ok) return who.result
  const corporationId = verifiedInstallationId(state)
  if (corporationId == null) return fail(state, 403, 'forbidden')
  const snapshot = toSnapshot(state)
  const userId = who.user.id
  const organizations = installationOrganizations(state, corporationId)
  const projects = installationProjects(state, corporationId)
  const readable = organizations.filter((organization) => canReadOrganizationRecord(state, userId, organization))
  const visibleProjects = projects.filter((project) => canReadProjectRecord(state, userId, project))
  const createTargets = organizations.filter((organization) => canCreateProjectIn(state, userId, organization))
  const named = new Set<number>([
    ...readable.map((organization) => organization.id),
    ...visibleProjects.map((project) => project.organizationId),
    ...createTargets.map((organization) => organization.id),
  ])
  const concealed = organizations
    .filter((organization) => named.has(organization.id))
    .filter((organization) => projects.some((project) =>
      project.organizationId === organization.id && !canReadProjectRecord(state, userId, project),
    ))
    .map((organization) => organization.id)
  const body: DirectoryBody = {
    corporation_empty: organizations.length === 0,
    organizations_hidden: organizations.length > 0 && readable.length === 0,
    create_organization: can(snapshot, userId, 'organizations', 'create', { type: 'corporation', corporationId }),
    organizations: readable.map((organization) => ({
      id: organization.id,
      full_name: organization.fullName,
      short_name: organization.shortName,
      address: organization.address,
      inn: organization.inn ?? '',
      kpp: organization.kpp ?? '',
      kind: organization.kind,
      revision: objectRevision(organization.revision),
      can_update: canUpdateOrganizationRecord(state, userId, organization),
    })),
    projects: visibleProjects.map((project) => {
      const organization = organizations.find((item) => item.id === project.organizationId)
      return {
        id: project.id,
        name: project.name,
        reservoir: project.reservoir ?? '',
        organization_id: project.organizationId,
        revision: objectRevision(project.revision),
        can_update: canUpdateProjectRecord(state, userId, project),
        organization: organization
          ? contextMinimum(organization)
          : { id: project.organizationId, short_name: '' },
      }
    }),
    project_create_targets: createTargets.map(contextMinimum),
    projects_concealed_organization_ids: concealed,
  }
  return { state, status: 200, body }
}

function identityRejected(supplied: unknown, current: number): boolean {
  if (supplied === undefined) return false
  return supplied !== current
}

export function updateOrganizationRecord(
  state: MockState,
  token: string | null,
  organizationId: number,
  patch: OrganizationPatch,
): FlowResult {
  const who = principal(state, token)
  if (!who.ok) return who.result
  const corporationId = verifiedInstallationId(state)
  if (corporationId == null) return fail(state, 403, 'forbidden')
  const organization = installationOrganizations(state, corporationId).find((item) => item.id === organizationId)
  if (!organization) return fail(state, 404, 'not_found')
  if (identityRejected(patch.id, organization.id)) return fail(state, 400, 'invalid_identity')
  if (identityRejected(patch.corporationId, organization.corporationId)) return fail(state, 400, 'invalid_identity')
  if (patch.organizationId !== undefined) return fail(state, 400, 'invalid_identity')
  if (!canUpdateOrganizationRecord(state, who.user.id, organization)) return fail(state, 403, 'forbidden')
  if (patch.expectedRevision == null) return fail(state, 400, 'invalid_revision')
  if (patch.expectedRevision !== objectRevision(organization.revision)) return fail(state, 409, 'stale_write')
  const fullName = patch.fullName === undefined ? organization.fullName : patch.fullName.trim()
  const shortName = patch.shortName === undefined ? organization.shortName : patch.shortName.trim()
  const address = patch.address === undefined ? organization.address : patch.address.trim()
  const inn = patch.inn === undefined ? (organization.inn ?? '') : storedDigits(patch.inn)
  const kpp = patch.kpp === undefined ? (organization.kpp ?? '') : storedDigits(patch.kpp)
  const kind = patch.kind === undefined ? organization.kind : patch.kind
  if (!fullName || !shortName || !address || inn == null || kpp == null) return fail(state, 400, 'invalid_organization')
  if (kind !== 'laboratory' && kind !== 'customer') return fail(state, 400, 'invalid_organization')
  const next: MockOrganization = {
    ...organization,
    fullName,
    shortName,
    address,
    inn,
    kpp,
    kind,
    revision: objectRevision(organization.revision) + 1,
  }
  const drafted: MockState = {
    ...state,
    organizations: state.organizations.map((item) => item.id === organization.id ? next : item),
  }
  const ensured = ensureOrganizationAdministrator(drafted, next, who.user.id)
  const saved = ensured?.state ?? drafted
  return {
    state: saved,
    status: 200,
    body: {
      id: next.id,
      full_name: next.fullName,
      short_name: next.shortName,
      address: next.address,
      inn: next.inn ?? '',
      kpp: next.kpp ?? '',
      kind: next.kind,
      revision: next.revision,
      corporation_id: next.corporationId,
      ...(ensured ? { administrator_role_id: ensured.roleId } : {}),
    },
  }
}

function scopeBelongsToOrganization(scope: AccessScope | undefined, organizationId: number): boolean {
  if (!scope || (scope.type !== 'organization' && scope.type !== 'project')) return false
  return scope.organizationId === organizationId
}

function roleAfterOrganizationRemoval(role: AccessRole, organizationId: number): AccessRole | null {
  if (role.ownerScope?.type !== 'organization') {
    if (scopeBelongsToOrganization(role.ownerScope, organizationId)) return null
    return role
  }
  const ids = roleOrganizationIds(role)
  if (!ids.includes(organizationId)) return role
  const remaining = ids.filter((id) => id !== organizationId)
  if (remaining.length === 0) return null
  const nextOwnerId = remaining.includes(role.ownerScope.organizationId) ? role.ownerScope.organizationId : remaining[0]
  const next: AccessRole = {
    ...role,
    ownerScope: { type: 'organization', organizationId: nextOwnerId, corporationId: role.ownerScope.corporationId },
  }
  if (remaining.length >= 2) next.organizationIds = remaining
  else delete next.organizationIds
  return next
}

/**
 * Removes one organization and the records that exist only inside it.
 * Update does not imply this. The organization administrator role does not receive it.
 */
export function deleteOrganizationRecord(
  state: MockState,
  token: string | null,
  organizationId: number,
): FlowResult {
  const who = principal(state, token)
  if (!who.ok) return who.result
  const corporationId = verifiedInstallationId(state)
  if (corporationId == null) return fail(state, 403, 'forbidden')
  const organization = installationOrganizations(state, corporationId).find((item) => item.id === organizationId)
  if (!organization) return fail(state, 404, 'not_found')
  if (!canDeleteOrganizationRecord(state, who.user.id, organization)) return fail(state, 403, 'forbidden')
  const projectIds = new Set(state.projects.filter((item) => item.organizationId === organizationId).map((item) => item.id))
  const taskIds = new Set(state.tasks.filter((item) => projectIds.has(item.projectId)).map((item) => item.id))
  const formIds = new Set(state.forms.filter((item) => item.organizationId === organizationId).map((item) => item.id))
  const sectionIds = new Set(state.sections.filter((item) => item.organizationId === organizationId).map((item) => item.id))
  return {
    state: {
      ...state,
      organizations: state.organizations.filter((item) => item.id !== organizationId),
      projects: state.projects.filter((item) => item.organizationId !== organizationId),
      memberships: state.memberships.filter((item) => item.organizationId !== organizationId),
      roles: state.roles.flatMap((item) => {
        const next = roleAfterOrganizationRemoval(item, organizationId)
        return next ? [next] : []
      }),
      assignments: state.assignments.filter((item) => !scopeBelongsToOrganization(item.scope, organizationId)),
      delegations: state.delegations.filter((item) => !scopeBelongsToOrganization(item.grant.scope, organizationId)),
      taskStatuses: state.taskStatuses.filter((item) => !projectIds.has(item.projectId)),
      taskTags: state.taskTags.filter((item) => !projectIds.has(item.projectId)),
      tasks: state.tasks.filter((item) => !projectIds.has(item.projectId)),
      taskComments: state.taskComments.filter((item) => !taskIds.has(item.taskId)),
      taskFiles: state.taskFiles.filter((item) => !taskIds.has(item.taskId)),
      constructorNodes: state.constructorNodes.filter((item) => item.organizationId !== organizationId),
      constructorTabs: state.constructorTabs.filter((item) => item.organizationId !== organizationId),
      constructorFields: state.constructorFields.filter((item) => item.organizationId !== organizationId),
      constructorRecords: state.constructorRecords.filter((item) => item.organizationId !== organizationId),
      constructorTemplates: (state.constructorTemplates ?? []).filter((item) => item.organizationId !== organizationId),
      constructorSetups: (state.constructorSetups ?? []).filter((item) => item.organizationId !== organizationId),
      sampleRegistrySettings: Object.fromEntries(Object.entries(state.sampleRegistrySettings ?? {}).filter(([key]) => Number(key) !== organizationId)),
      labRequestSettings: Object.fromEntries(Object.entries(state.labRequestSettings ?? {}).filter(([key]) => Number(key) !== organizationId)),
      labRequests: (state.labRequests ?? []).filter(item => item.organizationId !== organizationId),
      forms: state.forms.filter((item) => item.organizationId !== organizationId),
      formDrafts: state.formDrafts.filter((item) => !formIds.has(item.formId)),
      formVersions: state.formVersions.filter((item) => item.organizationId !== organizationId),
      formRecords: state.formRecords.filter((item) => item.organizationId !== organizationId),
      tableViews: state.tableViews.filter((item) => item.organizationId !== organizationId),
      sections: state.sections.filter((item) => item.organizationId !== organizationId),
      sectionDrafts: state.sectionDrafts.filter((item) => !sectionIds.has(item.sectionId)),
      sectionVersions: state.sectionVersions.filter((item) => item.organizationId !== organizationId),
      departments: state.departments.filter((item) => item.organizationId !== organizationId),
      workplaces: state.workplaces.filter((item) => item.organizationId !== organizationId),
      directoryDefinitions: state.directoryDefinitions.filter((item) => item.organizationId !== organizationId),
      directoryEntries: state.directoryEntries.filter((item) => item.organizationId !== organizationId),
      personnelConfigs: state.personnelConfigs.filter((item) => item.organizationId !== organizationId),
      employees: state.employees.filter((item) => item.organizationId !== organizationId),
      organizationWorkspaces: state.organizationWorkspaces.filter((item) => item.organizationId !== organizationId),
      directoryEmployees: (state.directoryEmployees ?? []).filter((item) => item.organizationId !== organizationId),
      ...(Array.isArray(state.requests)
        ? {
          requests: state.requests.filter((item) =>
            item.customerOrganizationId !== organizationId && item.executorOrganizationId !== organizationId,
          ),
        }
        : {}),
    },
    status: 200,
    body: { id: organizationId },
  }
}

export function updateProjectRecord(
  state: MockState,
  token: string | null,
  projectId: number,
  patch: ProjectPatch,
): FlowResult {
  const who = principal(state, token)
  if (!who.ok) return who.result
  const corporationId = verifiedInstallationId(state)
  if (corporationId == null) return fail(state, 403, 'forbidden')
  const project = installationProjects(state, corporationId).find((item) => item.id === projectId)
  if (!project) return fail(state, 404, 'not_found')
  if (identityRejected(patch.id, project.id)) return fail(state, 400, 'invalid_identity')
  if (identityRejected(patch.corporationId, project.corporationId)) return fail(state, 400, 'invalid_identity')
  if (identityRejected(patch.organizationId, project.organizationId)) return fail(state, 400, 'invalid_identity')
  if (!canUpdateProjectRecord(state, who.user.id, project)) return fail(state, 403, 'forbidden')
  if (patch.expectedRevision == null) return fail(state, 400, 'invalid_revision')
  if (patch.expectedRevision !== objectRevision(project.revision)) return fail(state, 409, 'stale_write')
  const name = patch.name === undefined ? project.name : patch.name.trim()
  const reservoir = patch.reservoir === undefined ? (project.reservoir ?? '') : patch.reservoir.trim()
  if (!name || (patch.reservoir !== undefined && !reservoir)) return fail(state, 400, 'invalid_project')
  const next: MockProject = {
    ...project,
    name,
    reservoir,
    revision: objectRevision(project.revision) + 1,
  }
  return {
    state: {
      ...state,
      projects: state.projects.map((item) => item.id === project.id ? next : item),
    },
    status: 200,
    body: {
      id: next.id,
      name: next.name,
      reservoir: next.reservoir,
      organization_id: next.organizationId,
      revision: next.revision,
    },
  }
}
