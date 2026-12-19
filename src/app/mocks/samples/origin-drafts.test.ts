import { expect, it } from 'vitest'
import { STEEL_PIPE_TEMPLATE_ID } from '../../../entities/admin/model/constructor-steel-template'
import { directoryRef } from '../../../entities/admin/model/constructor-refs'
import type { RegisterSampleInput, Sample } from '../../../entities/sample'
import { loginWithPassword } from '../auth/flow'
import { PUBLIC_FIXTURE_PASSWORD } from '../db/constants'
import { createSeed } from '../db/seed'
import { applyConstructorTemplate } from '../constructor/templates'
import { registerSample } from './service'

function fixture() {
  const login = loginWithPassword(createSeed(), 'owner@example.test', PUBLIC_FIXTURE_PASSWORD)
  const token = (login.body as { access_token: string }).access_token
  const state = applyConstructorTemplate(login.state, token, 102, STEEL_PIPE_TEMPLATE_ID).state
  const node = (name: string) => state.constructorNodes.find(node => node.organizationId === 102 && node.nameRu === name)!
  const field = (name: string, label: string) => state.constructorFields.find(field => field.nodeId === node(name).id && field.tabId == null && field.nameRu === label)!
  const draft = (id: number, name: string, values: Record<string, string>) => ({ id, nodeId: node(name).id, values: Object.fromEntries(Object.entries(values).map(([key, value]) => [field(name, key).id, value])) })
  const values = Object.fromEntries([['Тип пробы', 'Патрубок'], ['Вид пробы', 'Первичная']].map(([key, label]) => {
    const source = field('Проба', key)
    return [source.id, directoryRef(state.directoryEntries.find(entry => entry.directoryId === source.directoryId && Object.values(entry.values).includes(label))!.id)]
  }))
  const input: RegisterSampleInput = { organizationId: 102, sampleType: 'Другое', field: 'Завод', well: 'Изделие', receivedAt: '2026-12-18', location: 'Склад', constructorOrigin: { nodeId: node('Изделие / заготовка').id, recordId: -5, values, draftRecords: [
    draft(-5, 'Изделие / заготовка', { 'ID завод-заказчик': '@record:-1', 'ID Партия труб': '@record:-4', 'ID плавка': '@record:-2' }),
    draft(-6, 'Заготовки партии', { 'ID партия труб': '@record:-4', 'ID заготовка или слиток': '@record:-3' }),
    draft(-4, 'Партия труб', { Номер: 'Batch' }), draft(-3, 'Заготовка или слиток', { Номер: 'Billet', 'ID Плавка': '@record:-2' }),
    draft(-2, 'Плавка', { Номер: 'Heat' }), draft(-1, 'Завод-заказчик', { Название: 'Plant' }),
    draft(-7, 'Завод-заказчик', { Название: 'Unused draft' }),
  ] } }
  return { state, token, input }
}
it('commits the connected drafts and sample together, remaps references and drops unused drafts', () => {
  const { state, token, input } = fixture()
  const before = state.constructorRecords.length
  const result = registerSample(state, token, input)
  expect(result.status, JSON.stringify(result.body)).toBe(201)
  expect(state.constructorRecords).toHaveLength(before)
  expect(result.state.constructorRecords).toHaveLength(before + 7)
  const body = result.body as { sample: Sample; constructorRecordIds: Record<string, number> }
  expect(Object.keys(body.constructorRecordIds)).toHaveLength(6)
  expect(body.constructorRecordIds['-7']).toBeUndefined()
  const created = result.state.constructorRecords.slice(before)
  expect(created.flatMap(row => row.values).some(value => /@record:-/.test(value.value))).toBe(false)
  expect(created.some(row => row.values.some(value => value.value === '@record:' + body.constructorRecordIds['-3']))).toBe(true)
  expect(body.sample.constructorBinding).toBeDefined()
})
it('rolls back all records, sample and counters on sample validation or document failure; retry is safe', () => {
  const { state, token, input } = fixture()
  const invalid = registerSample(state, token, { ...input, constructorOrigin: { ...input.constructorOrigin!, values: {} } })
  expect(invalid.status).toBe(400)
  expect(invalid.state).toBe(state)
  const invalidFile = registerSample(state, token, { ...input, documentFields: [{ fieldId: 'doc', files: [{ filename: 'bad.exe', mimeType: 'application/x-msdownload', bytes: new Uint8Array([1]) }] }] })
  expect(invalidFile.status).not.toBe(201)
  expect(invalidFile.state).toBe(state)
  expect(registerSample(state, token, input).status).toBe(201)
})
it('rejects missing, cyclic and foreign draft references without writing anything', () => {
  const { state, token, input } = fixture()
  const broken = { ...input, constructorOrigin: { ...input.constructorOrigin!, recordId: -99 } }
  const result = registerSample(state, token, broken)
  expect(result.status).toBe(400)
  expect(result.state).toBe(state)
  const cycle = input.constructorOrigin!.draftRecords!.map(draft => draft.id === -1 ? { ...draft, values: { ...draft.values, bogus: '@record:-5' } } : draft)
  const cyclic = registerSample(state, token, { ...input, constructorOrigin: { ...input.constructorOrigin!, draftRecords: cycle } })
  expect(cyclic.status).toBe(400)
  expect(cyclic.state).toBe(state)
  const drafts = input.constructorOrigin!.draftRecords!.map(draft => ({ ...draft, nodeId: 99999 }))
  expect(registerSample(state, token, { ...input, constructorOrigin: { ...input.constructorOrigin!, draftRecords: drafts } }).state).toBe(state)
})


