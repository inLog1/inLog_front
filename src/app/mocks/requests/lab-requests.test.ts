import { expect, it } from 'vitest'
import { createSeed } from '../db/seed'
import { PUBLIC_FIXTURE_PASSWORD } from '../db/constants'
import { loginWithPassword } from '../auth/flow'
import { applyConstructorTemplate } from '../constructor/templates'
import { createRecord } from '../constructor/service'
import { STEEL_PIPE_TEMPLATE_ID } from '../../../entities/admin/model/constructor-steel-template'
import { directoryRef } from '../../../entities/admin/model/constructor-refs'
import { registerSample } from '../samples/service'
import { readLabWorkspace, saveLabRequest, saveLabSettings } from './lab-requests'
import { eligibleLabSamples, researchChoices, type LabRequest, type LabSave, type LabWorkspace } from '../../../entities/request/model/lab-request'
import type { Sample } from '../../../entities/sample'

function fixture() {
  const login = loginWithPassword(createSeed(), 'owner@example.test', PUBLIC_FIXTURE_PASSWORD)
  const token = (login.body as { access_token: string }).access_token
  let state = applyConstructorTemplate(login.state, token, 102, STEEL_PIPE_TEMPLATE_ID).state
  const node = (name: string) => state.constructorNodes.find(node => node.organizationId === 102 && node.nameRu === name)!
  const field = (name: string, label: string) => state.constructorFields.find(field => field.nodeId === node(name).id && !field.tabId && field.nameRu === label)!
  const values = Object.fromEntries(['Тип пробы', 'Вид пробы'].map((key, index) => {
    const source = field('Проба', key)
    return [source.id, directoryRef(state.directoryEntries.find(entry => entry.directoryId === source.directoryId && Object.values(entry.values).includes(['Патрубок', 'Первичная'][index]))!.id)]
  }))
  const created = registerSample(state, token, { organizationId: 102, sampleType: 'Другое', field: 'Завод', well: 'Труба', location: 'Склад', receivedAt: '2026-12-18', constructorOrigin: { nodeId: node('Изделие / заготовка').id, recordId: -2, values, draftRecords: [
    { id: -1, nodeId: node('Завод-заказчик').id, values: { [field('Завод-заказчик', 'Название').id]: 'Завод 1' } },
    { id: -2, nodeId: node('Изделие / заготовка').id, values: { [field('Изделие / заготовка', 'ID завод-заказчик').id]: '@record:-1', [field('Изделие / заготовка', 'Наименование / обозначение').id]: 'Труба 1' } },
  ] } })
  expect(created.status, JSON.stringify(created.body)).toBe(201)
  state = created.state
  const sample = (created.body as { sample: Sample }).sample
  const data = readLabWorkspace(state, token, 102).body as LabWorkspace
  const product = data.records.find(row => row.nodeId === node('Изделие / заготовка').id)!
  const command: LabSave = { settingsRevision: 0, values: { title: 'Проверка', customer: 'Заказчик' }, objects: [{ nodeId: product.nodeId, recordId: product.id }], drafts: [], assignments: [] }
  return { state, token, data, command, sample, node, field }
}

it('uses existing registered samples, stores assignments without changing the sample registry or creating measurement results', () => {
  const { state, token, data, command, sample } = fixture()
  expect(eligibleLabSamples(command.objects, data).map(row => row.id)).toContain(sample.id)
  const research = researchChoices(data.settings, data.nodes, data.fields).find(row => row.label === 'Растяжение')!
  command.assignments = [{ id: 'line-1', tabId: research.id, fieldIds: [research.fields[0].id], sampleIds: [sample.id], note: 'Плановое испытание' }]
  const saved = saveLabRequest(state, token, 102, command)
  expect(saved.status, JSON.stringify(saved.body)).toBe(201)
  expect(saved.state.samples).toBe(state.samples)
  expect(saved.state.constructorRecords).toBe(state.constructorRecords)
  const restored = readLabWorkspace(saved.state, token, 102).body as LabWorkspace
  expect(restored.requests[0].assignments[0].sampleIds).toEqual([sample.id])
})

