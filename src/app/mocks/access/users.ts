import { can, canManageAssignment, effectiveGrants, hasCorporateSuperadmin, hasInstallationCapability, installationCorporationId, roleDefinitionScopes, roleOrganizationIds, roleOwnerScope, rolePlacementDenial, scopeCovers, scopeIsCanonical } from '../../../entities/access/model/grants'
import { isOfferedPermission } from '../../../entities/access/model/permission-catalog'
import type {
  AccessGrantView,
  AccessBatchAssignmentOptions,
  AccessUserDetail,
  AccessUserPermissionSource,
  AccessUserRoleChoice,
  AccessUserRow,
  AccessUsersPage,
  BatchAssignmentWrite,
} from '../../../entities/access/model/directory'
import type { AccessRole, AccessScope, AccessSnapshot } from '../../../entities/access/model/types'
import type { FlowResult } from '../auth/flow'
import { principal, toSnapshot } from '../auth/flow'
import type { MockState, MockUser } from '../db/types'
import { assignmentCanBeRevoked, createAssignment } from './service'

const PAGE_SIZE_DEFAULT = 20
const PAGE_SIZE_MAX = 50
const QUERY_MAX = 200

function fail(state: MockState, status: number, code: string): FlowResult {
  return { state, status, body: { code } }
}

function fullName(user: MockUser): string {
  return [user.surname, user.name, user.patronymic].filter(Boolean).join(' ')
}

function organizationOf(scope: AccessScope): number | null {
  if (scope.type === 'organization' || scope.type === 'project') return scope.organizationId
  return null
}

function appliesToOrganization(scope: AccessScope, organizationId: number | 'all'): boolean {
  return organizationId === 'all' || scope.type === 'corporation' || organizationOf(scope) === organizationId
}

function memberOf(state: MockState, userId: number, organizationId: number): boolean {
  return state.memberships.some((item) => item.userId === userId && item.organizationId === organizationId)
}

function reviewsCorporation(snapshot: AccessSnapshot, actorId: number): boolean {
  const corporationId = installationCorporationId(snapshot)
  return corporationId != null && hasInstallationCapability(snapshot, actorId, corporationId)
}

function canReadUsers(snapshot: AccessSnapshot, actorId: number, scope: AccessScope): boolean {
  if (!scopeIsCanonical(scope, snapshot.projects, snapshot.organizations, installationCorporationId(snapshot))) return false
  if (scope.type === 'own') return false
  if (hasInstallationCapability(snapshot, actorId, scope.corporationId)) return true
  return can(snapshot, actorId, 'access-users', 'read', scope)
}

function readableOrganizations(state: MockState, actorId: number) {
  const snapshot = toSnapshot(state)
  const corporationId = installationCorporationId(snapshot)
  if (corporationId == null) return []
  return state.organizations.filter((organization) =>
    organization.corporationId === corporationId
    && canReadUsers(snapshot, actorId, {
      type: 'organization',
      organizationId: organization.id,
      corporationId,
    }),
  )
}

function assignmentVisible(state: MockState, actorId: number, scope: AccessScope): boolean {
  return canReadUsers(toSnapshot(state), actorId, scope)
}

function grantViews(state: MockState, ids: readonly string[]): AccessGrantView[] {
  return ids.flatMap((id) => {
    const grant = state.grants.find((item) => item.id === id)
    if (!grant) return []
    return [{
      id: grant.id,
      resource: grant.resource,
      action: grant.action,
      offered: isOfferedPermission(grant.resource, grant.action),
    }]
  })
}

function roleVisible(state: MockState, actorId: number, role: AccessRole): boolean {
  const snapshot = toSnapshot(state)
  const homes = roleDefinitionScopes(role, snapshot)
  return homes.some((scope) => can(snapshot, actorId, 'roles', 'read', scope) || canManageAssignment(snapshot, actorId, scope))
}

