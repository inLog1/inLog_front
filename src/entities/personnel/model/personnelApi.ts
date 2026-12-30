import { platformApi } from '../../../shared/api/platformApi'
import {
  beginDirectoryQueryAccess,
  currentDirectoryQuerySession,
  settleDirectoryQueryAccess,
} from './directory-query'
import { parseCorporateOverview, type CorporateOverview } from './overview'
import type { OrgSchemeLayout, OrgSchemePosition } from './org-scheme'
import type { OrgStructureConfig } from './org-structure'
import type {
  AdmissionResponse,
  CourseListResponse,
  DocumentResponse,
  ScheduleKind,
  ScheduleResponse,
} from './record-views'
import type { CoursePeriodicity, TrainingCourse } from './types'
import type {
  DirectoryCatalogSection,
  DirectoryDefinition,
  DirectoryField,
  DirectoryPermissions,
  DirectorySource,
  PersonnelAccessRule,
  PersonnelBlock,
  PersonnelConfig,
  PersonnelField,
  PersonnelFieldConstraints,
  PersonnelFieldOrigin,
  PersonnelPermissions,
  PersonnelRepeatRow,
  PersonnelScheduleView,
  PersonnelSectionView,
  PersonnelTab,
  PersonnelValue,
  ReferenceOption,
} from './types'

export type DirectoryOptions = {
  directoryId: string
  title: string
  archived: boolean
  canAdd: boolean
  source: DirectorySource
  fields: DirectoryField[]
  records: ReferenceOption[]
}

export type PersonnelConfigResponse = {
  initialized: boolean
  canInitialize: boolean
  config?: PersonnelConfig
  options?: Record<string, DirectoryOptions>
  permissions?: PersonnelPermissions
  accessRoles?: {
    id: string
    displayName: string
    personnel?: { read: boolean; create: boolean; update: boolean; archive: boolean }
  }[]
  occupiedFieldIds?: string[]
  viewer?: { roleIds: string[]; superadmin: boolean }
}

export type EmployeeCard = {
  id: string
  organizationId: number
  revision: number
  archived: boolean
  source: 'manual' | 'integration'
  sourceId: string | null
  externalId: string | null
  accountVisible: boolean
  account: { id: number; email: string; name: string } | null
  roles: { id: string; displayName: string; assignmentId: string }[] | null
  values: Record<string, PersonnelValue>
  rows?: PersonnelRepeatRow[]
  references: Record<string, ReferenceOption>
  permissions: PersonnelPermissions
  editableFieldIds?: string[]
}

export type EmployeeListSummary = {
  name: string
  email: string
  personnelNumber: string
  position: string
  positionId: string
  department: string
  departmentId: string
  qualification: string
  qualificationId: string
  certificationUntil: string
}

export type EmployeeListResponse = {
  initialized: boolean
  columns: string[]
  fields: PersonnelField[]
  employees: {
    id: string
    revision: number
    archived: boolean
    cells: Record<string, string>
    marks: Record<string, 'archived' | 'missing' | null>
    summary: EmployeeListSummary
  }[]
  permissions: PersonnelPermissions
}

export type DirectoryView = DirectoryDefinition & {
  permissions: DirectoryPermissions
}

export type DirectoryListResponse = {
  initialized: boolean
  canInitialize: boolean
  permissions: DirectoryPermissions
  directories: DirectoryView[]
}

function appendDirectoryRecord(
  options: Record<string, DirectoryOptions> | undefined,
  directoryId: string,
  record: ReferenceOption,
) {
  if (!options) return
  for (const bucket of Object.values(options)) {
    if (bucket.directoryId !== directoryId) continue
    if (bucket.records.some((item) => item.id === record.id)) return
    bucket.records.push(record)
  }
}

export type DirectoryRecord = {
  id: string
  revision: number
  archived: boolean
  label: string
  name?: string
  code?: string
  parentId?: string | null
  parentLabel?: string | null
  departmentId?: string | null
  departmentLabel?: string | null
  values?: Record<string, string>
}

