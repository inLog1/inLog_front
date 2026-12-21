import { platformApi } from '../../../shared/api/platformApi'
import type { AccessBatchAssignmentOptions, AccessDirectory, AccessRoleDetail, AccessRoleView, AccessUserDetail, AccessUsersPage, AccessUsersQueryEcho, AssignmentWrite, BatchAssignmentWrite, RoleDuplicateWrite, RoleWrite } from './directory'
import type { SessionAccess } from './types'

export type InstallationPhase = 'uninitialized' | 'owner-assigned' | 'configuring' | 'ready'

export type InstallationStatus = {
  phase: InstallationPhase
  schemaVersion: number
  /** Mock-only. True when another tab holds the writer lease. */
  writeLocked?: boolean
  /**
   * Mock-only. True when this environment has no cross-tab lock, so writes are refused.
   * It is not the same as another tab holding the lease.
   */
  writesUnavailable?: boolean
  /** Mock only. True when the installation has no corporation and no owner yet. */
  needsOwner?: boolean
}

export type AuthCapabilities = {
  authMode: 'local' | 'sso' | 'mixed'
  methods: Array<'local' | 'sso'>
  providerLabel: string | null
  startPath: string | null
  ssoConfigured: boolean
}

export const accessApi = platformApi.injectEndpoints({
  endpoints: (build) => ({
    getSessionAccess: build.query<SessionAccess, void>({
      query: () => 'session/access/',
      providesTags: ['SessionAccess'],
    }),
    getInstallationStatus: build.query<InstallationStatus, void>({
      query: () => 'installation/status/',
      providesTags: ['Installation'],
    }),
    getAuthCapabilities: build.query<AuthCapabilities, void>({
      query: () => 'authentication/capabilities/',
      providesTags: ['Capabilities'],
    }),
    /**
     * Proposed mock contract. The page calls these hooks only when apiMode is mock.
     */
    getAccessUsers: build.query<AccessUsersPage, AccessUsersQueryEcho>({
      query: (arg) => {
        const params = new URLSearchParams({
          organization: String(arg.organization),
          q: arg.q,
          page: String(arg.page),
          pageSize: String(arg.pageSize),
        })
        if (arg.role) params.set('role', arg.role)
        if (arg.unassigned) params.set('unassigned', '1')
        return `access/users/?${params.toString()}`
      },
      providesTags: ['AccessControl'],
    }),
    getAccessUser: build.query<AccessUserDetail, number>({
      query: (userId) => `access/users/${userId}/`,
      providesTags: ['AccessControl'],
    }),
    getAccessBatchAssignmentOptions: build.query<AccessBatchAssignmentOptions, number[]>({
      query: (userIds) => `access/assignment-options/?users=${userIds.join(',')}`,
      providesTags: ['AccessControl'],
    }),
    getAccessDirectory: build.query<AccessDirectory, { scope: 'organization'; organizationId: number | 'all' } | { scope: 'corporation' }>({
      query: (arg) => arg.scope === 'corporation'
        ? 'access/directory/?scope=corporation'
        : `access/directory/?organization=${arg.organizationId}`,
      providesTags: ['AccessControl'],
    }),
    getAccessRole: build.query<AccessRoleDetail, string>({
      query: (roleId) => `access/roles/${roleId}/`,
      providesTags: ['AccessControl'],
    }),
    createAccessRole: build.mutation<{ role: AccessRoleView }, RoleWrite>({
      query: (body) => ({ url: 'access/roles/', method: 'POST', body }),
      invalidatesTags: ['AccessControl', 'SessionAccess'],
    }),
    duplicateAccessRole: build.mutation<{ role: AccessRoleView }, RoleDuplicateWrite>({
      query: (body) => ({ url: 'access/roles/duplicate/', method: 'POST', body }),
      invalidatesTags: ['AccessControl', 'SessionAccess'],
    }),
    updateAccessRole: build.mutation<{ role: AccessRoleView }, { roleId: string; body: RoleWrite }>({
      query: ({ roleId, body }) => ({ url: `access/roles/${roleId}/`, method: 'PATCH', body }),
      invalidatesTags: ['AccessControl', 'SessionAccess', { type: 'Personnel', id: 'overview' }],
    }),
    deleteAccessRole: build.mutation<{ deleted: string }, { roleId: string; expectedAccessVersion?: number }>({
      query: ({ roleId, expectedAccessVersion }) => ({
        url: expectedAccessVersion == null
          ? `access/roles/${roleId}/`
          : `access/roles/${roleId}/?expectedAccessVersion=${expectedAccessVersion}`,
        method: 'DELETE',
      }),
      invalidatesTags: ['AccessControl', 'SessionAccess', { type: 'Personnel', id: 'overview' }],
    }),
    createAccessAssignment: build.mutation<{ assignment: AccessDirectory['assignments'][number]; idempotent: boolean }, AssignmentWrite>({
      query: (body) => ({ url: 'access/assignments/', method: 'POST', body }),
      invalidatesTags: ['AccessControl', 'SessionAccess', { type: 'Personnel', id: 'overview' }, { type: 'Personnel', id: 'list' }],
    }),
    createAccessBatchAssignment: build.mutation<{ assigned: number; unchanged: number }, BatchAssignmentWrite>({
      query: (body) => ({ url: 'access/assignments/batch/', method: 'POST', body }),
      invalidatesTags: ['AccessControl', 'SessionAccess', { type: 'Personnel', id: 'overview' }, { type: 'Personnel', id: 'list' }],
    }),
    revokeAccessAssignment: build.mutation<{ revoked: string }, { assignmentId: string; expectedAccessVersion?: number }>({
      query: ({ assignmentId, expectedAccessVersion }) => ({
        url: expectedAccessVersion == null
          ? `access/assignments/${assignmentId}/`
          : `access/assignments/${assignmentId}/?expectedAccessVersion=${expectedAccessVersion}`,
        method: 'DELETE',
      }),
      invalidatesTags: ['AccessControl', 'SessionAccess', { type: 'Personnel', id: 'overview' }],
    }),
  }),
})

export const {
  useGetSessionAccessQuery,
  useGetInstallationStatusQuery,
  useGetAuthCapabilitiesQuery,
  useGetAccessDirectoryQuery,
  useGetAccessUserQuery,
  useGetAccessBatchAssignmentOptionsQuery,
  useGetAccessUsersQuery,
  useGetAccessRoleQuery,
  useCreateAccessRoleMutation,
  useDuplicateAccessRoleMutation,
  useUpdateAccessRoleMutation,
  useDeleteAccessRoleMutation,
  useCreateAccessAssignmentMutation,
  useCreateAccessBatchAssignmentMutation,
  useRevokeAccessAssignmentMutation,
} = accessApi