it('lets a laboratory request reader view requests without access to the sample registry', () => {
  const { state, token, command } = fixture()
  const saved = saveLabRequest(state, token, 102, command)
  expect(saved.status).toBe(201)
  const scope = { type: 'organization' as const, organizationId: 102, corporationId: 1 }
  const login = loginWithPassword({
    ...saved.state,
    roles: [...saved.state.roles, { id: 'role-request-reader', displayName: 'Читатель заявок', grantIds: ['g-requests-read'], delegationGrantIds: [], ownerScope: scope }],
    assignments: [...saved.state.assignments, { id: 'asg-request-reader', userId: 4, roleId: 'role-request-reader', scope }],
  }, 'employee.b@example.test', PUBLIC_FIXTURE_PASSWORD)
  const readerToken = (login.body as { access_token: string }).access_token
  const workspace = readLabWorkspace(login.state, readerToken, 102)
  expect(workspace.status).toBe(200)
  expect(workspace.body).toMatchObject({
    requests: [{ id: (saved.body as LabRequest).id, values: command.values }],
    records: [],
    samples: [],
    directories: {},
    permissions: { create: false, update: false, configure: false },
  })
  expect(saveLabRequest(login.state, readerToken, 102, command).status).toBe(403)
})

it('commits referenced new objects atomically and skips removed drafts', () => {
  const { state, token, command, node, field } = fixture()
  command.objects = [{ nodeId: node('Заготовка или слиток').id, recordId: -2 }]
  command.drafts = [
    { id: -1, nodeId: node('Плавка').id, values: { [field('Плавка', 'Номер').id]: 'Новая плавка' } },
    { id: -2, nodeId: node('Заготовка или слиток').id, values: { [field('Заготовка или слиток', 'Номер').id]: 'Новая заготовка', [field('Заготовка или слиток', 'ID Плавка').id]: '@record:-1' } },
    { id: -3, nodeId: node('Партия труб').id, values: { [field('Партия труб', 'Номер').id]: 'Не сохранять' } },
  ]
  const saved = saveLabRequest(state, token, 102, command)
  expect(saved.status, JSON.stringify(saved.body)).toBe(201)
  expect(saved.state.constructorRecords).toHaveLength(state.constructorRecords.length + 2)
  expect((saved.body as LabRequest).objects[0].recordId).toBeGreaterThan(0)
  expect(saved.state.constructorRecords.flatMap(row => row.values).some(cell => cell.value === 'Не сохранять')).toBe(false)
  expect(saved.state.samples).toBe(state.samples)
  const invalid = saveLabRequest(state, token, 102, { ...command, assignments: [{ id: 'bad', tabId: -1, fieldIds: [1], sampleIds: ['foreign-sample'], note: '' }] })
  expect(invalid.status).toBe(400)
  expect(invalid.state).toBe(state)
})

it('rejects unrelated samples, duplicate assignments and stale saves', () => {
  const { state, token, command, data, sample, node, field } = fixture()
  const tab = researchChoices(data.settings, data.nodes, data.fields)[0]
  const line = { id: 'a', tabId: tab.id, fieldIds: [tab.fields[0].id], sampleIds: [sample.id], note: '' }
  expect(saveLabRequest(state, token, 102, { ...command, assignments: [line, { ...line, id: 'b' }] }).status).toBe(400)
  expect(saveLabRequest(state, token, 102, { ...command, objects: [{ nodeId: node('Плавка').id, recordId: -1 }], drafts: [{ id: -1, nodeId: node('Плавка').id, values: { [field('Плавка', 'Номер').id]: 'Другая плавка' } }], assignments: [line] }).state).toBe(state)
  const saved = saveLabRequest(state, token, 102, command)
  const row = saved.body as LabRequest
  expect(saveLabRequest(saved.state, token, 102, { ...command, id: row.id, revision: 0 }).status).toBe(409)
})

it('validates stage transitions, preserves settings versions and prevents access to another laboratory', () => {
  const { state, token, data, command } = fixture()
  expect(saveLabRequest(state, token, 102, { ...command, values: {}, advance: true }).status).toBe(400)
  const saved = saveLabRequest(state, token, 102, { ...command, advance: true })
  const row = saved.body as LabRequest
  expect(row.stageId).toBe('review')
  expect(saveLabRequest(saved.state, token, 102, { ...command, id: row.id, revision: row.revision, advance: true }).status).toBe(400)
  const settings = saveLabSettings(saved.state, token, 102, { settings: { ...data.settings, general: data.settings.general.map(field => ({ ...field, label: field.label + ' новое' })) } })
  expect(settings.status).toBe(200)
  expect((readLabWorkspace(settings.state, token, 102).body as LabWorkspace).requests[0].settings.revision).toBe(0)
  expect(saveLabSettings(settings.state, token, 102, { settings: data.settings }).status).toBe(409)
  expect(readLabWorkspace(state, token, 101).status).toBe(404)
  const member = loginWithPassword(state, 'employee.b@example.test', PUBLIC_FIXTURE_PASSWORD)
  const memberToken = (member.body as { access_token: string }).access_token
  expect(saveLabSettings(member.state, memberToken, 102, { settings: data.settings }).status).toBe(403)
})

