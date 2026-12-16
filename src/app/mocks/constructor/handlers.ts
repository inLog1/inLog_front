import { http, type HttpHandler } from 'msw'
import { bearer, commit, json, load, MOCK_PREFIX, positiveId, readJson, reply } from '../http'
import {
  createField,
  createNode,
  createRecord,
  createTab,
  deleteField,
  deleteNode,
  deleteRecord,
  deleteTab,
  listFields,
  listNodes,
  listRecordOptions,
  listTabs,
  previewRecordDeletion,
  readNode,
  updateField,
  updateNode,
  updateRecord,
  updateTabs,
} from './service'
import {
  applyConstructorTemplate,
  deleteConstructorTemplate,
  initializeEmptyConstructor,
  listConstructorTemplates,
  previewConstructorTemplate,
  saveConstructorTemplate,
} from './templates'
import { migrateLegacyDropdownFields } from './legacy-dropdown'
import { can } from '../../../entities/access/model/grants'
import { principal, toSnapshot } from '../auth/flow'

function organizationIdOf(raw: string | readonly string[] | undefined): number | null {
  return positiveId(raw)
}

function optionalQueryId(raw: string | null): number | null | 'invalid' {
  if (raw == null || raw === '') return null
  if (!/^[1-9]\d*$/.test(raw)) return 'invalid'
  const id = Number(raw)
  return Number.isSafeInteger(id) ? id : 'invalid'
}