export type OrgStructureSnapshot = {
  organizationId: number
  persisted: boolean
  headcountVisible: boolean
  config: OrgStructureConfig
  permissions: {
    read: boolean
    create: boolean
    update: boolean
    archive: boolean
    configure: boolean
    delete: boolean
    personnel: boolean
    workplaces: boolean
  }
  nodes: Array<{
    id: string
    name: string
    code: string
    kindId: string | null
    parentId: string | null
    revision: number
    archived: boolean
    staffCount: number | null
    attributes: Record<string, string>
    directActual: number
    aggregatedActual: number
    aggregatedStaff: number | null
    occupancy: number | null
    childDepartments: number
    workplaceCount: number
    employeeCount: number
  }>
  workplaces: Array<{ id: string; name: string; departmentId: string | null; revision: number; archived: boolean }>
  employees: Array<{
    id: string
    name: string
    lastName: string
    firstName: string
    position: string
    photo: string | null
    departmentId: string | null
    workplaceId: string | null
    departmentIds: string[]
    workplaceIds: string[]
  }>
  schemeLayout: OrgSchemeLayout
  directories: Array<{ key: string; title: string; records: Array<{ id: string; label: string; archived: boolean }> }>
  totals: { staff: number | null; actual: number; occupancy: number | null }
  departmentDirectoryId: string
  workplaceDirectoryId: string
}

export type DirectoryDetailResponse = {
  directory: DirectoryView
  records: DirectoryRecord[]
  usedFieldIds: string[]
  permissions: DirectoryPermissions
}

export type ConfigWrite = {
  organizationId: number
  expectedRevision: number
  tabs: Array<Pick<PersonnelTab, 'id' | 'label' | 'order'> & Partial<Pick<PersonnelTab, 'visible' | 'archived' | 'access' | 'builtinKey'>>>
  blocks?: Array<Pick<PersonnelBlock, 'id' | 'tabId' | 'label' | 'kind' | 'order' | 'visible' | 'archived'> & { access?: PersonnelAccessRule }>
  fields: Array<Pick<PersonnelField, 'id' | 'label' | 'tabId' | 'group' | 'type' | 'directoryKey' | 'required' | 'visible' | 'archived' | 'order'> & {
    blockId?: string | null
    constraints?: PersonnelFieldConstraints | null
    access?: PersonnelAccessRule
    origin?: PersonnelFieldOrigin
  }>
  columns: string[]
  sectionViews?: Array<Pick<PersonnelSectionView, 'id' | 'label' | 'order' | 'visible'>>
  tableConfigs?: PersonnelConfig['tableConfigs']
  scheduleViews?: Array<Pick<PersonnelScheduleView, 'id' | 'label' | 'order' | 'visible'> & { access?: PersonnelAccessRule }>
}

export const CORPORATE_OVERVIEW_TAG = { type: 'Personnel' as const, id: 'overview' }

export type OrgImportResult = {
  committed: boolean
  errors: Array<{ code: string; row?: number; detail?: string }>
  rows: Array<{ name: string; code: string; kindLabel: string | null; parentName: string | null; depth: number }>
}

export function personnelError(error: unknown): { code: string; fieldId?: string; reasons: string[] } {
  if (!error || typeof error !== 'object' || !('data' in error)) return { code: 'generic', reasons: [] }
  const data = (error as { data?: { code?: unknown; fieldId?: unknown; reasons?: unknown } }).data
  return {
    code: typeof data?.code === 'string' ? data.code : 'generic',
    fieldId: typeof data?.fieldId === 'string' ? data.fieldId : undefined,
    reasons: Array.isArray(data?.reasons) ? data.reasons.filter((item): item is string => typeof item === 'string') : [],
  }
}

