import { http, type HttpHandler } from 'msw'
import { bearer, commit, json, load, MOCK_PREFIX, positiveId, reply } from '../http'
import { combinedConstructorData } from './service'
import {
  createReportTemplate,
  deleteReportTemplate,
  listReportTemplates,
  readReportTemplate,
  updateReportTemplate,
} from './templates'

export const reportHandlers: HttpHandler[] = [
  http.post(`${MOCK_PREFIX}/organizations/:organizationId/get-combined-constructor-data/`, async ({ request, params }) => {
    const ready = await load('organizations/:organizationId/get-combined-constructor-data/')
    if (ready instanceof Response) return ready
    const organizationId = positiveId(params.organizationId)
    if (organizationId == null) return json({ code: 'not_found' }, 404)
    let body: unknown = null
    try {
      body = await request.json()
    } catch {
      body = null
    }
    return reply(combinedConstructorData(ready, bearer(request), organizationId, body))
  }),
  http.get(`${MOCK_PREFIX}/organizations/:organizationId/report-templates/`, async ({ request, params }) => {
    const ready = await load('organizations/:organizationId/report-templates/')
    if (ready instanceof Response) return ready
    const organizationId = positiveId(params.organizationId)
    if (organizationId == null) return json({ code: 'not_found' }, 404)
    return reply(listReportTemplates(ready, bearer(request), organizationId))
  }),
  http.post(`${MOCK_PREFIX}/organizations/:organizationId/report-templates/`, async ({ request, params }) => {
    const ready = await load('organizations/:organizationId/report-templates/')
    if (ready instanceof Response) return ready
    const organizationId = positiveId(params.organizationId)
    if (organizationId == null) return json({ code: 'not_found' }, 404)
    const body = await request.json().catch(() => ({}))
    const record = body && typeof body === 'object' ? body as Record<string, unknown> : {}
    return commit((state) => createReportTemplate(state, bearer(request), organizationId, record))
  }),
  http.get(`${MOCK_PREFIX}/organizations/:organizationId/report-templates/:templateId/`, async ({ request, params }) => {
    const ready = await load('organizations/:organizationId/report-templates/:templateId/')
    if (ready instanceof Response) return ready
    const organizationId = positiveId(params.organizationId)
    const templateId = typeof params.templateId === 'string' ? params.templateId : ''
    if (organizationId == null || !templateId) return json({ code: 'not_found' }, 404)
    return reply(readReportTemplate(ready, bearer(request), organizationId, templateId))
  }),
  http.patch(`${MOCK_PREFIX}/organizations/:organizationId/report-templates/:templateId/`, async ({ request, params }) => {
    const ready = await load('organizations/:organizationId/report-templates/:templateId/')
    if (ready instanceof Response) return ready
    const organizationId = positiveId(params.organizationId)
    const templateId = typeof params.templateId === 'string' ? params.templateId : ''
    if (organizationId == null || !templateId) return json({ code: 'not_found' }, 404)
    const body = await request.json().catch(() => ({}))
    const record = body && typeof body === 'object' ? body as Record<string, unknown> : {}
    return commit((state) => updateReportTemplate(state, bearer(request), organizationId, templateId, record))
  }),
  http.delete(`${MOCK_PREFIX}/organizations/:organizationId/report-templates/:templateId/`, async ({ request, params }) => {
    const ready = await load('organizations/:organizationId/report-templates/:templateId/')
    if (ready instanceof Response) return ready
    const organizationId = positiveId(params.organizationId)
    const templateId = typeof params.templateId === 'string' ? params.templateId : ''
    if (organizationId == null || !templateId) return json({ code: 'not_found' }, 404)
    return commit((state) => deleteReportTemplate(state, bearer(request), organizationId, templateId))
  }),
]
