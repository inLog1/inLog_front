import { sampleProjection } from '../samples/projection'
import { registryConfig, steelWorkspace } from '../samples/registry-settings'
import { http } from 'msw'
import type { MockState } from '../db/types'
import { bearer, commit, load, MOCK_PREFIX, readJson, reply } from '../http'
import { allows, enter } from '../personnel/gate'
import { createRecord, listFields, listNodes, listRecordOptions } from '../constructor/service'
import type { AdminPanelGroup, AdminPanelNode } from '../../../entities/admin/model/types'
import { defaultLabSettings, eligibleLabSamples, assignmentObjectIds, fieldTarget, labRef, researchChoices, type LabRequest, type LabSave, type LabSettings, type LabWorkspace, type LabRecord, type LabDecision, labRequestClosed, labStageLabel, stageDecisions } from '../../../entities/request/model/lab-request'

type LabState = MockState & { labRequestSettings?: Record<number, LabSettings>; labRequests?: LabRequest[] }
function initiatorId(_state: MockState, row: LabRequest) {
  return row.authorId
}
function availableActions(state: MockState, userId: number, row: LabRequest): LabDecision[] {
  if (labRequestClosed(row)) return []
  const own = initiatorId(state, row) === userId
  if (row.stageId === 'rework') return own ? [...(allows(state, userId, row.organizationId, 'requests', 'send') ? ['resubmit' as const] : []), ...(allows(state, userId, row.organizationId, 'requests', 'cancel') ? ['withdraw' as const] : [])] : []
  const enabled = stageDecisions(row.settings, row.settings.stages.findIndex(step => step.id === row.stageId))
  return enabled.filter(action => action === 'withdraw' ? own && allows(state, userId, row.organizationId, 'requests', 'cancel') : allows(state, userId, row.organizationId, 'requests', action === 'reject' ? 'reject' : 'accept'))
}
const fail = (state: MockState, detail: string, status = 400) => ({ state, status, body: { code: 'invalid_lab_request', detail } })

export function readLabWorkspace(state: MockState, token: string | null, organizationId: number) {
  const gate = enter(state, token, organizationId, 'requests', 'read')
  if (!gate.ok) return gate.result
  if (!steelWorkspace(state, organizationId)) return fail(state, 'Металлургические заявки недоступны для этой структуры.', 404)
  for (const resource of ['samples', 'constructor.schema', 'constructor.records']) if (!allows(state, gate.user.id, organizationId, resource, 'read')) return fail(state, 'Нет доступа к пробам или конструктору БД.', 403)
  const nodesResult = listNodes(state, token, organizationId)
  const fieldsResult = listFields(state, token, organizationId, {})
  if (nodesResult.status !== 200) return nodesResult
  if (fieldsResult.status !== 200) return fieldsResult
  const nodes = nodesResult.body as AdminPanelNode[], fields = fieldsResult.body as AdminPanelGroup[]
  const records: LabRecord[] = nodes.flatMap(node => (listRecordOptions(state, token, organizationId, node.id, null).body as Omit<LabRecord, 'nodeId'>[]).map(row => ({ ...row, nodeId: node.id })))
  const data: LabWorkspace = {
    organizationId, registryFields: registryConfig(state, organizationId).fields, nodes, fields, records,
    settings: (state as LabState).labRequestSettings?.[organizationId] ?? defaultLabSettings(nodes, fields),
    requests: ((state as LabState).labRequests ?? []).filter(row => row.organizationId === organizationId).map(row => ({ ...row, authorId: initiatorId(state, row) })),
    actions: Object.fromEntries(((state as LabState).labRequests ?? []).filter(row => row.organizationId === organizationId).map(row => [row.id, availableActions(state, gate.user.id, row)])),
    editableRequestIds: ((state as LabState).labRequests ?? []).filter(row => row.organizationId === organizationId && !labRequestClosed(row) && allows(state, gate.user.id, organizationId, 'requests', 'update') && (row.stageId !== 'rework' || initiatorId(state, row) === gate.user.id)).map(row => row.id),
    samples: sampleProjection(state, token, organizationId, (state.samples ?? []).filter(row => row.organizationId === organizationId && !row.deletedAt)).map(row => ({ id: row.id, code: row.code, marking: row.externalCode ?? '', stage: row.stage ?? 'Поступила', recordId: row.constructorBinding?.recordId, nodeId: row.constructorBinding?.nodeId, source: { ...row, photo: undefined } })),
    directories: Object.fromEntries(state.directoryDefinitions.filter(dir => dir.organizationId === organizationId && !dir.archived).map(dir => [dir.id, state.directoryEntries.filter(entry => entry.organizationId === organizationId && entry.directoryId === dir.id && !entry.archived).map(entry => ({ value: '@directory:' + entry.id, label: Object.values(entry.values).filter(Boolean).join(' · ') }))])),
    permissions: { create: allows(state, gate.user.id, organizationId, 'requests', 'create'), update: allows(state, gate.user.id, organizationId, 'requests', 'update'), configure: allows(state, gate.user.id, organizationId, 'constructor.schema', 'update'), createObjects: allows(state, gate.user.id, organizationId, 'constructor.records', 'create') },
  }
  return { state, status: 200, body: data }
}