export const personnelApi = platformApi.injectEndpoints({
  endpoints: (build) => ({
    getDirectories: build.query<DirectoryListResponse, { organizationId: number }>({
      query: ({ organizationId }) => `directories/?organization=${organizationId}`,
      providesTags: (_result, _error, arg) => [{ type: 'Directories', id: `org-${arg.organizationId}` }],
    }),
    getDirectory: build.query<DirectoryDetailResponse, { organizationId: number; directoryId: string }>({
      async queryFn({ organizationId, directoryId }, _api, _extraOptions, baseQuery) {
        const startedSession = currentDirectoryQuerySession()
        const generation = beginDirectoryQueryAccess({ organizationId, directoryId, startedSession })
        const result = await baseQuery(`directories/${directoryId}/?organization=${organizationId}`)
        if (result.error) {
          settleDirectoryQueryAccess(
            { organizationId, directoryId, startedSession, generation },
            { ok: false, error: result.error },
          )
          return { error: result.error }
        }
        settleDirectoryQueryAccess(
          { organizationId, directoryId, startedSession, generation },
          { ok: true, data: result.data },
        )
        return { data: result.data as DirectoryDetailResponse }
      },
      providesTags: (_result, _error, arg) => [{ type: 'Directories', id: arg.directoryId }],
    }),
    createDirectoryDefinition: build.mutation<
      DirectoryDefinition,
      {
        organizationId: number
        title: string
        description?: string
        section?: DirectoryCatalogSection
        sections?: DirectoryCatalogSection[]
      }
    >({
      query: ({ organizationId, title, description, section, sections }) => ({
        url: 'directories/',
        method: 'POST',
        body: {
          organizationId,
          title,
          description: description ?? '',
          ...(sections?.length ? { sections } : { section: section ?? 'other' }),
        },
      }),
      invalidatesTags: (_result, _error, arg) => [{ type: 'Directories', id: `org-${arg.organizationId}` }],
    }),
    createDirectoryRecord: build.mutation<DirectoryRecord, { directoryId: string; body: Record<string, unknown> }>({
      query: ({ directoryId, body }) => ({ url: `directories/${directoryId}/records/`, method: 'POST', body }),
      invalidatesTags: (_result, _error, arg) => [{ type: 'Directories' }, { type: 'Directories', id: arg.directoryId }],
      async onQueryStarted(arg, { dispatch, queryFulfilled, getState }) {
        try {
          const { data: created } = await queryFulfilled
          const organizationId = typeof arg.body.organizationId === 'number' ? arg.body.organizationId : null
          if (organizationId == null) return
          const record: ReferenceOption = {
            id: created.id,
            label: created.label,
            archived: created.archived,
            ...(created.departmentId != null ? { departmentId: created.departmentId } : {}),
          }
          dispatch(
            personnelApi.util.updateQueryData('getPersonnelConfig', { organizationId }, (draft) => {
              appendDirectoryRecord(draft.options, arg.directoryId, record)
            }),
          )
          for (const args of personnelApi.util.selectCachedArgsForQuery(getState(), 'getEmployee')) {
            if (args.organizationId !== organizationId) continue
            dispatch(
              personnelApi.util.updateQueryData('getEmployee', args, (draft) => {
                appendDirectoryRecord(draft.options, arg.directoryId, record)
              }),
            )
          }
        } catch {
          // invalidatesTags will refetch if the optimistic patch is skipped
        }
      },
    }),
    updateDirectoryRecord: build.mutation<DirectoryRecord, { directoryId: string; recordId: string; body: Record<string, unknown> }>({
      query: ({ directoryId, recordId, body }) => ({ url: `directories/${directoryId}/records/${recordId}/`, method: 'PATCH', body }),
      invalidatesTags: [{ type: 'Directories' }, { type: 'Personnel' }],
    }),
    archiveDirectoryRecord: build.mutation<DirectoryRecord, { directoryId: string; recordId: string; body: Record<string, unknown> }>({
      query: ({ directoryId, recordId, body }) => ({ url: `directories/${directoryId}/records/${recordId}/archive/`, method: 'POST', body }),
      invalidatesTags: [{ type: 'Directories' }, { type: 'Personnel' }],
    }),
    deleteDirectoryRecord: build.mutation<{ id: string }, { organizationId: number; directoryId: string; recordId: string; expectedRevision: number }>({
      query: ({ organizationId, directoryId, recordId, expectedRevision }) => ({
        url: `directories/${directoryId}/records/${recordId}/?organization=${organizationId}&expectedRevision=${expectedRevision}`,
        method: 'DELETE',
      }),
      invalidatesTags: (_result, _error, arg) => [
        { type: 'Directories', id: arg.directoryId },
        { type: 'OrgStructure', id: arg.organizationId },
        { type: 'Personnel', id: 'list' },
      ],
    }),
    updateDirectoryDefinition: build.mutation<DirectoryDefinition, { directoryId: string; body: Record<string, unknown> }>({
      query: ({ directoryId, body }) => ({ url: `directories/${directoryId}/`, method: 'PATCH', body }),
      invalidatesTags: [
        { type: 'Directories' },
        { type: 'Personnel' },
      ],
    }),
    deleteDirectoryDefinition: build.mutation<
      { id: string },
      { organizationId: number; directoryId: string; expectedRevision: number }
    >({
      query: ({ organizationId, directoryId, expectedRevision }) => ({
        url: `directories/${directoryId}/?organization=${organizationId}&expectedRevision=${expectedRevision}`,
        method: 'DELETE',
      }),
      invalidatesTags: (_result, _error, arg) => [
        { type: 'Directories', id: `org-${arg.organizationId}` },
        { type: 'Directories', id: arg.directoryId },
        { type: 'Personnel' },
      ],
    }),
    initializePersonnelWorkspace: build.mutation<{ initialized: boolean }, { organizationId: number }>({
      query: (body) => ({ url: 'personnel/workspace/', method: 'POST', body }),
      invalidatesTags: [{ type: 'Personnel' }, { type: 'Directories' }],
    }),
    getPersonnelConfig: build.query<PersonnelConfigResponse, { organizationId: number }>({
      query: ({ organizationId }) => `personnel/config/?organization=${organizationId}`,
      providesTags: (_result, _error, arg) => [
        { type: 'Personnel', id: 'config' },
        { type: 'Personnel', id: `config-${arg.organizationId}` },
      ],
    }),
    updatePersonnelConfig: build.mutation<PersonnelConfigResponse, ConfigWrite>({
      query: (body) => ({ url: 'personnel/config/', method: 'PUT', body }),
      invalidatesTags: (_result, _error, arg) => [
        { type: 'Personnel', id: 'config' },
        { type: 'Personnel', id: `config-${arg.organizationId}` },
        { type: 'Personnel', id: 'list' },
        { type: 'Personnel', id: `list-${arg.organizationId}` },
      ],
    }),
    getEmployees: build.query<EmployeeListResponse, { organizationId: number; archived: boolean; q: string }>({
      query: ({ organizationId, archived, q }) => {
        const params = new URLSearchParams({ organization: String(organizationId), archived: archived ? '1' : '0' })
        if (q.trim()) params.set('q', q.trim())
        return `personnel/employees/?${params.toString()}`
      },
      providesTags: (_result, _error, arg) => [
        { type: 'Personnel', id: 'list' },
        { type: 'Personnel', id: `list-${arg.organizationId}` },
      ],
    }),
    getEmployee: build.query<{ employee: EmployeeCard; config: PersonnelConfig; options: Record<string, DirectoryOptions> }, { organizationId: number; employeeId: string }>({
      query: ({ organizationId, employeeId }) => `personnel/employees/${employeeId}/?organization=${organizationId}`,
      providesTags: (_result, _error, arg) => [
        { type: 'Personnel', id: arg.employeeId },
        { type: 'Personnel', id: 'config' },
        { type: 'Personnel', id: `config-${arg.organizationId}` },
      ],
    }),
    createEmployee: build.mutation<{ employee: EmployeeCard }, { organizationId: number; values: Record<string, PersonnelValue>; rows?: PersonnelRepeatRow[] }>({
      query: (body) => ({ url: 'personnel/employees/', method: 'POST', body }),
      invalidatesTags: (_result, _error, arg) => personnelRecordTags(arg.organizationId),
    }),
    updateEmployee: build.mutation<{ employee: EmployeeCard }, { employeeId: string; organizationId: number; expectedRevision: number; values: Record<string, PersonnelValue>; rows?: PersonnelRepeatRow[] }>({
      query: ({ employeeId, ...body }) => ({ url: `personnel/employees/${employeeId}/`, method: 'PUT', body }),
      invalidatesTags: (_result, _error, arg) => personnelRecordTags(arg.organizationId, arg.employeeId),
    }),
    archiveEmployee: build.mutation<{ employee: EmployeeCard }, { employeeId: string; organizationId: number; expectedRevision: number; archived: boolean }>({
      query: ({ employeeId, ...body }) => ({ url: `personnel/employees/${employeeId}/archive/`, method: 'POST', body }),
      invalidatesTags: (_result, _error, arg) => personnelRecordTags(arg.organizationId, arg.employeeId),
    }),
    linkEmployeeAccount: build.mutation<{ employee: EmployeeCard }, { employeeId: string; organizationId: number; expectedRevision: number; accountId: number | null }>({
      query: ({ employeeId, ...body }) => ({ url: `personnel/employees/${employeeId}/account/`, method: 'POST', body }),
      invalidatesTags: (_result, _error, arg) => [{ type: 'Personnel', id: arg.employeeId }, { type: 'Personnel', id: 'list' }, CORPORATE_OVERVIEW_TAG],
    }),
    getCorporateOverview: build.query<CorporateOverview, void>({
      query: () => 'personnel/overview/',
      transformResponse: (response: unknown) => parseCorporateOverview(response),
      providesTags: [CORPORATE_OVERVIEW_TAG],
    }),
    getLinkableAccounts: build.query<{ accounts: { id: number; email: string; name: string }[] }, { organizationId: number }>({
      query: ({ organizationId }) => `personnel/accounts/?organization=${organizationId}`,
    }),
    getOrgStructure: build.query<OrgStructureSnapshot, { organizationId: number }>({
      query: ({ organizationId }) => `personnel/org-structure/?organization=${organizationId}`,
      providesTags: (_result, _error, arg) => [
        { type: 'OrgStructure', id: arg.organizationId },
        { type: 'Personnel', id: 'list' },
        { type: 'Personnel', id: `list-${arg.organizationId}` },
        { type: 'Directories', id: `org-${arg.organizationId}` },
      ],
    }),
    saveOrgStructureConfig: build.mutation<OrgStructureSnapshot, { organizationId: number; expectedRevision: number; config: OrgStructureConfig }>({
      query: (body) => ({ url: 'personnel/org-structure/config/', method: 'PUT', body }),
      invalidatesTags: (_result, _error, arg) => [{ type: 'OrgStructure', id: arg.organizationId }],
    }),
    createOrgNode: build.mutation<OrgStructureSnapshot, { organizationId: number; name: string; code: string; parentId: string | null; kindId: string; staffCount: number | null; attributes: Record<string, string> }>({
      query: (body) => ({ url: 'personnel/org-structure/nodes/', method: 'POST', body }),
      invalidatesTags: (_result, _error, arg) => orgTags(arg.organizationId),
    }),
    updateOrgNode: build.mutation<OrgStructureSnapshot, { nodeId: string; organizationId: number; expectedRevision: number; name: string; code: string; parentId: string | null; kindId: string | null; staffCount: number | null; attributes: Record<string, string> }>({
      query: ({ nodeId, ...body }) => ({ url: `personnel/org-structure/nodes/${nodeId}/`, method: 'PATCH', body }),
      invalidatesTags: (_result, _error, arg) => orgTags(arg.organizationId),
    }),
    archiveOrgNode: build.mutation<OrgStructureSnapshot, { nodeId: string; organizationId: number; expectedRevision: number; archived: boolean }>({
      query: ({ nodeId, ...body }) => ({ url: `personnel/org-structure/nodes/${nodeId}/archive/`, method: 'POST', body }),
      invalidatesTags: (_result, _error, arg) => orgTags(arg.organizationId),
    }),
    createOrgWorkplace: build.mutation<OrgStructureSnapshot, { organizationId: number; name: string; departmentId: string | null }>({
      query: (body) => ({ url: 'personnel/org-structure/workplaces/', method: 'POST', body }),
      invalidatesTags: (_result, _error, arg) => orgTags(arg.organizationId),
    }),
    updateOrgWorkplace: build.mutation<OrgStructureSnapshot, { workplaceId: string; organizationId: number; expectedRevision: number; name: string; departmentId: string | null }>({
      query: ({ workplaceId, ...body }) => ({ url: `personnel/org-structure/workplaces/${workplaceId}/`, method: 'PATCH', body }),
      invalidatesTags: (_result, _error, arg) => orgTags(arg.organizationId),
    }),
    archiveOrgWorkplace: build.mutation<OrgStructureSnapshot, { workplaceId: string; organizationId: number; expectedRevision: number; archived: boolean }>({
      query: ({ workplaceId, ...body }) => ({ url: `personnel/org-structure/workplaces/${workplaceId}/archive/`, method: 'POST', body }),
      invalidatesTags: (_result, _error, arg) => orgTags(arg.organizationId),
    }),
    importOrgStructure: build.mutation<OrgImportResult, { organizationId: number; fileName: string; text: string; commit: boolean }>({
      query: (body) => ({ url: 'personnel/org-structure/import/', method: 'POST', body }),
      invalidatesTags: (result, _error, arg) => (result?.committed ? orgTags(arg.organizationId) : []),
    }),
    getPersonnelSchedule: build.query<ScheduleResponse, { organizationId: number; kind: ScheduleKind }>({
      query: ({ organizationId, kind }) => `personnel/schedules/?organization=${organizationId}&kind=${kind}`,
      providesTags: (_result, _error, arg) => [{ type: 'Personnel', id: `schedules-${arg.organizationId}` }],
    }),
    getPersonnelAdmissions: build.query<AdmissionResponse, { organizationId: number }>({
      query: ({ organizationId }) => `personnel/admissions/?organization=${organizationId}`,
      providesTags: (_result, _error, arg) => [{ type: 'Personnel', id: `admissions-${arg.organizationId}` }],
    }),
    getPersonnelDocuments: build.query<DocumentResponse, { organizationId: number }>({
      query: ({ organizationId }) => `personnel/documents/?organization=${organizationId}`,
      providesTags: (_result, _error, arg) => [{ type: 'Personnel', id: `documents-${arg.organizationId}` }],
    }),
    createPersonnelDocument: build.mutation<{ employeeId: string; revision: number }, { organizationId: number; employeeId: string; expectedRevision: number; title: string; kindId?: string; file?: string; date?: string; number?: string; until?: string; note?: string }>({
      query: (body) => ({ url: 'personnel/documents/', method: 'POST', body }),
      invalidatesTags: (_result, _error, arg) => personnelRecordTags(arg.organizationId, arg.employeeId),
    }),
    updatePersonnelDocument: build.mutation<{ employeeId: string; revision: number }, { organizationId: number; employeeId: string; rowId: string; expectedRevision: number; title: string; kindId?: string; file?: string; date?: string; number?: string; until?: string; note?: string }>({
      query: ({ rowId, ...body }) => ({ url: `personnel/documents/${rowId}/`, method: 'PATCH', body }),
      invalidatesTags: (_result, _error, arg) => personnelRecordTags(arg.organizationId, arg.employeeId),
    }),
    deletePersonnelDocument: build.mutation<{ employeeId: string; revision: number }, { organizationId: number; employeeId: string; rowId: string; expectedRevision: number }>({
      query: ({ rowId, ...body }) => ({ url: `personnel/documents/${rowId}/`, method: 'DELETE', body }),
      invalidatesTags: (_result, _error, arg) => personnelRecordTags(arg.organizationId, arg.employeeId),
    }),
    getPersonnelCourses: build.query<CourseListResponse, { organizationId: number }>({
      query: ({ organizationId }) => `personnel/courses/?organization=${organizationId}`,
      providesTags: (_result, _error, arg) => [{ type: 'Personnel', id: `courses-${arg.organizationId}` }],
    }),
    createPersonnelCourse: build.mutation<{ course: TrainingCourse }, { organizationId: number; title: string; organizer: string; periodicity: CoursePeriodicity | null; program: string }>({
      query: (body) => ({ url: 'personnel/courses/', method: 'POST', body }),
      invalidatesTags: (_result, _error, arg) => personnelRecordTags(arg.organizationId),
    }),
    updatePersonnelCourse: build.mutation<{ course: TrainingCourse }, { courseId: string; organizationId: number; expectedRevision: number; title: string; organizer: string; periodicity: CoursePeriodicity | null; program: string }>({
      query: ({ courseId, ...body }) => ({ url: `personnel/courses/${courseId}/`, method: 'PATCH', body }),
      invalidatesTags: (_result, _error, arg) => personnelRecordTags(arg.organizationId),
    }),
    archivePersonnelCourse: build.mutation<{ course: TrainingCourse }, { courseId: string; organizationId: number; expectedRevision: number; archived: boolean }>({
      query: ({ courseId, ...body }) => ({ url: `personnel/courses/${courseId}/archive/`, method: 'POST', body }),
      invalidatesTags: (_result, _error, arg) => personnelRecordTags(arg.organizationId),
    }),
    deletePersonnelCourse: build.mutation<{ id: string }, { courseId: string; organizationId: number; expectedRevision: number }>({
      query: ({ courseId, organizationId, expectedRevision }) => ({
        url: `personnel/courses/${courseId}/?organization=${organizationId}&expectedRevision=${expectedRevision}`,
        method: 'DELETE',
      }),
      invalidatesTags: (_result, _error, arg) => personnelRecordTags(arg.organizationId),
    }),
    assignPersonnelCourse: build.mutation<{ assigned: string[]; skipped: string[] }, { courseId: string; organizationId: number; employeeIds: string[] }>({
      query: ({ courseId, ...body }) => ({ url: `personnel/courses/${courseId}/assignments/`, method: 'POST', body }),
      invalidatesTags: (_result, _error, arg) => personnelRecordTags(arg.organizationId),
    }),
    saveOrgSchemeLayout: build.mutation<OrgStructureSnapshot, { organizationId: number; expectedRevision: number; positions: OrgSchemePosition[] }>({
      query: (body) => ({ url: 'personnel/org-structure/layout/', method: 'PUT', body }),
      invalidatesTags: (_result, _error, arg) => [{ type: 'OrgStructure', id: arg.organizationId }],
      async onQueryStarted(arg, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled
          dispatch(personnelApi.util.updateQueryData('getOrgStructure', { organizationId: arg.organizationId }, () => data))
        } catch {
          /* The tag refetch reports the conflict. */
        }
      },
    }),
  }),
})

