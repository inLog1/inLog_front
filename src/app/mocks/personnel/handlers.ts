import { http, type HttpHandler } from 'msw'
import { bearer, commit, json, load, MOCK_PREFIX, positiveId, readJson, reply } from '../http'
import { agreedOrganization } from './gate'
import {
  archiveDirectoryRecord,
  createDirectoryDefinition,
  createDirectoryRecord,
  deleteDirectoryDefinition,
  deleteDirectoryRecord,
  initializeWorkspace,
  listDirectories,
  readDirectory,
  updateDirectoryDefinition,
  updateDirectoryRecord,
} from './directories'
import {
  archiveEmployee,
  createEmployee,
  linkEmployeeAccount,
  listEmployees,
  listLinkableAccounts,
  readEmployee,
  readPersonnelConfig,
  updateEmployee,
  updatePersonnelConfig,
} from './employees'
import { readCorporateOverview } from './overview'
import {
  archiveCourse,
  assignCourse,
  createCourse,
  createDocument,
  deleteCourse,
  deleteDocument,
  readAdmissions,
  readCourses,
  readDocuments,
  readSchedule,
  updateCourse,
  updateDocument,
} from './records'
import {
  archiveOrgNode,
  archiveOrgWorkplace,
  createOrgNode,
  createOrgWorkplace,
  readOrgStructure,
  saveOrgConfig,
  importOrgStructure,
  saveOrgSchemeLayout,
  updateOrgNode,
  updateOrgWorkplace,
} from './org-structure'

function organizationQuery(request: Request): number | null {
  return positiveId(new URL(request.url).searchParams.get('organization') ?? undefined)
}

function revisionQuery(request: Request): number | null {
  const value = new URL(request.url).searchParams.get('expectedRevision')
  if (!value || !/^[1-9]\d*$/.test(value)) return null
  return Number(value)
}