it('binds each assignment to its selected objects, not to every object in the request', () => {
  const { state, token, data, command, sample, node, field } = fixture()
  const original = state.constructorRecords.find(row => row.id === command.objects[0].recordId)!
  const plantField = field('Изделие / заготовка', 'ID завод-заказчик')
  const secondProduct = createRecord(state, token, 102, { group: node('Изделие / заготовка').id, data: {
    [plantField.nameEn]: { type: plantField.type, value: original.values.find(cell => cell.fieldId === plantField.id)!.value },
    [field('Изделие / заготовка', 'Наименование / обозначение').nameEn]: { type: 'string', value: 'Другая труба' },
  } })
  expect(secondProduct.status).toBe(201)
  const secondId = (secondProduct.body as { id: number }).id
  const values = Object.fromEntries(['Тип пробы', 'Вид пробы'].map((name, index) => {
    const source = field('Проба', name)
    return [source.id, directoryRef(state.directoryEntries.find(entry => entry.directoryId === source.directoryId && Object.values(entry.values).includes(['Патрубок', 'Первичная'][index]))!.id)]
  }))
  const registered = registerSample(secondProduct.state, token, { organizationId: 102, sampleType: 'Другое', field: 'Завод', well: 'Другая труба', location: 'Склад', receivedAt: '2026-12-18', constructorOrigin: { nodeId: node('Изделие / заготовка').id, recordId: secondId, values } })
  expect(registered.status).toBe(201)
  const secondSample = (registered.body as { sample: Sample }).sample
  const objects = [...command.objects, { nodeId: node('Изделие / заготовка').id, recordId: secondId }]
  const tab = researchChoices(data.settings, data.nodes, data.fields)[0]
  const line = { id: 'explicit', tabId: tab.id, fieldIds: [tab.fields[0].id], objectIds: [objects[0].recordId], sampleIds: [secondSample.id], note: '' }
  const denied = saveLabRequest(registered.state, token, 102, { ...command, objects, assignments: [line] })
  expect(denied.status).toBe(400)
  expect(denied.state).toBe(registered.state)
  expect(saveLabRequest(registered.state, token, 102, { ...command, objects, assignments: [{ ...line, objectIds: [] }] }).status).toBe(400)
  const bulkLine = { ...line, objectIds: objects.map(object => object.recordId), sampleIds: [sample.id, secondSample.id] }
  const saved = saveLabRequest(registered.state, token, 102, { ...command, objects, assignments: [bulkLine] })
  expect(saved.status, JSON.stringify(saved.body)).toBe(201)
  const restored = (readLabWorkspace(saved.state, token, 102).body as LabWorkspace).requests[0]
  expect(restored.assignments[0].objectIds).toEqual(objects.map(object => object.recordId))
  expect(restored.assignments[0].sampleIds).toEqual([sample.id, secondSample.id])
  expect(saved.state.samples).toBe(registered.state.samples)
  expect(saveLabRequest(registered.state, token, 102, { ...command, objects, assignments: [{ ...bulkLine, sampleIds: [sample.id] }] }).status).toBe(400)
})

it('returns a request for rework and resubmits it without losing its assigned objects and samples', () => {
  const { state, token, data, command, sample } = fixture()
  const tab = researchChoices(data.settings, data.nodes, data.fields)[0]
  command.assignments = [{ id: 'line', tabId: tab.id, fieldIds: [tab.fields[0].id], sampleIds: [sample.id], note: '' }]
  const sent = saveLabRequest(state, token, 102, { ...command, advance: true })
  const row = sent.body as LabRequest
  const decision = { ...command, id: row.id, revision: row.revision, decision: 'rework' as const }
  expect(saveLabRequest(sent.state, token, 102, decision).status).toBe(400)
  const returned = saveLabRequest(sent.state, token, 102, { ...decision, reason: 'Уточните основание' })
  expect(returned.status).toBe(200)
  const rework = returned.body as LabRequest
  expect(rework.stageId).toBe('rework')
  expect(rework.assignments).toBe(row.assignments)
  expect(returned.state.samples).toBe(sent.state.samples)
  expect(returned.state.constructorRecords).toBe(sent.state.constructorRecords)
  const edited = saveLabRequest(returned.state, token, 102, { ...command, id: row.id, revision: rework.revision, values: { ...command.values, basis: 'Уточнённое основание' } })
  expect(edited.status).toBe(200)
  const changed = edited.body as LabRequest
  expect(changed.stageId).toBe('rework')
  const resubmitted = saveLabRequest(edited.state, token, 102, { ...command, id: row.id, revision: changed.revision, decision: 'resubmit' })
  expect(resubmitted.status).toBe(200)
  const reviewed = resubmitted.body as LabRequest
  expect(reviewed.stageId).toBe('review')
  expect(reviewed.values.basis).toBe('Уточнённое основание')
  expect(reviewed.assignments[0].sampleIds).toEqual([sample.id])
  expect(reviewed.history.some(event => event.text.includes('Уточните основание'))).toBe(true)
  expect(reviewed.history.at(-1)?.text).toContain('направлена повторно')
})

