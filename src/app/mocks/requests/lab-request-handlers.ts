import { http } from 'msw'
import { steelWorkspace } from '../samples/registry-settings'
import { bearer, commit, load, MOCK_PREFIX, readJson, reply } from '../http'
import { enter } from '../personnel/gate'
import { readLabWorkspace, saveLabRequest, saveLabSettings } from './lab-requests'
import type { LabSave } from '../../../entities/request/model/lab-request'

export const labRequestHandlers = [
  http.get(`${MOCK_PREFIX}/lab-requests/:organizationId/availability/`, async ({ request, params }) => {
    const state = await load()
    if (state instanceof Response) return state
    const id = Number(params.organizationId)
    const gate = enter(state, bearer(request), id, 'requests', 'read')
    return reply(gate.ok ? { state, status: 200, body: { enabled: steelWorkspace(state, id) } } : gate.result)
  }),
  http.get(`${MOCK_PREFIX}/lab-requests/:organizationId/`, async ({ request, params }) => {
    const state = await load()
    if (state instanceof Response) return state
    return reply(readLabWorkspace(state, bearer(request), Number(params.organizationId)))
  }),
  http.put(`${MOCK_PREFIX}/lab-requests/:organizationId/settings/`, async ({ request, params }) => {
    const body = await readJson(request)
    return commit((state) => saveLabSettings(state, bearer(request), Number(params.organizationId), body))
  }),
  http.post(`${MOCK_PREFIX}/lab-requests/:organizationId/`, async ({ request, params }) => {
    const body = await readJson(request)
    return commit((state) => saveLabRequest(state, bearer(request), Number(params.organizationId), body as unknown as LabSave))
  }),
]