function personnelRecordTags(organizationId: number, employeeId?: string) {
  return [
    { type: 'Personnel' as const, id: 'list' },
    { type: 'Personnel' as const, id: `list-${organizationId}` },
    { type: 'Personnel' as const, id: `schedules-${organizationId}` },
    { type: 'Personnel' as const, id: `admissions-${organizationId}` },
    { type: 'Personnel' as const, id: `documents-${organizationId}` },
    { type: 'Personnel' as const, id: `courses-${organizationId}` },
    ...(employeeId ? [{ type: 'Personnel' as const, id: employeeId }] : []),
    CORPORATE_OVERVIEW_TAG,
  ]
}

function orgTags(organizationId: number) {
  return [
    { type: 'OrgStructure' as const, id: organizationId },
    { type: 'Directories' as const, id: `org-${organizationId}` },
    { type: 'Personnel' as const, id: 'list' },
    { type: 'Personnel' as const, id: `list-${organizationId}` },
    { type: 'Personnel' as const, id: 'config' },
    { type: 'Personnel' as const, id: `config-${organizationId}` },
  ]
}

export const {
  useGetDirectoriesQuery,
  useGetDirectoryQuery,
  useCreateDirectoryDefinitionMutation,
  useCreateDirectoryRecordMutation,
  useUpdateDirectoryRecordMutation,
  useArchiveDirectoryRecordMutation,
  useDeleteDirectoryRecordMutation,
  useDeleteDirectoryDefinitionMutation,
  useUpdateDirectoryDefinitionMutation,
  useInitializePersonnelWorkspaceMutation,
  useGetPersonnelConfigQuery,
  useUpdatePersonnelConfigMutation,
  useGetEmployeesQuery,
  useGetEmployeeQuery,
  useCreateEmployeeMutation,
  useUpdateEmployeeMutation,
  useArchiveEmployeeMutation,
  useLinkEmployeeAccountMutation,
  useGetLinkableAccountsQuery,
  useGetCorporateOverviewQuery,
  useGetOrgStructureQuery,
  useSaveOrgStructureConfigMutation,
  useCreateOrgNodeMutation,
  useUpdateOrgNodeMutation,
  useArchiveOrgNodeMutation,
  useCreateOrgWorkplaceMutation,
  useUpdateOrgWorkplaceMutation,
  useArchiveOrgWorkplaceMutation,
  useImportOrgStructureMutation,
  useSaveOrgSchemeLayoutMutation,
  useGetPersonnelScheduleQuery,
  useGetPersonnelAdmissionsQuery,
  useGetPersonnelDocumentsQuery,
  useCreatePersonnelDocumentMutation,
  useUpdatePersonnelDocumentMutation,
  useDeletePersonnelDocumentMutation,
  useGetPersonnelCoursesQuery,
  useCreatePersonnelCourseMutation,
  useUpdatePersonnelCourseMutation,
  useArchivePersonnelCourseMutation,
  useDeletePersonnelCourseMutation,
  useAssignPersonnelCourseMutation,
} = personnelApi