export const personnelHandlers: HttpHandler[] = [
  http.get(`${MOCK_PREFIX}/directories/`, async ({ request }) => {
    const ready = await load('directories/')
    if (ready instanceof Response) return ready
    const organizationId = organizationQuery(request)
    if (organizationId == null) return json({ code: 'invalid_organization' }, 400)
    return reply(listDirectories(ready, bearer(request), organizationId))
  }),
  http.post(`${MOCK_PREFIX}/directories/`, async ({ request }) => {
    const body = await readJson(request)
    return commit((state) => createDirectoryDefinition(state, bearer(request), body))
  }),
  http.post(`${MOCK_PREFIX}/personnel/workspace/`, async ({ request }) => {
    const body = await readJson(request)
    const organizationId = typeof body.organizationId === 'number' ? body.organizationId : 0
    return commit((state) => initializeWorkspace(state, bearer(request), organizationId))
  }),
  http.get(`${MOCK_PREFIX}/directories/:directoryId/`, async ({ request, params }) => {
    const ready = await load('directories/:directoryId/')
    if (ready instanceof Response) return ready
    const organizationId = organizationQuery(request)
    if (organizationId == null) return json({ code: 'invalid_organization' }, 400)
    return reply(readDirectory(ready, bearer(request), organizationId, String(params.directoryId)))
  }),
  http.patch(`${MOCK_PREFIX}/directories/:directoryId/`, async ({ request, params }) => {
    const body = await readJson(request)
    return commit((state) => updateDirectoryDefinition(state, bearer(request), String(params.directoryId), body))
  }),
  http.delete(`${MOCK_PREFIX}/directories/:directoryId/`, async ({ request, params }) => {
    const ready = await load('directories/:directoryId/')
    if (ready instanceof Response) return ready
    const organizationId = organizationQuery(request)
    if (organizationId == null) return json({ code: 'invalid_organization' }, 400)
    return commit((state) => deleteDirectoryDefinition(
      state,
      bearer(request),
      organizationId,
      String(params.directoryId),
      revisionQuery(request),
    ))
  }),
  http.post(`${MOCK_PREFIX}/directories/:directoryId/records/`, async ({ request, params }) => {
    const body = await readJson(request)
    return commit((state) => createDirectoryRecord(state, bearer(request), String(params.directoryId), body))
  }),
  http.patch(`${MOCK_PREFIX}/directories/:directoryId/records/:recordId/`, async ({ request, params }) => {
    const body = await readJson(request)
    return commit((state) => updateDirectoryRecord(state, bearer(request), String(params.directoryId), String(params.recordId), body))
  }),
  http.post(`${MOCK_PREFIX}/directories/:directoryId/records/:recordId/archive/`, async ({ request, params }) => {
    const body = await readJson(request)
    return commit((state) => archiveDirectoryRecord(state, bearer(request), String(params.directoryId), String(params.recordId), body))
  }),
  http.delete(`${MOCK_PREFIX}/directories/:directoryId/records/:recordId/`, async ({ request, params }) => {
    const ready = await load('directories/:directoryId/records/:recordId/')
    if (ready instanceof Response) return ready
    const organizationId = organizationQuery(request)
    if (organizationId == null) return json({ code: 'invalid_organization' }, 400)
    return commit((state) => deleteDirectoryRecord(
      state,
      bearer(request),
      organizationId,
      String(params.directoryId),
      String(params.recordId),
      revisionQuery(request),
    ))
  }),
  http.get(`${MOCK_PREFIX}/personnel/config/`, async ({ request }) => {
    const ready = await load('personnel/config/')
    if (ready instanceof Response) return ready
    const organizationId = organizationQuery(request)
    if (organizationId == null) return json({ code: 'invalid_organization' }, 400)
    return reply(readPersonnelConfig(ready, bearer(request), organizationId))
  }),
  http.put(`${MOCK_PREFIX}/personnel/config/`, async ({ request }) => {
    const body = await readJson(request)
    return commit((state) => updatePersonnelConfig(state, bearer(request), body))
  }),
  http.get(`${MOCK_PREFIX}/personnel/overview/`, async ({ request }) => {
    const ready = await load('personnel/overview/')
    if (ready instanceof Response) return ready
    return reply(readCorporateOverview(ready, bearer(request)))
  }),
  http.get(`${MOCK_PREFIX}/personnel/employees/`, async ({ request }) => {
    const ready = await load('personnel/employees/')
    if (ready instanceof Response) return ready
    const organizationId = organizationQuery(request)
    if (organizationId == null) return json({ code: 'invalid_organization' }, 400)
    const url = new URL(request.url)
    const archived = url.searchParams.get('archived') === '1'
    return reply(listEmployees(ready, bearer(request), organizationId, archived, url.searchParams.get('q') ?? ''))
  }),
  http.post(`${MOCK_PREFIX}/personnel/employees/`, async ({ request }) => {
    const body = await readJson(request)
    const queryId = organizationQuery(request)
    const agreed = agreedOrganization(queryId, body.organizationId)
    if (agreed === 'mismatch') return json({ code: 'invalid_scope' }, 400)
    return commit((state) => createEmployee(state, bearer(request), body))
  }),
  http.get(`${MOCK_PREFIX}/personnel/employees/:employeeId/`, async ({ request, params }) => {
    const ready = await load('personnel/employees/:employeeId/')
    if (ready instanceof Response) return ready
    const organizationId = organizationQuery(request)
    if (organizationId == null) return json({ code: 'invalid_organization' }, 400)
    return reply(readEmployee(ready, bearer(request), organizationId, String(params.employeeId)))
  }),
  http.put(`${MOCK_PREFIX}/personnel/employees/:employeeId/`, async ({ request, params }) => {
    const body = await readJson(request)
    const agreed = agreedOrganization(organizationQuery(request), body.organizationId)
    if (agreed === 'mismatch') return json({ code: 'invalid_scope' }, 400)
    return commit((state) => updateEmployee(state, bearer(request), String(params.employeeId), body))
  }),
  http.post(`${MOCK_PREFIX}/personnel/employees/:employeeId/archive/`, async ({ request, params }) => {
    const body = await readJson(request)
    return commit((state) => archiveEmployee(state, bearer(request), String(params.employeeId), body))
  }),
  http.post(`${MOCK_PREFIX}/personnel/employees/:employeeId/account/`, async ({ request, params }) => {
    const body = await readJson(request)
    return commit((state) => linkEmployeeAccount(state, bearer(request), String(params.employeeId), body))
  }),
  http.get(`${MOCK_PREFIX}/personnel/org-structure/`, async ({ request }) => {
    const ready = await load('personnel/org-structure/')
    if (ready instanceof Response) return ready
    const organizationId = organizationQuery(request)
    if (organizationId == null) return json({ code: 'invalid_organization' }, 400)
    return reply(readOrgStructure(ready, bearer(request), organizationId))
  }),
  http.put(`${MOCK_PREFIX}/personnel/org-structure/config/`, async ({ request }) => {
    const body = await readJson(request)
    return commit((state) => saveOrgConfig(state, bearer(request), body))
  }),
  http.post(`${MOCK_PREFIX}/personnel/org-structure/nodes/`, async ({ request }) => {
    const body = await readJson(request)
    return commit((state) => createOrgNode(state, bearer(request), body))
  }),
  http.patch(`${MOCK_PREFIX}/personnel/org-structure/nodes/:nodeId/`, async ({ request, params }) => {
    const body = await readJson(request)
    return commit((state) => updateOrgNode(state, bearer(request), String(params.nodeId), body))
  }),
  http.post(`${MOCK_PREFIX}/personnel/org-structure/nodes/:nodeId/archive/`, async ({ request, params }) => {
    const body = await readJson(request)
    return commit((state) => archiveOrgNode(state, bearer(request), String(params.nodeId), body))
  }),
  http.post(`${MOCK_PREFIX}/personnel/org-structure/workplaces/`, async ({ request }) => {
    const body = await readJson(request)
    return commit((state) => createOrgWorkplace(state, bearer(request), body))
  }),
  http.patch(`${MOCK_PREFIX}/personnel/org-structure/workplaces/:workplaceId/`, async ({ request, params }) => {
    const body = await readJson(request)
    return commit((state) => updateOrgWorkplace(state, bearer(request), String(params.workplaceId), body))
  }),
  http.post(`${MOCK_PREFIX}/personnel/org-structure/workplaces/:workplaceId/archive/`, async ({ request, params }) => {
    const body = await readJson(request)
    return commit((state) => archiveOrgWorkplace(state, bearer(request), String(params.workplaceId), body))
  }),
  http.put(`${MOCK_PREFIX}/personnel/org-structure/layout/`, async ({ request }) => {
    const body = await readJson(request)
    return commit((state) => saveOrgSchemeLayout(state, bearer(request), body))
  }),
  http.post(`${MOCK_PREFIX}/personnel/org-structure/import/`, async ({ request }) => {
    const body = await readJson(request)
    if (body.commit === true) return commit((state) => importOrgStructure(state, bearer(request), body))
    const ready = await load('personnel/org-structure/import/')
    if (ready instanceof Response) return ready
    return reply(importOrgStructure(ready, bearer(request), body))
  }),
  http.get(`${MOCK_PREFIX}/personnel/schedules/`, async ({ request }) => {
    const ready = await load('personnel/schedules/')
    if (ready instanceof Response) return ready
    const organizationId = organizationQuery(request)
    if (organizationId == null) return json({ code: 'invalid_organization' }, 400)
    return reply(readSchedule(ready, bearer(request), organizationId, new URL(request.url).searchParams.get('kind') ?? ''))
  }),
  http.get(`${MOCK_PREFIX}/personnel/admissions/`, async ({ request }) => {
    const ready = await load('personnel/admissions/')
    if (ready instanceof Response) return ready
    const organizationId = organizationQuery(request)
    if (organizationId == null) return json({ code: 'invalid_organization' }, 400)
    return reply(readAdmissions(ready, bearer(request), organizationId))
  }),
  http.get(`${MOCK_PREFIX}/personnel/documents/`, async ({ request }) => {
    const ready = await load('personnel/documents/')
    if (ready instanceof Response) return ready
    const organizationId = organizationQuery(request)
    if (organizationId == null) return json({ code: 'invalid_organization' }, 400)
    return reply(readDocuments(ready, bearer(request), organizationId))
  }),
  http.post(`${MOCK_PREFIX}/personnel/documents/`, async ({ request }) => {
    const body = await readJson(request)
    return commit((state) => createDocument(state, bearer(request), body))
  }),
  http.patch(`${MOCK_PREFIX}/personnel/documents/:rowId/`, async ({ request, params }) => {
    const body = await readJson(request)
    return commit((state) => updateDocument(state, bearer(request), String(params.rowId), body))
  }),
  http.delete(`${MOCK_PREFIX}/personnel/documents/:rowId/`, async ({ request, params }) => {
    const body = await readJson(request)
    return commit((state) => deleteDocument(state, bearer(request), String(params.rowId), body))
  }),
  http.get(`${MOCK_PREFIX}/personnel/courses/`, async ({ request }) => {
    const ready = await load('personnel/courses/')
    if (ready instanceof Response) return ready
    const organizationId = organizationQuery(request)
    if (organizationId == null) return json({ code: 'invalid_organization' }, 400)
    return reply(readCourses(ready, bearer(request), organizationId))
  }),
  http.post(`${MOCK_PREFIX}/personnel/courses/`, async ({ request }) => {
    const body = await readJson(request)
    return commit((state) => createCourse(state, bearer(request), body))
  }),
  http.patch(`${MOCK_PREFIX}/personnel/courses/:courseId/`, async ({ request, params }) => {
    const body = await readJson(request)
    return commit((state) => updateCourse(state, bearer(request), String(params.courseId), body))
  }),
  http.post(`${MOCK_PREFIX}/personnel/courses/:courseId/archive/`, async ({ request, params }) => {
    const body = await readJson(request)
    return commit((state) => archiveCourse(state, bearer(request), String(params.courseId), body))
  }),
  http.delete(`${MOCK_PREFIX}/personnel/courses/:courseId/`, async ({ request, params }) => {
    const ready = await load('personnel/courses/:courseId/')
    if (ready instanceof Response) return ready
    const organizationId = organizationQuery(request)
    if (organizationId == null) return json({ code: 'invalid_organization' }, 400)
    return commit((state) => deleteCourse(state, bearer(request), String(params.courseId), organizationId, revisionQuery(request)))
  }),
  http.post(`${MOCK_PREFIX}/personnel/courses/:courseId/assignments/`, async ({ request, params }) => {
    const body = await readJson(request)
    return commit((state) => assignCourse(state, bearer(request), String(params.courseId), body))
  }),
  http.get(`${MOCK_PREFIX}/personnel/accounts/`, async ({ request }) => {
    const ready = await load('personnel/accounts/')
    if (ready instanceof Response) return ready
    const organizationId = organizationQuery(request)
    if (organizationId == null) return json({ code: 'invalid_organization' }, 400)
    return reply(listLinkableAccounts(ready, bearer(request), organizationId))
  }),
]