it('allows withdrawal only by the initiator and preserves rejected/withdrawn requests as read-only', () => {
  const { state, token, command } = fixture()
  const sent = saveLabRequest(state, token, 102, { ...command, advance: true })
  const row = sent.body as LabRequest
  const withdrawal = saveLabRequest(sent.state, token, 102, { ...command, id: row.id, revision: row.revision, decision: 'withdraw', reason: 'Отбор отменён' })
  expect(withdrawal.status).toBe(200)
  expect((withdrawal.body as LabRequest).stageId).toBe('withdrawn')
  expect(withdrawal.state.samples).toBe(sent.state.samples)
  expect(saveLabRequest(withdrawal.state, token, 102, { ...command, id: row.id, revision: (withdrawal.body as LabRequest).revision }).status).toBe(400)
  const rejected = saveLabRequest(sent.state, token, 102, { ...command, id: row.id, revision: row.revision, decision: 'reject', reason: 'Нет подходящего оборудования' })
  expect(rejected.status).toBe(200)
  expect((rejected.body as LabRequest).stageId).toBe('rejected')
  expect((rejected.body as LabRequest).assignments).toBe(row.assignments)
  const foreignAuthor = { ...sent.state, labRequests: [{ ...row, authorId: 2 }] }
  expect(saveLabRequest(foreignAuthor, token, 102, { ...command, id: row.id, revision: row.revision, decision: 'withdraw', reason: 'Суперадмин может отозвать' }).status).toBe(200)
  const member = loginWithPassword({
    ...foreignAuthor,
    roles: [...foreignAuthor.roles, { id: 'role-lab-cancel', displayName: 'Отзыв заявок', grantIds: ['g-requests-read', 'g-requests-cancel', 'g-samples-read'], delegationGrantIds: [], ownerScope: { type: 'organization', organizationId: 102, corporationId: 1 } }],
    assignments: [...foreignAuthor.assignments, { id: 'asg-lab-cancel', userId: 4, roleId: 'role-lab-cancel', scope: { type: 'organization', organizationId: 102, corporationId: 1 } }],
  }, 'employee.b@example.test', PUBLIC_FIXTURE_PASSWORD)
  const memberToken = (member.body as { access_token: string }).access_token
  expect(saveLabRequest(member.state, memberToken, 102, { ...command, id: row.id, revision: row.revision, decision: 'withdraw', reason: 'Не инициатор' }).status).toBe(403)
})

it('respects the per-stage decision settings and never adds these actions to a finished request', () => {
  const { state, token, data, command } = fixture()
  const configured = saveLabSettings(state, token, 102, { settings: { ...data.settings, samplePicker: { fieldIds: ['code', 'location'] }, stages: data.settings.stages.map((step, index) => index === 1 ? { ...step, decisions: [] } : step) } })
  expect(configured.status).toBe(200)
  const saved = saveLabRequest(configured.state, token, 102, { ...command, settingsRevision: 1, advance: true })
  const row = saved.body as LabRequest
  const workspace = readLabWorkspace(saved.state, token, 102).body as LabWorkspace
  expect(workspace.actions?.[row.id]).toEqual([])
  expect(workspace.settings.samplePicker?.fieldIds).toEqual(['code', 'location'])
  expect(saveLabRequest(saved.state, token, 102, { ...command, settingsRevision: 1, id: row.id, revision: row.revision, decision: 'reject', reason: 'Запрещено настройками' }).status).toBe(403)
  const completed = { ...saved.state, labRequests: [{ ...row, stageId: row.settings.stages.at(-1)!.id }] }
  expect((readLabWorkspace(completed, token, 102).body as LabWorkspace).actions?.[row.id]).toEqual([])
})