function settingsIssue(settings: LabSettings, data: LabWorkspace): string | null {
  if (!settings || !Array.isArray(settings.general) || !Array.isArray(settings.stages) || !Array.isArray(settings.columns)) return 'Некорректные настройки.'
  if (settings.stages.length < 2 || settings.stages.length > 15 || settings.stages.some(step => !step.id || !step.label?.trim()) || new Set(settings.stages.map(step => step.id)).size !== settings.stages.length) return 'Нужны как минимум начальный и конечный этапы с уникальными ID и названиями.'
  if (!settings.general.length || settings.general.length > 40 || new Set(settings.general.map(field => field.id)).size !== settings.general.length || settings.general.some(field => !field.id || !field.label?.trim() || !['text', 'date', 'select'].includes(field.type))) return 'Проверьте поля карточки заявки.'
  if (!settings.columns.includes('number') || settings.columns.some(key => !['number', 'title', 'stage', 'customer', 'due', 'objects', 'samples', 'updatedAt'].includes(key)) || new Set(settings.columns).size !== settings.columns.length) return 'Проверьте колонки реестра заявок.'
  if (settings.stages.slice(0, -1).some(step => !step.action?.trim())) return 'Укажите название действия для перехода на следующий этап.'
  for (const selection of [settings.objects, settings.research]) {
    if (!selection || !Array.isArray(selection.nodeIds) || !Array.isArray(selection.tabIds) || !Array.isArray(selection.fieldIds)) return 'Выберите структуру в дереве.'
    if (selection.nodeIds.some(id => !data.nodes.some(node => node.id === id)) || selection.fieldIds.some(id => !data.fields.some(field => field.id === id && selection.nodeIds.includes(field.group))) || selection.tabIds.some(id => !data.nodes.some(node => selection.nodeIds.includes(node.id) && node.pre_made_structure_elements?.some(tab => tab.id === id)))) return 'Структура БД изменилась. Повторите выбор в дереве.'
  }
  if (settings.stages.some(step => ['rework', 'withdrawn', 'rejected', 'cancelled'].includes(step.id) || step.decisions !== undefined && (!Array.isArray(step.decisions) || step.decisions.some(action => !['withdraw', 'reject', 'rework'].includes(action))))) return 'Проверьте действия этапов. Служебные состояния добавляются автоматически.'
  if (settings.samplePicker && (!Array.isArray(settings.samplePicker.fieldIds) || !settings.samplePicker.fieldIds.includes('code') || settings.samplePicker.fieldIds.length > 60 || settings.samplePicker.fieldIds.some(id => typeof id !== 'string'))) return 'Выберите поля списка проб, включая ID пробы.'
  if (!settings.objects.nodeIds.length) return 'Выберите объекты в дереве БД.'
  if (!researchChoices(settings, data.nodes, data.fields).length) return 'Выберите вкладки исследований и их параметры в дереве БД.'
  return null
}