function recipientAllowed(state: MockState, actorId: number, userId: number, scope: AccessScope): boolean {
  const user = state.users.find((item) => item.id === userId)
  if (!user) return false
  const snapshot = toSnapshot(state)
  if (scope.type === 'corporation') return hasInstallationCapability(snapshot, actorId, scope.corporationId)
  const organizationId = organizationOf(scope)
  if (organizationId == null || scope.type === 'own') return false
  if (memberOf(state, userId, organizationId)) return true
  return hasInstallationCapability(snapshot, actorId, scope.corporationId)
}

function assignableScopes(state: MockState, actorId: number, userId: number): AccessScope[] {
  const snapshot = toSnapshot(state)
  const corporationId = installationCorporationId(snapshot)
  if (corporationId == null) return []
  const scopes: AccessScope[] = []
  const corporation = { type: 'corporation' as const, corporationId }
  if (canManageAssignment(snapshot, actorId, corporation) && recipientAllowed(state, actorId, userId, corporation)) {
    scopes.push(corporation)
  }
  for (const organization of readableOrganizations(state, actorId)) {
    const organizationScope: AccessScope = {
      type: 'organization',
      organizationId: organization.id,
      corporationId,
    }
    if (canManageAssignment(snapshot, actorId, organizationScope) && recipientAllowed(state, actorId, userId, organizationScope)) {
      scopes.push(organizationScope)
    }
    for (const project of state.projects.filter((item) => item.organizationId === organization.id && item.corporationId === corporationId)) {
      const projectScope: AccessScope = {
        type: 'project',
        projectId: project.id,
        organizationId: project.organizationId,
        corporationId,
      }
      if (canManageAssignment(snapshot, actorId, projectScope) && recipientAllowed(state, actorId, userId, projectScope)) {
        scopes.push(projectScope)
      }
    }
  }
  return scopes
}

function userTouchesOrganization(state: MockState, actorId: number, userId: number, organizationId: number): boolean {
  if (memberOf(state, userId, organizationId)) return true
  return state.assignments.some((item) =>
    item.userId === userId
    && organizationOf(item.scope) === organizationId
    && assignmentVisible(state, actorId, item.scope),
  )
}

function userVisible(state: MockState, actorId: number, user: MockUser): boolean {
  if (reviewsCorporation(toSnapshot(state), actorId)) return true
  return readableOrganizations(state, actorId).some((organization) =>
    userTouchesOrganization(state, actorId, user.id, organization.id),
  )
}

function rowFor(state: MockState, actorId: number, user: MockUser): AccessUserRow {
  const snapshot = toSnapshot(state)
  const readable = new Set(readableOrganizations(state, actorId).map((item) => item.id))
  return {
    id: user.id,
    fullName: fullName(user),
    email: user.email,
    status: user.status,
    corporateSuperadmin: hasCorporateSuperadmin(snapshot, user.id),
    organizations: state.organizations
      .filter((organization) => readable.has(organization.id) && memberOf(state, user.id, organization.id))
      .map((organization) => ({ id: organization.id, shortName: organization.shortName })),
    assignments: state.assignments
      .filter((item) => item.userId === user.id && assignmentVisible(state, actorId, item.scope))
      .map((item) => {
        const role = state.roles.find((role) => role.id === item.roleId)
        return {
          id: item.id,
          userId: item.userId,
          userName: fullName(user),
          roleId: item.roleId,
          roleName: role?.displayName ?? item.roleId,
          roleArea: role ? readableRoleArea(snapshot, actorId, role) : null,
          scope: item.scope,
          canRevoke: assignmentCanBeRevoked(state, actorId, item.scope),
        }
      }),
  }
}

function readableRoleArea(snapshot: AccessSnapshot, actorId: number, role: AccessRole) {
  const owner = roleOwnerScope(role, snapshot)
  if (!owner || !roleDefinitionScopes(role, snapshot).some((scope) => can(snapshot, actorId, 'roles', 'read', scope))) return null
  return owner.type === 'corporation' ? 'corporation' : 'organization'
}

function permissionPairs(grants: readonly { resource: string; action: string }[]) {
  return grants.map(({ resource, action }) => ({ resource, action }))
}

