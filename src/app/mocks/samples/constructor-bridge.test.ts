import { expect, it } from 'vitest'
import { STEEL_PIPE_TEMPLATE_ID } from '../../../entities/admin/model/constructor-steel-template'
import { directoryRef } from '../../../entities/admin/model/constructor-refs'
import type { RegisterSampleInput, Sample } from '../../../entities/sample'
import { loginWithPassword } from '../auth/flow'
import { PUBLIC_FIXTURE_PASSWORD } from '../db/constants'
import { createSeed } from '../db/seed'
import { createRecord } from '../constructor/service'
import { applyConstructorTemplate } from '../constructor/templates'
import { registerSample } from './service'

it('registers a primary steel sample from a newly created product with one shared numeric ID', () => {
  const login = loginWithPassword(createSeed(), 'owner@example.test', PUBLIC_FIXTURE_PASSWORD)
  const token = (login.body as { access_token: string }).access_token
  const schema = applyConstructorTemplate(login.state, token, 102, STEEL_PIPE_TEMPLATE_ID)
  const product = schema.state.constructorNodes.find(node => node.organizationId === 102 && node.nameRu === 'Изделие / заготовка')!
  const source = createRecord(schema.state, token, 102, { group: product.id, data: { Description: { type: 'string', value: 'New product' } } })
  expect(source.status).toBe(201)
  const sampleNode = source.state.constructorNodes.find(node => node.organizationId === 102 && node.nameRu === 'Проба')!
  const fields = source.state.constructorFields.filter(field => field.nodeId === sampleNode.id && field.tabId == null)
  const values = Object.fromEntries([['Тип пробы', 'Патрубок'], ['Вид пробы', 'Первичная']].map(([name, label]) => {
    const field = fields.find(field => field.nameRu === name)!
    const entry = source.state.directoryEntries.find(entry => entry.directoryId === field.directoryId && Object.values(entry.values).includes(label))!
    return [field.id, directoryRef(entry.id)]
  }))
  const input: RegisterSampleInput = { organizationId: 102, sampleType: 'Другое', field: 'Завод', well: 'Изделие', receivedAt: '2026-12-18', location: 'Склад', constructorOrigin: { nodeId: product.id, recordId: (source.body as { id: number }).id, values } }
  const failed = registerSample(source.state, token, { ...input, constructorOrigin: { ...input.constructorOrigin!, values: {} } })
  expect(failed.status).toBe(400)
  expect(failed.state).toBe(source.state)
  const result = registerSample(source.state, token, input)
  expect(result.status).toBe(201)
  const sample = (result.body as { sample: Sample }).sample
  const record = result.state.constructorRecords.find(row => row.id === sample.constructorBinding?.recordId)!
  const identifier = fields.find(field => field.nameEn === 'Identifier')!
  expect(record.values.find(value => value.fieldId === identifier.id)?.value).toBe(String(Number(sample.code.match(/(\d+)$/)![1])))
  expect(record.values.some(value => value.value === `@record:${input.constructorOrigin!.recordId}`)).toBe(true)
  expect(result.state.samples?.some(item => item.id === sample.id)).toBe(true)
})