export function saveLabSettings(state: MockState, token: string | null, organizationId: number, body: Record<string, unknown>) {
  const dataResult = readLabWorkspace(state, token, organizationId)
  if (dataResult.status !== 200) return dataResult
  const data = dataResult.body as LabWorkspace
  if (!data.permissions.configure) return fail(state, 'Настройка доступна администратору.', 403)
  const settings = body.settings as LabSettings
  if (settings?.revision !== data.settings.revision) return fail(state, 'Настройки уже изменились. Обновите страницу.', 409)
  const issue = settingsIssue(settings, data)
  if (issue) return fail(state, issue)
  const next = { ...settings, revision: settings.revision + 1 }
  return { state: { ...state, labRequestSettings: { ...(state as LabState).labRequestSettings, [organizationId]: next } } as LabState, status: 200, body: next }
}

export function saveLabRequest(state: MockState, token: string | null, organizationId: number, command: LabSave) {
  const dataResult = readLabWorkspace(state, token, organizationId)
  if (dataResult.status !== 200) return dataResult
  const data = dataResult.body as LabWorkspace
  if (!command || typeof command !== 'object') return fail(state, 'Некорректные данные заявки.')
  const decision = command.decision ?? (command.cancel ? 'withdraw' : undefined)
  if (decision && !['withdraw', 'reject', 'rework', 'resubmit'].includes(decision)) return fail(state, 'Неизвестное действие.')
  if (decision && command.advance) return fail(state, 'Выберите одно действие.')
  const permission = decision ? ({ withdraw: 'cancel', reject: 'reject', rework: 'accept', resubmit: 'send' } as const)[decision] : command.id ? 'update' : 'create'
  const gate = enter(state, token, organizationId, 'requests', permission)
  if (!gate.ok) return gate.result
  const old = command.id ? data.requests.find(row => row.id === command.id) : undefined
  if (command.id && !old) return fail(state, 'Заявка не найдена.', 404)
  if (old && old.revision !== command.revision) return fail(state, 'Заявка уже изменена. Обновите её перед сохранением.', 409)
  const settings = old?.settings ?? data.settings
  if (settings.revision !== command.settingsRevision) return fail(state, 'Настройки изменились. Откройте форму заново.', 409)
  if (decision) {
    if (!old || !availableActions(state, gate.user.id, old).includes(decision)) return fail(state, 'Действие недоступно на этом этапе или для этого пользователя.', 403)
    const reason = typeof command.reason === 'string' ? command.reason.trim() : ''
    if (decision !== 'resubmit' && (!reason || reason.length > 2000)) return fail(state, 'Укажите причину (до 2000 символов).')
    if (decision === 'resubmit') {
      const missing = settings.general.find(field => field.required && !old.values[field.id]?.trim())
      if (missing || !old.objects.length) return fail(state, missing ? 'Заполните поле «' + missing.label + '» и сохраните заявку.' : 'Добавьте объект и сохраните заявку.')
    }
    const target = decision === 'withdraw' ? 'withdrawn' : decision === 'reject' ? 'rejected' : decision === 'rework' ? 'rework' : settings.stages[1].id
    const now = new Date().toISOString(), actor = [gate.user.surname, gate.user.name].filter(Boolean).join(' ')
    const changed: LabRequest = { ...old, authorId: initiatorId(state, old), revision: old.revision + 1, stageId: target, decisionReason: decision === 'resubmit' ? undefined : reason, updatedAt: now, history: [...old.history, { at: now, actor, text: `${decision === 'resubmit' ? 'Заявка направлена повторно' : decision === 'rework' ? 'Заявка возвращена на доработку' : decision === 'reject' ? 'Заявка отклонена лабораторией' : 'Заявка отозвана инициатором'} → ${labStageLabel({ ...old, stageId: target })}${reason ? '. Причина: ' + reason : ''}` }] }
    return { state: { ...state, labRequests: [...((state as LabState).labRequests ?? []).filter(row => row.id !== old.id), changed] } as LabState, status: 200, body: changed }
  }
  const stepIndex = old ? settings.stages.findIndex(step => step.id === old.stageId) : 0
  if (old && labRequestClosed(old)) return fail(state, 'Заявка завершена и доступна только для чтения.')
  if (old?.stageId === 'rework' && initiatorId(state, old) !== gate.user.id) return fail(state, 'Заявку на доработке изменяет инициатор.', 403)
  if (command.advance && old?.stageId === 'rework') return fail(state, 'Используйте действие «Направить повторно».')

  if (!command.values || Object.values(command.values).some(value => typeof value !== 'string' || value.length > 5000) || !Array.isArray(command.objects) || !Array.isArray(command.drafts) || !Array.isArray(command.assignments) || command.drafts.length > 50 || command.objects.length > 100 || command.assignments.length > 200) return fail(state, 'Некорректные данные заявки.')
  if (command.assignments.some(line => !line || !Array.isArray(line.sampleIds) || !Array.isArray(line.fieldIds) || line.objectIds !== undefined && (!Array.isArray(line.objectIds) || line.objectIds.some(id => !Number.isSafeInteger(id))))) return fail(state, 'Проверьте объекты и пробы назначения.')

  for (const field of settings.general) {
    const value = command.values[field.id]
    if (value && (field.type === 'select' && !field.options?.includes(value) || field.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(value))) return fail(state, 'Проверьте значение поля «' + field.label + '».')
  }
  const issue = settingsIssue(settings, data)
  if (issue) return fail(state, issue)
  const objects = command.objects.map(row => ({ ...row }))
  if (objects.some(row => !Number.isSafeInteger(row.nodeId) || !Number.isSafeInteger(row.recordId))) return fail(state, 'Некорректная ссылка на объект.')
  if (new Set(objects.map(row => row.recordId)).size !== objects.length) return fail(state, 'Объект добавлен несколько раз.')
  if (command.drafts.some(row => !Number.isSafeInteger(row.id) || row.id >= 0 || !row.values || Object.values(row.values).some(value => typeof value !== 'string')) || new Set(command.drafts.map(row => row.id)).size !== command.drafts.length) return fail(state, 'Проверьте новые объекты.')
  const pending = command.drafts.filter(row => objects.some(object => object.recordId === row.id))
  // Include referenced drafts, but never commit a removed/unreferenced temporary record.
  for (let pass = 0; pass < command.drafts.length; pass++) for (const draft of [...pending]) for (const value of Object.values(draft.values)) {
    const ref = labRef(value), dependency = command.drafts.find(row => row.id === ref)
    if (dependency && !pending.includes(dependency)) pending.push(dependency)
  }
  let candidate = state
  const ids = new Map<number, number>()
  while (pending.length) {
    const index = pending.findIndex(row => Object.values(row.values).every(value => { const ref = labRef(value); return ref == null || ref >= 0 || ids.has(ref) }))
    if (index < 0) return fail(state, 'Проверьте связи новых объектов: есть незаполненная или циклическая связь.')
    const [draft] = pending.splice(index, 1)
    const node = data.nodes.find(node => node.id === draft.nodeId)
    if (!node || !settings.objects.nodeIds.includes(node.id) || ['Проба', 'Испытания', 'Результаты испытаний'].includes(node.name_ru)) return fail(state, 'Создание этого объекта не разрешено настройками.')
    const own = data.fields.filter(field => field.group === node.id && !field.structure_element && field.name_en !== 'Identifier')
    const required = node.required_relation_field_ids ?? []
    if (required.some(id => !draft.values[String(id)])) return fail(state, 'Заполните обязательные связи нового объекта.')
    if (Object.entries(draft.values).some(([key, value]) => value && !own.some(field => String(field.id) === key && (settings.objects.fieldIds.includes(field.id) || fieldTarget(field))))) return fail(state, 'В новом объекте есть недоступные поля.')
    const named = own.filter(field => !fieldTarget(field) && field.type !== 'file')
    if (!named.some(field => draft.values[String(field.id)]?.trim())) return fail(state, 'Укажите название или номер нового объекта.')
    const body = Object.fromEntries(own.filter(field => draft.values[String(field.id)]).map(field => { const raw = draft.values[String(field.id)], ref = labRef(raw); return [field.name_en, { type: field.type, value: ref != null && ref < 0 ? '@record:' + ids.get(ref) : raw }] }))
    const created = createRecord(candidate, token, organizationId, { group: node.id, data: body })
    if (created.status !== 201) return { ...created, state }
    candidate = created.state
    ids.set(draft.id, (created.body as { id: number }).id)
  }
  for (const object of objects) {
    object.recordId = ids.get(object.recordId) ?? object.recordId
    if (!settings.objects.nodeIds.includes(object.nodeId) || !candidate.constructorRecords.some(row => row.organizationId === organizationId && row.nodeId === object.nodeId && row.id === object.recordId && !row.tabId)) return fail(state, 'Выбранный объект больше недоступен.')
    if (data.nodes.some(node => node.id === object.nodeId && ['Проба', 'Испытания', 'Результаты испытаний'].includes(node.name_ru))) return fail(state, 'Выберите объект исследования, а затем его пробы.')
  }
  const refreshed = readLabWorkspace(candidate, token, organizationId).body as LabWorkspace
  const assignments = command.assignments.map(line => ({ ...line, objectIds: line.objectIds === undefined ? assignmentObjectIds(line, objects, refreshed) : Array.isArray(line.objectIds) ? line.objectIds.map(id => ids.get(id) ?? id) : [] }))
  const previousAssignments = (old?.assignments ?? []).map(line => ({ ...line, objectIds: assignmentObjectIds(line, old!.objects, data) }))
  if (JSON.stringify(assignments) !== JSON.stringify(previousAssignments) && !allows(state, gate.user.id, organizationId, 'requests', 'manage_program')) return fail(state, 'Нет права изменять программу испытаний.', 403)
  const research = researchChoices(settings, data.nodes, data.fields)
  if (new Set(command.assignments.map(line => line.id)).size !== command.assignments.length) return fail(state, 'Повторяющиеся строки программы испытаний.')
  const pairs = new Set<string>()
  for (const line of assignments) {
    if (!line.objectIds.length || line.objectIds.some(id => !objects.some(object => object.recordId === id))) return fail(state, 'Укажите объекты назначения из этой заявки.')
    const assignedObjects = objects.filter(object => line.objectIds.includes(object.recordId))
    const eligible = new Set(eligibleLabSamples(assignedObjects, refreshed).map(sample => sample.id))
    if (assignedObjects.some(object => !eligibleLabSamples([object], refreshed).some(sample => line.sampleIds.includes(sample.id)))) return fail(state, 'У каждого объекта назначения должна быть выбрана хотя бы одна его проба.')
    const choice = research.find(tab => tab.id === line.tabId)
    if (!choice || !Array.isArray(line.fieldIds) || !Array.isArray(line.sampleIds) || !line.sampleIds.length || !line.fieldIds.length || line.fieldIds.some(id => !choice.fields.some(field => field.id === id)) || line.sampleIds.some(id => !eligible.has(id)) || typeof line.note !== 'string' || line.note.length > 5000) return fail(state, 'Проверьте программу: исследования, параметры и пробы должны соответствовать выбранным объектам и структуре БД.')
    for (const sampleId of line.sampleIds) for (const fieldId of line.fieldIds) { const pair = `${sampleId}:${line.tabId}:${fieldId}`; if (pairs.has(pair)) return fail(state, 'Одно испытание для одной пробы назначено повторно.'); pairs.add(pair) }
  }
  if (command.advance) {
    const action = ({draft:'send', review:'accept', approval:'approve_program', work:'manage_program'} as Record<string,string>)[settings.stages[stepIndex]?.id] ?? 'manage_program'
    if (!allows(state, gate.user.id, organizationId, 'requests', action)) return fail(state, 'Нет права выполнять этот переход.', 403)
    const missing = settings.general.find(field => field.required && !command.values[field.id]?.trim())
    if (missing) return fail(state, 'Заполните поле «' + missing.label + '».')
    if (!objects.length) return fail(state, 'Добавьте объект исследования.')
    if (stepIndex >= 1 && !command.assignments.length) return fail(state, 'Назначьте исследования конкретным пробам перед согласованием программы.')
  }
  const now = new Date().toISOString()
  const stageId = command.cancel ? 'cancelled' : command.advance ? settings.stages[Math.min(stepIndex + 1, settings.stages.length - 1)].id : old?.stageId ?? settings.stages[0].id
  const actor = [gate.user.surname, gate.user.name].filter(Boolean).join(' ')
  const row: LabRequest = { authorId: old ? initiatorId(state, old) : gate.user.id, id: old?.id ?? crypto.randomUUID(), organizationId, number: old?.number ?? 'ЗИ-' + String(data.requests.length + 1).padStart(5, '0'), revision: (old?.revision ?? 0) + 1, createdAt: old?.createdAt ?? now, updatedAt: now, settings, stageId, values: { ...command.values }, objects, assignments, history: [...(old?.history ?? []), { at: now, actor, text: !old ? 'Создана заявка' : stageId !== old.stageId ? 'Этап: ' + (stageId === 'cancelled' ? 'Отменена' : settings.stages.find(step => step.id === stageId)?.label) : 'Сохранены изменения заявки' }, ...(ids.size ? [{ at: now, actor, text: `Создано объектов в БД: ${ids.size}` }] : []), ...(!old || JSON.stringify(old.assignments) !== JSON.stringify(command.assignments) ? [{ at: now, actor, text: `Программа испытаний: ${command.assignments.length} назначений, проб: ${new Set(command.assignments.flatMap(line => line.sampleIds)).size}` }] : [])] }
  const next: LabState = { ...candidate, labRequests: [...((candidate as LabState).labRequests ?? []).filter(item => item.id !== row.id), row] }
  return { state: next, status: old ? 200 : 201, body: row }
}

export const labRequestHandlers = [
  http.get(`${MOCK_PREFIX}/lab-requests/:organizationId/availability/`, async ({request, params}) => {const state = await load(); if (state instanceof Response) return state; const id = Number(params.organizationId); const gate = enter(state, bearer(request), id, 'requests','read'); return reply(gate.ok ? {state,status:200,body:{enabled:steelWorkspace(state,id)}} : gate.result)}),
  http.get(`${MOCK_PREFIX}/lab-requests/:organizationId/`, async ({ request, params }) => { const state = await load(); if (state instanceof Response) return state; return reply(readLabWorkspace(state, bearer(request), Number(params.organizationId))) }),
  http.put(`${MOCK_PREFIX}/lab-requests/:organizationId/settings/`, async ({ request, params }) => { const body = await readJson(request); return commit(state => saveLabSettings(state, bearer(request), Number(params.organizationId), body)) }),
  http.post(`${MOCK_PREFIX}/lab-requests/:organizationId/`, async ({ request, params }) => { const body = await readJson(request); return commit(state => saveLabRequest(state, bearer(request), Number(params.organizationId), body as unknown as LabSave)) }),
]