function accessInReviewScopes(
  state: MockState,
  snapshot: AccessSnapshot,
  actorId: number,
  user: MockUser,
  corporationId: number,
  listed: ReturnType<typeof catalogs>,
): AccessUserDetail['effectiveAccess'] {
  const scopes: AccessScope[] = [
    { type: 'corporation', corporationId },
    ...listed.organizations.map(({ id }): AccessScope => ({ type: 'organization', organizationId: id, corporationId })),
    ...listed.projects.map(({ id, organizationId }): AccessScope => ({ type: 'project', projectId: id, organizationId, corporationId })),
  ]
  const system = permissionPairs(effectiveGrants({ ...snapshot, assignments: [] }, user.id))
  const assignments = state.assignments.flatMap((assignment) => {
    if (assignment.userId !== user.id) return []
    const role = state.roles.find((item) => item.id === assignment.roleId)
    if (!role) return []
    return [{
      scope: assignment.scope,
      grants: permissionPairs(grantViews(state, role.grantIds)),
      role,
      visible: canReadUsers(snapshot, actorId, assignment.scope),
    }]
  })
  return scopes.filter((scope) => canReadUsers(snapshot, actorId, scope)).map((scope) => {
    const sources: AccessUserPermissionSource[] = []
    const restricted: AccessUserPermissionSource['grants'] = []
    if (user.status === 'blocked') return { scope, sources }
    if (system.length > 0) sources.push({ kind: 'system', grants: system })
    for (const assignment of assignments) {
      if (
        assignment.grants.length === 0
        || !scopeCovers(assignment.scope, scope, snapshot.projects, snapshot.organizations, corporationId)
      ) continue
      if (assignment.visible) {
        if (sources.some((source) => source.roleId === assignment.role.id)) continue
        sources.push({
          kind: 'role',
          roleId: assignment.role.id,
          roleName: assignment.role.displayName,
          roleArea: readableRoleArea(snapshot, actorId, assignment.role),
          grants: assignment.grants,
        })
      } else {
        restricted.push(...assignment.grants)
      }
    }
    if (restricted.length > 0) sources.push({ kind: 'restricted', grants: restricted })
    return { scope, sources }
  })
}

function catalogs(state: MockState, actorId: number) {
  const readable = readableOrganizations(state, actorId)
  const ids = new Set(readable.map((item) => item.id))
  return {
    organizations: readable.map((item) => ({ id: item.id, shortName: item.shortName })),
    projects: state.projects
      .filter((project) => ids.has(project.organizationId))
      .map((project) => ({ id: project.id, name: project.name, organizationId: project.organizationId })),
  }
}

function parsePage(value: string | null, fallback: number, max: number): number | null {
  if (value == null || value === '') return fallback
  if (!/^[1-9]\d*$/.test(value)) return null
  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed) || parsed > max) return null
  return parsed
}

function roleChoices(state: MockState, actorId: number, userId: number): AccessUserRoleChoice[] {
  const snapshot = toSnapshot(state)
  const scopes = assignableScopes(state, actorId, userId)
  return state.roles.flatMap((role) => {
    const owner = roleOwnerScope(role, snapshot)
    if (!owner) return []
    const evaluated = scopes.map((scope) => {
      const reason = rolePlacementDenial(snapshot, actorId, role, scope, userId)
      return { scope, assignable: reason == null, reason }
    })
    if (evaluated.length === 0) return []
    const applicable = evaluated.some((item) => item.reason !== 'scope_expansion')
    if (!applicable) return []
    if (!roleVisible(state, actorId, role) && !evaluated.some((item) => item.assignable)) return []
    return [{
      id: role.id,
      displayName: role.displayName,
      description: role.description ?? '',
      ownerScope: owner,
      organizationIds: roleOrganizationIds(role),
      operational: grantViews(state, role.grantIds),
      hasDelegation: (role.delegationGrantIds ?? []).length > 0,
      scopes: evaluated,
    }]
  })
}

