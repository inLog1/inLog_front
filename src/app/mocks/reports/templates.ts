import { can } from '../../../entities/access/model/grants'
import { principal, toSnapshot, type FlowResult } from '../auth/flow'
import type { MockReportTemplate, MockReportTemplateFilter, MockState } from '../db/types'

const TITLE_LIMIT = 200

function done(state: MockState, status: number, body: unknown): FlowResult {
  return { state, status, body }
}

function problem(state: MockState, status: number, code: string, detail?: string): FlowResult {
  return done(state, status, detail ? { code, detail } : { code })
}

function allows(state: MockState, userId: number, organizationId: number, action: 'read' | 'generate'): boolean {
  const organization = state.organizations.find((item) => item.id === organizationId)
  if (!organization || organization.corporationId !== state.corporation.id) return false
  const scope = { type: 'organization' as const, organizationId, corporationId: organization.corporationId }
  return can(toSnapshot(state), userId, 'reports', action, scope)
}

function gate(state: MockState, token: string | null, organizationId: number, action: 'read' | 'generate') {
  const who = principal(state, token)
  if (!who.ok) return who
  if (!allows(state, who.user.id, organizationId, 'read')) return { ok: false as const, result: problem(state, 403, 'forbidden') }
  if (action === 'generate' && !allows(state, who.user.id, organizationId, 'generate')) {
    return { ok: false as const, result: problem(state, 403, 'forbidden') }
  }
  return { ok: true as const, userId: who.user.id }
}

function templatesOf(state: MockState): MockReportTemplate[] {
  return state.reportTemplates ?? []
}

function owned(state: MockState, organizationId: number, userId: number): MockReportTemplate[] {
  return templatesOf(state).filter((item) => item.organizationId === organizationId && item.ownerUserId === userId)
}

function dto(template: MockReportTemplate) {
  return {
    id: template.id,
    organizationId: template.organizationId,
    title: template.title,
    nodeIds: template.nodeIds,
    tabIds: template.tabIds,
    fieldIds: template.fieldIds,
    filters: template.filters,
    pathId: template.pathId,
    createdAt: template.createdAt,
    updatedAt: template.updatedAt,
    revision: template.revision,
  }
}

function idList(value: unknown): number[] | null {
  if (!Array.isArray(value)) return null
  const ids: number[] = []
  for (const item of value) {
    if (typeof item !== 'number' || !Number.isInteger(item) || item <= 0) return null
    if (!ids.includes(item)) ids.push(item)
  }
  return ids
}

function filtersOf(value: unknown): MockReportTemplateFilter[] | null {
  if (!Array.isArray(value)) return null
  const filters: MockReportTemplateFilter[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') return null
    const record = item as Record<string, unknown>
    const columnId = typeof record.columnId === 'string' ? record.columnId.trim() : ''
    const kind = record.kind
    if (!columnId || columnId.length > 200 || (kind !== 'text' && kind !== 'number' && kind !== 'date' && kind !== 'choice' && kind !== 'file')) return null
    const filter: MockReportTemplateFilter = { columnId, kind }
    if (record.presence === 'filled' || record.presence === 'empty') filter.presence = record.presence
    if (typeof record.text === 'string') filter.text = record.text.slice(0, 500)
    if (typeof record.from === 'string') filter.from = record.from.slice(0, 40)
    if (typeof record.to === 'string') filter.to = record.to.slice(0, 40)
    if (Array.isArray(record.values) && record.values.every((entry) => typeof entry === 'string')) {
      filter.values = record.values.slice(0, 50).map((entry) => entry.slice(0, 200))
    }
    if ((kind === 'number' || kind === 'date') && filter.from && filter.to && filter.from > filter.to) return null
    filters.push(filter)
  }
  return filters
}

function selectionOf(state: MockState, organizationId: number, body: Record<string, unknown>) {
  const title = typeof body.title === 'string' ? body.title.trim() : ''
  const nodeIds = idList(body.nodeIds)
  const tabIds = idList(body.tabIds)
  const fieldIds = idList(body.fieldIds)
  const filters = filtersOf(body.filters)
  const pathId = body.pathId == null || body.pathId === '' ? null : typeof body.pathId === 'string' ? body.pathId.slice(0, 200) : undefined
  if (!title || title.length > TITLE_LIMIT) return problem(state, 400, 'invalid_name', 'Введите название шаблона отчёта.')
  if (!nodeIds || !tabIds || !fieldIds || !filters || pathId === undefined || nodeIds.length === 0 || fieldIds.length === 0) {
    return problem(state, 400, 'empty_template', 'Выберите узлы и поля отчёта. Шаблон не сохранён.')
  }
  const nodes = new Set(state.constructorNodes.filter((node) => node.organizationId === organizationId).map((node) => node.id))
  const tabs = state.constructorTabs.filter((tab) => tab.organizationId === organizationId)
  const fields = state.constructorFields.filter((field) => field.organizationId === organizationId)
  if (nodeIds.some((id) => !nodes.has(id))) return problem(state, 400, 'invalid_relation', 'A selected node does not belong to this organization. Nothing was saved.')
  if (tabIds.some((id) => !tabs.some((tab) => tab.id === id && nodeIds.includes(tab.nodeId)))) {
    return problem(state, 400, 'invalid_relation', 'A selected tab does not belong to the chosen nodes. Nothing was saved.')
  }
  if (fieldIds.some((id) => !fields.some((field) => field.id === id && nodeIds.includes(field.nodeId)))) {
    return problem(state, 400, 'invalid_relation', 'A selected field does not belong to this organization. Nothing was saved.')
  }
  return { title, nodeIds, tabIds, fieldIds, filters, pathId }
}

