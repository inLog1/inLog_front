import { describe, expect, it } from 'vitest'
import { STEEL_PIPE_TEMPLATE_ID } from '../../../entities/admin/model/constructor-steel-template'
import { OIL_GAS_CORE_LAB_ID } from '../../../entities/admin/model/constructor-lab-template'
import { directoryRef } from '../../../entities/admin/model/constructor-refs'
import { loginWithPassword } from '../auth/flow'
import { PUBLIC_FIXTURE_PASSWORD } from '../db/constants'
import { createSeed } from '../db/seed'
import { createNode, createRecord, updateNode } from './service'
import { applyConstructorTemplate, listConstructorTemplates, previewConstructorTemplate, saveConstructorTemplate } from './templates'

describe('steel pipe constructor template', () => {
  it('installs an isolated, connected schema without copying working records', () => {
    const session = loginWithPassword(createSeed(), 'owner@example.test', PUBLIC_FIXTURE_PASSWORD)
    const token = (session.body as { access_token: string }).access_token
    const available = listConstructorTemplates(session.state, token, 102)
    expect((available.body as { templates: { id: string }[] }).templates.some(item => item.id === STEEL_PIPE_TEMPLATE_ID)).toBe(true)
    const preview = previewConstructorTemplate(session.state, token, 102, STEEL_PIPE_TEMPLATE_ID)
    expect(preview.status).toBe(200)
    const details = preview.body as { nodes: { name: string; tabs: { name: string; links: string[] }[] }[]; directories: { title: string; values: string[] }[] }
    expect(details.nodes.find(node => node.name === 'Результаты испытаний')?.tabs.find(tab => tab.name === 'Растяжение')?.links).toContain('Испытания → МиП')
    expect(details.directories.find(directory => directory.title === 'Вид пробы')?.values).toContain('Первичная')
    const applied = applyConstructorTemplate(session.state, token, 102, STEEL_PIPE_TEMPLATE_ID)
    expect(applied.status).toBe(201)
    const nodes = applied.state.constructorNodes.filter(node => node.organizationId === 102)
    expect(nodes).toHaveLength(9)
    expect(applied.state.constructorTabs.filter(tab => tab.organizationId === 102)).toHaveLength(15)
    expect(applied.state.constructorRecords.filter(row => row.organizationId === 102)).toHaveLength(0)
    expect(applied.state.constructorNodes.filter(node => node.organizationId === 101)).toEqual(session.state.constructorNodes.filter(node => node.organizationId === 101))
    const plant = nodes.find(node => node.nameRu === 'Завод-заказчик')!
    const product = nodes.find(node => node.nameRu === 'Изделие / заготовка')!
    const field = applied.state.constructorFields.find(item => item.nodeId === product.id && item.nameRu === 'ID завод-заказчик')!
    expect(field.relationTargetNodeId).toBe(plant.id)
    const createdPlant = createRecord(applied.state, token, 102, { group: plant.id, data: { Название: { type: 'string', value: 'Завод' } } })
    expect(createdPlant.status).toBe(201)
    const plantId = (createdPlant.body as { id: number }).id
    const createdProduct = createRecord(createdPlant.state, token, 102, { group: product.id, data: { [field.nameEn]: { type: field.type, value: `@record:${plantId}` } } })
    expect(createdProduct.status).toBe(201)
    const sample = nodes.find(node => node.nameRu === 'Проба')!
    const fields = createdProduct.state.constructorFields.filter(item => item.nodeId === sample.id)
    const sampleType = fields.find(item => item.nameEn === 'Тип пробы')!
    const sampleMode = fields.find(item => item.nameEn === 'Вид пробы')!
    const entry = (directoryId: string | null | undefined, label: string) => createdProduct.state.directoryEntries.find(item => item.directoryId === directoryId && Object.values(item.values).includes(label))!
    const values = {
      'Тип пробы': { type: 'dropdown', value: directoryRef(entry(sampleType.directoryId, 'Патрубок').id) },
      'Вид пробы': { type: 'dropdown', value: directoryRef(entry(sampleMode.directoryId, 'Первичная').id) },
      'ID Труба': { type: 'integer', value: `@record:${(createdProduct.body as { id: number }).id}` },
    }
    const sampleRow = createRecord(createdProduct.state, token, 102, { group: sample.id, data: values })
    expect(sampleRow.status).toBe(201)
    expect(createRecord(createdProduct.state, token, 102, { group: sample.id, data: { ...values, 'Вид пробы': { type: 'dropdown', value: directoryRef(entry(sampleMode.directoryId, 'Подготовленная').id) } } }).status).toBe(400)
    const saved = saveConstructorTemplate(sampleRow.state, token, 102, { title: 'Моя схема', industry: 'Металлургия', description: '' })
    expect(saved.status).toBe(201)
    const savedId = (saved.body as { id: string }).id
    expect(previewConstructorTemplate(saved.state, token, 102, savedId).status).toBe(200)
    expect(previewConstructorTemplate(saved.state, token, 101, savedId).status).toBe(404)
  })

  it('creates relation fields on demand and enforces required links without losing records', () => {
    const session = loginWithPassword(createSeed(), 'owner@example.test', PUBLIC_FIXTURE_PASSWORD)
    const token = (session.body as { access_token: string }).access_token
    const first = createNode(session.state, token, 102, { organization: 102, name_en: 'Plant', name_ru: 'Завод', parent: 0 })
    const parent = (first.body as { id: number }).id
    const second = createNode(first.state, token, 102, { organization: 102, name_en: 'Product', name_ru: 'Изделие', parent })
    const child = (second.body as { id: number }).id
    const synced = updateNode(second.state, token, 102, child, { name_en: 'Product', name_ru: 'Изделие', parent, related_groups: [parent], sync_relation_fields: true })
    const reference = synced.state.constructorFields.find(field => field.nodeId === child && field.relationTargetNodeId === parent)!
    expect(reference).toBeDefined()
    const required = updateNode(synced.state, token, 102, child, { name_en: 'Product', name_ru: 'Изделие', required_relation_field_ids: [reference.id] })
    expect(required.status).toBe(200)
    expect(createRecord(required.state, token, 102, { group: child, data: {} }).status).toBe(400)
    const parentRow = createRecord(required.state, token, 102, { group: parent, data: {} })
    const id = (parentRow.body as { id: number }).id
    const childRow = createRecord(parentRow.state, token, 102, { group: child, data: { [reference.nameEn]: { type: 'integer', value: `@record:${id}` } } })
    expect(childRow.status).toBe(201)
    const remove = updateNode(childRow.state, token, 102, child, { name_en: 'Product', name_ru: 'Изделие', parent: 0, related_groups: [], sync_relation_fields: true })
    expect(remove.status).toBe(409)
    expect(remove.state.constructorRecords).toEqual(childRow.state.constructorRecords)
  })

  it('preserves the oil reporting profile when an existing structure is saved as a template', () => {
    const session = loginWithPassword(createSeed(), 'owner@example.test', PUBLIC_FIXTURE_PASSWORD)
    const token = (session.body as { access_token: string }).access_token
    const applied = applyConstructorTemplate(session.state, token, 102, OIL_GAS_CORE_LAB_ID)
    const saved = saveConstructorTemplate(applied.state, token, 102, { title: 'Нефтегазовая схема', industry: 'Нефтегазовая', description: '' })
    expect(saved.status).toBe(201)
    expect(saved.state.constructorTemplates?.at(-1)?.payload.nodes.every(node => node.behaviorProfile === 'oil')).toBe(true)
  })
})