export function readUsers(
  state: MockState,
  token: string | null,
  query: { organization: string | null; q: string | null; page: string | null; pageSize: string | null; role?: string | null; unassigned?: boolean },
): FlowResult {
  const who = principal(state, token)
  if (!who.ok) return who.result
  const snapshot = toSnapshot(state)
  const corporationId = installationCorporationId(snapshot)
  if (corporationId == null) return fail(state, 403, 'forbidden')
  const readable = readableOrganizations(state, who.user.id)
  if (!reviewsCorporation(snapshot, who.user.id) && readable.length === 0) return fail(state, 403, 'forbidden')

  const rawOrganization = query.organization?.trim() ?? ''
  let organization: number | 'all' = 'all'
  if (rawOrganization !== '' && rawOrganization !== 'all') {
    if (!/^[1-9]\d*$/.test(rawOrganization)) return fail(state, 400, 'invalid_organization')
    const organizationId = Number(rawOrganization)
    const found = state.organizations.find((item) => item.id === organizationId && item.corporationId === corporationId)
    if (!found) return fail(state, 404, 'not_found')
    if (!readable.some((item) => item.id === organizationId)) return fail(state, 403, 'forbidden')
    organization = organizationId
  }

  const q = (query.q ?? '').trim()
  const role = query.role || undefined
  if (q.length > QUERY_MAX || (role?.length ?? 0) > QUERY_MAX || (role && query.unassigned)) {
    return fail(state, 400, 'invalid_query')
  }
  const page = parsePage(query.page, 1, 10_000)
  const pageSize = parsePage(query.pageSize, PAGE_SIZE_DEFAULT, PAGE_SIZE_MAX)
  if (page == null || pageSize == null) return fail(state, 400, 'invalid_page')

  const needle = q.toLocaleLowerCase('ru')
  const visible = state.users
    .filter((user) => userVisible(state, who.user.id, user))
    .filter((user) => organization === 'all' || userTouchesOrganization(state, who.user.id, user.id, organization))
  const visibleIds = new Set(visible.map(({ id }) => id))
  const applicable = state.assignments.filter((item) =>
    visibleIds.has(item.userId)
    && appliesToOrganization(item.scope, organization)
    && canReadUsers(snapshot, who.user.id, item.scope),
  )
  const filteredIds = new Set(applicable.filter((item) => !role || item.roleId === role).map((item) => item.userId))
  const roleIds = new Set(applicable.map((item) => item.roleId))
  const matched = visible
    .filter((user) => {
      if (role) return filteredIds.has(user.id)
      return !query.unassigned || !filteredIds.has(user.id)
    })
    .filter((user) => {
      if (needle.length === 0) return true
      const haystack = `${fullName(user)} ${user.email}`.toLocaleLowerCase('ru')
      return haystack.includes(needle)
    })
    .sort((left, right) => fullName(left).localeCompare(fullName(right), 'ru'))

  const listed = catalogs(state, who.user.id)
  const body: AccessUsersPage = {
    accessVersion: state.accessVersion,
    corporationId,
    coverage: reviewsCorporation(snapshot, who.user.id) ? 'corporation' : 'granted',
    organizations: listed.organizations,
    projects: listed.projects,
    query: { organization, q, page, pageSize, ...(role ? { role } : {}), ...(query.unassigned ? { unassigned: true } : {}) },
    count: matched.length,
    users: matched.slice((page - 1) * pageSize, (page - 1) * pageSize + pageSize).map((user) => rowFor(state, who.user.id, user)),
    roleOptions: state.roles.filter((role) => roleIds.has(role.id)).map(({ id, displayName }) => ({ id, displayName })),
    canAssign: canManageAssignment(snapshot, who.user.id, { type: 'corporation', corporationId }) || readable.some((organization) =>
      canManageAssignment(snapshot, who.user.id, { type: 'organization', corporationId, organizationId: organization.id })
      || state.projects.some((project) => project.organizationId === organization.id && canManageAssignment(
        snapshot, who.user.id, { type: 'project', corporationId, organizationId: organization.id, projectId: project.id },
      )),
    ),
  }
  return { state, status: 200, body }
}