it('registers the tree-selected sample and a linked tab in the same transaction', async () => {
  const { state, token } = fixture()
  const { constructorEntryConfig, buildConstructorEntry } = await import('../../../pages/app/samples/model/constructor-entry')
  const { defaultSampleRegistryConfig } = await import('../../../pages/app/samples/model/registry-config')
  const nodes = state.constructorNodes.filter(node => node.organizationId === 102).map(node => ({ id: node.id, name_en: node.nameEn, name_ru: node.nameRu, parent: node.parentId ?? 0, related_groups: node.relatedNodeIds, organization: 102 }))
  const fields = state.constructorFields.filter(field => field.organizationId === 102).map(field => ({ id: field.id, group: field.nodeId, structure_element: field.tabId ?? 0, type: field.type, name_en: field.nameEn, name_ru: field.nameRu, directory_id: field.directoryId, relation_target_id: field.relationTargetNodeId, relation_target_tab_id: field.relationTargetTabId }))
  const field = (node: string, label: string, tab = false) => fields.find(field => nodes.find(node => node.id === field.group)?.name_ru === node && field.name_ru === label && Boolean(field.structure_element) === tab)!
  const chosen = [field('Завод-заказчик', 'Название'), field('Изделие / заготовка', 'Наименование / обозначение'), field('Плавка', 'Номер'), field('Плавка', 'Температура расплава, °C', true)]
  const config = constructorEntryConfig(defaultSampleRegistryConfig(), nodes, fields, chosen.map(field => field.id))
  const values = Object.fromEntries(config.fields.filter(field => field.constructorFieldId).map(field => [field.id, field.constructorTabId ? '1550' : 'New ' + field.id]))
  const origin = buildConstructorEntry(config, nodes, fields, values)
  const result = registerSample(state, token, { organizationId: 102, sampleType: 'Другое', field: 'Plant', well: 'Product', receivedAt: '2026-12-18', location: 'Склад', constructorOrigin: origin })
  expect(result.status, JSON.stringify(result.body)).toBe(201)
  const sample = (result.body as { sample: Sample }).sample
  expect(result.state.constructorRecords.filter(row => row.id === sample.constructorBinding?.recordId)).toHaveLength(1)
  const tab = result.state.constructorRecords.find(row => row.tabId === chosen[3].structure_element)!
  expect(tab.values.find(value => value.fieldId === chosen[3].id)?.value).toBe('1550')
  expect(result.state.constructorRecords.flatMap(row => row.values).some(value => /@record:-/.test(value.value))).toBe(false)
})