export const constructorHandlers: HttpHandler[] = [
  http.get(`${MOCK_PREFIX}/organizations/:organizationId/structure-element-group/`, async ({ request, params }) => {
    const ready = await load('organizations/:organizationId/structure-element-group/')
    if (ready instanceof Response) return ready
    const organizationId = organizationIdOf(params.organizationId)
    if (organizationId == null) return json({ code: 'not_found' }, 404)
    return reply(listNodes(ready, bearer(request), organizationId))
  }),

  http.post(`${MOCK_PREFIX}/organizations/:organizationId/structure-element-group/`, async ({ request, params }) => {
    const ready = await load('organizations/:organizationId/structure-element-group/')
    if (ready instanceof Response) return ready
    const organizationId = organizationIdOf(params.organizationId)
    if (organizationId == null) return json({ code: 'not_found' }, 404)
    const body = await readJson(request)
    return commit((state) => createNode(state, bearer(request), organizationId, body))
  }),

  http.get(`${MOCK_PREFIX}/organizations/:organizationId/structure-element-group/:nodeId/`, async ({ request, params }) => {
    const ready = await load('organizations/:organizationId/structure-element-group/:nodeId/')
    if (ready instanceof Response) return ready
    const organizationId = organizationIdOf(params.organizationId)
    const nodeId = positiveId(params.nodeId)
    if (organizationId == null || nodeId == null) return json({ code: 'not_found' }, 404)
    return reply(readNode(ready, bearer(request), organizationId, nodeId))
  }),

  http.patch(`${MOCK_PREFIX}/organizations/:organizationId/structure-element-group/:nodeId/`, async ({ request, params }) => {
    const ready = await load('organizations/:organizationId/structure-element-group/:nodeId/')
    if (ready instanceof Response) return ready
    const organizationId = organizationIdOf(params.organizationId)
    const nodeId = positiveId(params.nodeId)
    if (organizationId == null || nodeId == null) return json({ code: 'not_found' }, 404)
    const body = await readJson(request)
    return commit((state) => updateNode(state, bearer(request), organizationId, nodeId, body))
  }),

  http.delete(`${MOCK_PREFIX}/organizations/:organizationId/structure-element-group/:nodeId/`, async ({ request, params }) => {
    const ready = await load('organizations/:organizationId/structure-element-group/:nodeId/')
    if (ready instanceof Response) return ready
    const organizationId = organizationIdOf(params.organizationId)
    const nodeId = positiveId(params.nodeId)
    if (organizationId == null || nodeId == null) return json({ code: 'not_found' }, 404)
    return commit((state) => deleteNode(state, bearer(request), organizationId, nodeId))
  }),

  http.get(`${MOCK_PREFIX}/organizations/:organizationId/structure-element/`, async ({ request, params }) => {
    const ready = await load('organizations/:organizationId/structure-element/')
    if (ready instanceof Response) return ready
    const organizationId = organizationIdOf(params.organizationId)
    if (organizationId == null) return json({ code: 'not_found' }, 404)
    return reply(listTabs(ready, bearer(request), organizationId))
  }),

  http.post(`${MOCK_PREFIX}/organizations/:organizationId/structure-element/`, async ({ request, params }) => {
    const ready = await load('organizations/:organizationId/structure-element/')
    if (ready instanceof Response) return ready
    const organizationId = organizationIdOf(params.organizationId)
    if (organizationId == null) return json({ code: 'not_found' }, 404)
    const body = await readJson(request)
    return commit((state) => createTab(state, bearer(request), organizationId, body))
  }),

  http.patch(`${MOCK_PREFIX}/organizations/:organizationId/structure-element/multiple-update/`, async ({ request, params }) => {
    const ready = await load('organizations/:organizationId/structure-element/multiple-update/')
    if (ready instanceof Response) return ready
    const organizationId = organizationIdOf(params.organizationId)
    if (organizationId == null) return json({ code: 'not_found' }, 404)
    const body = await readJson(request)
    return commit((state) => updateTabs(state, bearer(request), organizationId, body))
  }),

  http.delete(`${MOCK_PREFIX}/organizations/:organizationId/structure-element/:tabId/`, async ({ request, params }) => {
    const ready = await load('organizations/:organizationId/structure-element/:tabId/')
    if (ready instanceof Response) return ready
    const organizationId = organizationIdOf(params.organizationId)
    const tabId = positiveId(params.tabId)
    if (organizationId == null || tabId == null) return json({ code: 'not_found' }, 404)
    return commit((state) => deleteTab(state, bearer(request), organizationId, tabId))
  }),

  http.get(`${MOCK_PREFIX}/organizations/:organizationId/structure-element-field/`, async ({ request, params }) => {
    const ready = await load('organizations/:organizationId/structure-element-field/')
    if (ready instanceof Response) return ready
    const organizationId = organizationIdOf(params.organizationId)
    if (organizationId == null) return json({ code: 'not_found' }, 404)
    const url = new URL(request.url)
    const group = optionalQueryId(url.searchParams.get('group'))
    const structureElement = optionalQueryId(url.searchParams.get('structure_element'))
    if (group === 'invalid' || structureElement === 'invalid') return json({ code: 'invalid_relation', detail: 'A filter id is not valid. Nothing was returned.' }, 400)
    return reply(listFields(ready, bearer(request), organizationId, { group, structureElement }))
  }),

  http.post(`${MOCK_PREFIX}/organizations/:organizationId/structure-element-field/`, async ({ request, params }) => {
    const ready = await load('organizations/:organizationId/structure-element-field/')
    if (ready instanceof Response) return ready
    const organizationId = organizationIdOf(params.organizationId)
    if (organizationId == null) return json({ code: 'not_found' }, 404)
    const body = await readJson(request)
    return commit((state) => createField(state, bearer(request), organizationId, body))
  }),

  http.patch(`${MOCK_PREFIX}/organizations/:organizationId/structure-element-field/:fieldId/`, async ({ request, params }) => {
    const ready = await load('organizations/:organizationId/structure-element-field/:fieldId/')
    if (ready instanceof Response) return ready
    const organizationId = organizationIdOf(params.organizationId)
    const fieldId = positiveId(params.fieldId)
    if (organizationId == null || fieldId == null) return json({ code: 'not_found' }, 404)
    const body = await readJson(request)
    return commit((state) => updateField(state, bearer(request), organizationId, fieldId, body))
  }),

  http.delete(`${MOCK_PREFIX}/organizations/:organizationId/structure-element-field/:fieldId/`, async ({ request, params }) => {
    const ready = await load('organizations/:organizationId/structure-element-field/:fieldId/')
    if (ready instanceof Response) return ready
    const organizationId = organizationIdOf(params.organizationId)
    const fieldId = positiveId(params.fieldId)
    if (organizationId == null || fieldId == null) return json({ code: 'not_found' }, 404)
    return commit((state) => deleteField(state, bearer(request), organizationId, fieldId))
  }),

  http.post(`${MOCK_PREFIX}/organizations/:organizationId/structure-element-object/`, async ({ request, params }) => {
    const ready = await load('organizations/:organizationId/structure-element-object/')
    if (ready instanceof Response) return ready
    const organizationId = organizationIdOf(params.organizationId)
    if (organizationId == null) return json({ code: 'not_found' }, 404)
    const body = await readJson(request)
    return commit((state) => createRecord(state, bearer(request), organizationId, body))
  }),

  http.patch(`${MOCK_PREFIX}/organizations/:organizationId/structure-element-object/:rowId/`, async ({ request, params }) => {
    const ready = await load('organizations/:organizationId/structure-element-object/:rowId/')
    if (ready instanceof Response) return ready
    const organizationId = organizationIdOf(params.organizationId)
    const rowId = positiveId(params.rowId)
    if (organizationId == null || rowId == null) return json({ code: 'not_found' }, 404)
    const body = await readJson(request)
    return commit((state) => updateRecord(state, bearer(request), organizationId, rowId, body))
  }),

  http.delete(`${MOCK_PREFIX}/organizations/:organizationId/structure-element-object/:rowId/`, async ({ request, params }) => {
    const ready = await load('organizations/:organizationId/structure-element-object/:rowId/')
    if (ready instanceof Response) return ready
    const organizationId = organizationIdOf(params.organizationId)
    const rowId = positiveId(params.rowId)
    if (organizationId == null || rowId == null) return json({ code: 'not_found' }, 404)
    return commit((state) => deleteRecord(state, bearer(request), organizationId, rowId, new URL(request.url).searchParams.get('confirm')))
  }),

  http.get(`${MOCK_PREFIX}/organizations/:organizationId/structure-element-object/:rowId/dependents/`, async ({ request, params }) => {
    const ready = await load('organizations/:organizationId/structure-element-object/:rowId/dependents/')
    if (ready instanceof Response) return ready
    const organizationId = organizationIdOf(params.organizationId)
    const rowId = positiveId(params.rowId)
    if (organizationId == null || rowId == null) return json({ code: 'not_found' }, 404)
    return reply(previewRecordDeletion(ready, bearer(request), organizationId, rowId))
  }),

  http.get(`${MOCK_PREFIX}/organizations/:organizationId/structure-element-object/`, async ({ request, params }) => {
    const ready = await load('organizations/:organizationId/structure-element-object/')
    if (ready instanceof Response) return ready
    const organizationId = organizationIdOf(params.organizationId)
    if (organizationId == null) return json({ code: 'not_found' }, 404)
    const url = new URL(request.url)
    const group = optionalQueryId(url.searchParams.get('group'))
    const element = optionalQueryId(url.searchParams.get('structure_element'))
    if (group === 'invalid' || element === 'invalid' || group == null) return json({ code: 'invalid_relation' }, 400)
    return reply(listRecordOptions(ready, bearer(request), organizationId, group, element))
  }),

  http.get(`${MOCK_PREFIX}/organizations/:organizationId/constructor-templates/`, async ({ request, params }) => {
    const ready = await load('organizations/:organizationId/constructor-templates/')
    if (ready instanceof Response) return ready
    const organizationId = organizationIdOf(params.organizationId)
    if (organizationId == null) return json({ code: 'not_found' }, 404)
    return reply(listConstructorTemplates(ready, bearer(request), organizationId))
  }),

  http.post(`${MOCK_PREFIX}/organizations/:organizationId/constructor-templates/`, async ({ request, params }) => {
    const ready = await load('organizations/:organizationId/constructor-templates/')
    if (ready instanceof Response) return ready
    const organizationId = organizationIdOf(params.organizationId)
    if (organizationId == null) return json({ code: 'not_found' }, 404)
    const body = await readJson(request)
    return commit((state) => saveConstructorTemplate(state, bearer(request), organizationId, body))
  }),

  http.get(`${MOCK_PREFIX}/organizations/:organizationId/constructor-templates/:templateId/`, async ({ request, params }) => {
    const ready = await load('organizations/:organizationId/constructor-templates/:templateId/')
    if (ready instanceof Response) return ready
    const organizationId = organizationIdOf(params.organizationId)
    const templateId = typeof params.templateId === 'string' ? params.templateId : null
    if (organizationId == null || !templateId) return json({ code: 'not_found' }, 404)
    return reply(previewConstructorTemplate(ready, bearer(request), organizationId, templateId))
  }),

  http.post(`${MOCK_PREFIX}/organizations/:organizationId/constructor-templates/:templateId/apply/`, async ({ request, params }) => {
    const ready = await load('organizations/:organizationId/constructor-templates/:templateId/apply/')
    if (ready instanceof Response) return ready
    const organizationId = organizationIdOf(params.organizationId)
    const templateId = typeof params.templateId === 'string' ? params.templateId : null
    if (organizationId == null || !templateId) return json({ code: 'not_found' }, 404)
    const body = await readJson(request)
    return commit((state) => applyConstructorTemplate(state, bearer(request), organizationId, templateId, {
      replace: body.replace === true,
    }))
  }),

  http.delete(`${MOCK_PREFIX}/organizations/:organizationId/constructor-templates/:templateId/`, async ({ request, params }) => {
    const ready = await load('organizations/:organizationId/constructor-templates/:templateId/')
    if (ready instanceof Response) return ready
    const organizationId = organizationIdOf(params.organizationId)
    const templateId = typeof params.templateId === 'string' ? params.templateId : null
    if (organizationId == null || !templateId) return json({ code: 'not_found' }, 404)
    return commit((state) => deleteConstructorTemplate(state, bearer(request), organizationId, templateId))
  }),

  http.post(`${MOCK_PREFIX}/organizations/:organizationId/constructor-setup/`, async ({ request, params }) => {
    const ready = await load('organizations/:organizationId/constructor-setup/')
    if (ready instanceof Response) return ready
    const organizationId = organizationIdOf(params.organizationId)
    if (organizationId == null) return json({ code: 'not_found' }, 404)
    return commit((state) => initializeEmptyConstructor(state, bearer(request), organizationId))
  }),

  http.post(`${MOCK_PREFIX}/organizations/:organizationId/constructor-dropdown-migration/`, async ({ request, params }) => {
    const ready = await load('organizations/:organizationId/constructor-dropdown-migration/')
    if (ready instanceof Response) return ready
    const organizationId = organizationIdOf(params.organizationId)
    if (organizationId == null) return json({ code: 'not_found' }, 404)
    return commit((state) => {
      const who = principal(state, bearer(request))
      if (!who.ok) return who.result
      const organization = state.organizations.find((item) => item.id === organizationId)
      if (!organization || organization.corporationId !== state.corporation.id) return { state, status: 404, body: { code: 'not_found' } }
      const scope = { type: 'organization' as const, organizationId, corporationId: organization.corporationId }
      const snapshot = toSnapshot(state)
      const schema = can(snapshot, who.user.id, 'constructor.schema', 'update', scope)
      const structure = can(snapshot, who.user.id, 'directories.structure', 'update', scope)
      const records = can(snapshot, who.user.id, 'constructor.records', 'update', scope)
      if (!schema || !structure || !records) return { state, status: 403, body: { code: 'forbidden' } }
      const next = migrateLegacyDropdownFields(state, organizationId)
      const migrated = next.constructorFields.filter((field, index) => field.directoryId && field.directoryId !== state.constructorFields[index]?.directoryId).length
      return { state: next, status: 200, body: { migrated } }
    })
  }),
]