export function readUser(state: MockState, token: string | null, userId: number): FlowResult {
  const who = principal(state, token)
  if (!who.ok) return who.result
  const snapshot = toSnapshot(state)
  const corporationId = installationCorporationId(snapshot)
  if (corporationId == null) return fail(state, 403, 'forbidden')
  const readable = readableOrganizations(state, who.user.id)
  if (!reviewsCorporation(snapshot, who.user.id) && readable.length === 0) return fail(state, 403, 'forbidden')
  const user = state.users.find((item) => item.id === userId)
  if (!user || !userVisible(state, who.user.id, user)) return fail(state, 404, 'not_found')
  const choices = roleChoices(state, who.user.id, user.id)
  const listed = catalogs(state, who.user.id)
  const body: AccessUserDetail = {
    accessVersion: state.accessVersion,
    corporationId,
    coverage: reviewsCorporation(snapshot, who.user.id) ? 'corporation' : 'granted',
    organizations: listed.organizations,
    projects: listed.projects,
    user: rowFor(state, who.user.id, user),
    canAssign: choices.some((choice) => choice.scopes.some((item) => item.assignable)),
    roleChoices: choices,
    effectiveAccess: accessInReviewScopes(state, snapshot, who.user.id, user, corporationId, listed),
  }
  return { state, status: 200, body }
}

export function readBatchUserIds(value: unknown): number[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > PAGE_SIZE_DEFAULT) return null
  if (!value.every((id): id is number => typeof id === 'number' && Number.isSafeInteger(id) && id > 0)) return null
  return new Set(value).size === value.length ? value : null
}

function checkBatchRecipients(state: MockState, token: string | null, userIds: number[]) {
  const who = principal(state, token)
  if (!who.ok) return who
  const snapshot = toSnapshot(state)
  if (!reviewsCorporation(snapshot, who.user.id) && readableOrganizations(state, who.user.id).length === 0) {
    return { ok: false as const, result: fail(state, 403, 'forbidden') }
  }
  if (userIds.some((id) => !state.users.some((user) => user.id === id && userVisible(state, who.user.id, user)))) {
    return { ok: false as const, result: fail(state, 404, 'not_found') }
  }
  return who
}

export function readBatchAssignmentOptions(state: MockState, token: string | null, userIds: number[]): FlowResult {
  const who = checkBatchRecipients(state, token, userIds)
  if (!who.ok) return who.result
  const [first, ...rest] = userIds.map((id) => roleChoices(state, who.user.id, id))
  const roleChoicesForEveryone = (first ?? []).flatMap((choice) => {
    const scopes = choice.scopes.filter((item) => item.assignable && rest.every((choices) =>
      choices.find((role) => role.id === choice.id)?.scopes.some((other) =>
        other.assignable && JSON.stringify(other.scope) === JSON.stringify(item.scope),
      ),
    ))
    return scopes.length ? [{ ...choice, scopes }] : []
  })
  const body: AccessBatchAssignmentOptions = {
    ...catalogs(state, who.user.id),
    accessVersion: state.accessVersion,
    roleChoices: roleChoicesForEveryone,
  }
  return { state, status: 200, body }
}

export function createBatchAssignment(state: MockState, token: string | null, write: BatchAssignmentWrite): FlowResult {
  const who = checkBatchRecipients(state, token, write.userIds)
  if (!who.ok) return who.result
  if (write.expectedAccessVersion !== state.accessVersion) return fail(state, 409, 'stale_write')
  let next = state
  let assigned = 0
  for (const userId of write.userIds) {
    const result = createAssignment(next, token, {
      userId,
      roleId: write.roleId,
      scope: write.scope,
      expectedAccessVersion: next.accessVersion,
    })
    if (result.status !== 201 && result.status !== 200) return { ...result, state }
    if (result.status === 201) assigned += 1
    next = result.state
  }
  return { state: next, status: 200, body: { assigned, unchanged: write.userIds.length - assigned } }
}