function duplicateTitle(items: MockReportTemplate[], title: string, exceptId?: string): boolean {
  const key = title.toLocaleLowerCase()
  return items.some((item) => item.id !== exceptId && item.title.toLocaleLowerCase() === key)
}

export function listReportTemplates(state: MockState, token: string | null, organizationId: number): FlowResult {
  const access = gate(state, token, organizationId, 'read')
  if (!access.ok) return access.result
  return done(state, 200, { templates: owned(state, organizationId, access.userId).map(dto) })
}

export function readReportTemplate(state: MockState, token: string | null, organizationId: number, templateId: string): FlowResult {
  const access = gate(state, token, organizationId, 'read')
  if (!access.ok) return access.result
  const template = owned(state, organizationId, access.userId).find((item) => item.id === templateId)
  if (!template) return done(state, 404, { code: 'not_found' })
  return done(state, 200, dto(template))
}

export function createReportTemplate(state: MockState, token: string | null, organizationId: number, body: Record<string, unknown>): FlowResult {
  const access = gate(state, token, organizationId, 'generate')
  if (!access.ok) return access.result
  const selection = selectionOf(state, organizationId, body)
  if ('status' in selection) return selection
  const mine = owned(state, organizationId, access.userId)
  if (duplicateTitle(mine, selection.title)) {
    return problem(state, 409, 'duplicate_title', 'Шаблон с таким названием уже существует.')
  }
  const now = new Date().toISOString()
  const template: MockReportTemplate = {
    id: `rtpl-${crypto.randomUUID()}`,
    organizationId,
    ownerUserId: access.userId,
    title: selection.title,
    nodeIds: selection.nodeIds,
    tabIds: selection.tabIds,
    fieldIds: selection.fieldIds,
    filters: selection.filters,
    pathId: selection.pathId,
    createdAt: now,
    updatedAt: now,
    revision: 1,
  }
  return done({ ...state, reportTemplates: [...templatesOf(state), template] }, 201, dto(template))
}

export function updateReportTemplate(
  state: MockState,
  token: string | null,
  organizationId: number,
  templateId: string,
  body: Record<string, unknown>,
): FlowResult {
  const access = gate(state, token, organizationId, 'generate')
  if (!access.ok) return access.result
  const current = owned(state, organizationId, access.userId).find((item) => item.id === templateId)
  if (!current) return done(state, 404, { code: 'not_found' })
  if (body.revision !== current.revision) {
    return problem(state, 409, 'stale_write', 'Шаблон изменился. Обновите список и повторите сохранение. Данные отчёта не изменены.')
  }
  const selection = selectionOf(state, organizationId, body)
  if ('status' in selection) return selection
  if (duplicateTitle(owned(state, organizationId, access.userId), selection.title, current.id)) {
    return problem(state, 409, 'duplicate_title', 'Шаблон с таким названием уже существует.')
  }
  const template: MockReportTemplate = {
    ...current,
    title: selection.title,
    nodeIds: selection.nodeIds,
    tabIds: selection.tabIds,
    fieldIds: selection.fieldIds,
    filters: selection.filters,
    pathId: selection.pathId,
    updatedAt: new Date().toISOString(),
    revision: current.revision + 1,
  }
  return done({
    ...state,
    reportTemplates: templatesOf(state).map((item) => item.id === template.id ? template : item),
  }, 200, dto(template))
}

export function deleteReportTemplate(state: MockState, token: string | null, organizationId: number, templateId: string): FlowResult {
  const access = gate(state, token, organizationId, 'generate')
  if (!access.ok) return access.result
  const current = owned(state, organizationId, access.userId).find((item) => item.id === templateId)
  if (!current) return done(state, 404, { code: 'not_found' })
  return done({
    ...state,
    reportTemplates: templatesOf(state).filter((item) => item.id !== current.id),
  }, 200, { id: current.id })
}
