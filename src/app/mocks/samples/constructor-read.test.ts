import { describe, expect, it } from 'vitest'
import { STEEL_PIPE_TEMPLATE_ID } from '../../../entities/admin/model/constructor-steel-template'
import { directoryRef } from '../../../entities/admin/model/constructor-refs'
import type { Sample } from '../../../entities/sample'
import type { SampleRegistryConfig, SampleRegistryField } from '../../../entities/sample/model/registry-config'
import { loginWithPassword } from '../auth/flow'
import { PUBLIC_FIXTURE_PASSWORD } from '../db/constants'
import { createSeed } from '../db/seed'
import { createRecord, updateRecord } from '../constructor/service'
import { applyConstructorTemplate } from '../constructor/templates'
import { readRegistryConfig, registryConfig, saveRegistryConfig } from './registry-settings'
import { readSample, registerSample, updateSampleSchema } from './service'
import { createDirectoryDefinition, listDirectories } from '../personnel/directories'
import { sampleFieldType } from '../../../entities/sample/model/catalog-fields'

function setup() {
  const login = loginWithPassword(createSeed(), 'owner@example.test', PUBLIC_FIXTURE_PASSWORD)
  const token = (login.body as {access_token: string}).access_token
  const applied = applyConstructorTemplate(login.state, token, 102, STEEL_PIPE_TEMPLATE_ID)
  expect(applied.status).toBe(201)
  const state = applied.state
  const root = state.constructorNodes.find(node => node.organizationId === 102 && node.templateKey === 'steel-node-7')!
  const product = state.constructorNodes.find(node => node.organizationId === 102 && node.templateKey === 'steel-node-6')!
  const reference = state.constructorFields.find(field => field.nodeId === root.id && field.relationTargetNodeId === product.id)!
  const name = state.constructorFields.find(field => field.nodeId === product.id && field.nameEn === 'Description')!
  const number = state.constructorFields.find(field => field.nodeId === product.id && field.nameEn === 'Identifier')!
  const field = (id: string, fieldId: number, type: SampleRegistryField['type']): SampleRegistryField => ({
    id, label: 'Source label', section: 'origin', type, source: 'constructor', visible: true, sortable: true, filterable: true,
    constructorRead: { rootNodeId: root.id, steps: [{ fieldId: reference.id, targetNodeId: product.id, targetTabId: null }], fieldId },
    constructorFill: false,
  })
  const bindings = [field('custom-name', name.id, 'text'), field('custom-number', number.id, 'number')]
  return { token, state, root, product, name, bindings }
}

describe('sample registry constructor path service', () => {
  it('saves only registry references, reads both fields from the same linked record, and reflects source edits without materializing values', () => {
    const { state, token, root, product, name, bindings } = setup()
    const created = createRecord(state, token, 102, { group: product.id, data: { Description: { type: 'string', value: 'Product A' } } })
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    const productId = (created.body as {id:number}).id
    const config = registryConfig(created.state, 102)
    const saved = saveRegistryConfig(created.state, token, 102, { ...config, constructorRootNodeId: root.id, fields: [...config.fields, ...bindings] })
    expect(saved.status).toBe(200)
    expect(saved.state.constructorRecords).toBe(created.state.constructorRecords)
    expect(saved.state.constructorFields).toBe(created.state.constructorFields)
    expect(saved.state.constructorNodes).toBe(created.state.constructorNodes)
    expect(saved.state.directoryEntries).toBe(created.state.directoryEntries)
    const sampleValues = Object.fromEntries([['Тип пробы', 'Патрубок'], ['Вид пробы', 'Первичная']].map(([label, value]) => {
      const attr = saved.state.constructorFields.find(field => field.nodeId === root.id && field.nameRu === label)!
      const entry = saved.state.directoryEntries.find(item => item.directoryId === attr.directoryId && Object.values(item.values).includes(value))!
      return [attr.id, directoryRef(entry.id)]
    }))
    const createdSample = registerSample(saved.state, token, {
      organizationId: 102, sampleType: 'Другое', field: 'Завод', well: 'Изделие', receivedAt: '2026-12-18', location: 'Склад',
      constructorOrigin: { nodeId: product.id, recordId: productId, values: sampleValues },
      customValues: { 'custom-name': 'forged' },
    })
    expect(createdSample.status).toBe(201)
    const sample = (createdSample.body as {sample:Sample}).sample
    expect(sample.customValues).toMatchObject({ 'custom-name': 'Product A', 'custom-number': '1' })
    expect(createdSample.state.samples?.find(item => item.id === sample.id)?.customValues?.['custom-name']).toBeUndefined()
    const after = updateRecord(createdSample.state, token, 102, productId, { group: product.id, data: { Description: { type: 'string', value: 'Renamed product' } } })
    expect(after.status).toBe(200)
    expect((readSample(after.state, token, 102, sample.id).body as {sample:Sample}).sample.customValues?.['custom-name']).toBe('Renamed product')
    const renamed = { ...after.state, constructorFields: after.state.constructorFields.map(field => field.id === name.id ? { ...field, nameRu: 'Новое название' } : field) }
    const read = readRegistryConfig(renamed, token, 102).body as SampleRegistryConfig
    expect(read.fields.find(field => field.id === 'custom-name')?.label).toBe('Новое название')
    const updated = updateSampleSchema(renamed, token, { organizationId: 102, sampleId: sample.id, values: {}, requiredFields: [], customValues: { 'custom-name': 'injected' } })
    expect(updated.status).toBe(200)
    expect(updated.state.samples?.find(item => item.id === sample.id)?.customValues?.['custom-name']).toBeUndefined()
    const unlinked = { ...updated.state, constructorRecords: updated.state.constructorRecords.filter(row => row.id !== productId) }
    expect((readSample(unlinked, token, 102, sample.id).body as {sample:Sample}).sample.customValues).toMatchObject({ 'custom-name': '', 'custom-number': '' })
    const current = readRegistryConfig(unlinked, token, 102).body as SampleRegistryConfig
    const removed = saveRegistryConfig(unlinked, token, 102, { ...current, fields: current.fields.filter(field => field.id !== 'custom-name') })
    expect(removed.status).toBe(200)
    expect(removed.state.constructorRecords).toBe(unlinked.constructorRecords)
    expect(removed.state.constructorFields).toBe(unlinked.constructorFields)
  })

  it('supports an explicitly chosen root without a steel setup or template key, and rejects a second root', () => {
    const { state, token, root, product, name, bindings } = setup()
    const legacy = { ...state,
      constructorSetups: (state.constructorSetups ?? []).filter(setup => setup.organizationId !== 102),
      constructorNodes: state.constructorNodes.map(node => node.id === root.id ? { ...node, templateKey: undefined, nameRu: 'Образец', nameEn: 'Specimen' } : node),
    }
    const config = registryConfig(legacy, 102)
    expect(config.constructorEnabled).toBe(false)
    const saved = saveRegistryConfig(legacy, token, 102, { ...config, constructorRootNodeId: root.id, fields: [...config.fields, ...bindings] })
    expect(saved.status).toBe(200)
    expect(saved.state.constructorNodes).toBe(legacy.constructorNodes)
    expect(saved.state.constructorFields).toBe(legacy.constructorFields)
    expect(saved.state.constructorRecords).toBe(legacy.constructorRecords)
    const read = readRegistryConfig(saved.state, token, 102).body as SampleRegistryConfig
    expect(read.fields.find(field => field.id === bindings[0].id)?.sourceState).toBe('active')
    const otherRoot: SampleRegistryField = { ...bindings[0], id: 'custom-other-root', constructorRead: { rootNodeId: product.id, steps: [], fieldId: name.id } }
    expect(saveRegistryConfig(saved.state, token, 102, { ...read, fields: [...read.fields, otherRoot] }).status).toBe(400)
  })

  it('binds both the values list and an existing attribute to one directory without cloning it', () => {
    const { state, token } = setup()
    const created = createDirectoryDefinition(state, token, { organizationId: 102, title: 'Test directory', description: '', sections: ['samples'] })
    expect(created.status).toBe(201)
    const id = (created.body as { id: string }).id
    const definition = created.state.directoryDefinitions.find(item => item.id === id)!
    expect(definition.sections).toEqual(['samples'])
    const listed = listDirectories(created.state, token, 102)
    expect(listed.status).toBe(200)
    expect((listed.body as { directories: Array<{ id: string }> }).directories.some(item => item.id === id)).toBe(true)
    expect(registryConfig(created.state, 102).revision).toBe(registryConfig(state, 102).revision)
    const attribute = definition.fields[0]
    const base = { section: 'receipt', visible: true, filterable: true, sortable: true }
    const list: SampleRegistryField = { ...base, id: 'custom-list', source: 'directory', type: 'select', label: definition.title, directoryId: id }
    const attr: SampleRegistryField = { ...base, id: 'custom-attr', source: 'attribute', type: sampleFieldType(attribute.type), label: attribute.label, attributeId: attribute.id, attributeDirectoryId: id }
    const config = registryConfig(created.state, 102)
    const saved = saveRegistryConfig(created.state, token, 102, { ...config, fields: [...config.fields, list, attr] })
    expect(saved.status).toBe(200)
    expect(saved.state.directoryDefinitions).toBe(created.state.directoryDefinitions)
    expect(saved.state.directoryEntries).toBe(created.state.directoryEntries)
    const reopened = readRegistryConfig(saved.state, token, 102).body as SampleRegistryConfig
    expect(reopened.fields.find(field => field.id === list.id)).toMatchObject({ label: definition.title, directoryId: id, type: 'select' })
    expect(reopened.fields.find(field => field.id === attr.id)).toMatchObject({ label: attribute.label, attributeDirectoryId: id, attributeId: attribute.id })
    expect(saveRegistryConfig(created.state, token, 102, { ...config, fields: [...config.fields, { ...list, type: 'number' }] }).status).toBe(400)
  })

  it('rejects duplicate, wrong-scope, false type, cross-organization and mandatory projections without altering state', () => {
    const { state, token, bindings } = setup()
    const config = registryConfig(state, 102)
    const good = bindings[0]
    const invalid: SampleRegistryField[][] = [
      [good, { ...good, id: 'custom-duplicate' }],
      [{ ...good, type: 'date' }],
      [{ ...good, required: true }],
      [{ ...good, constructorRead: { ...good.constructorRead!, rootNodeId: 999 } }],
      [{ ...good, constructorRead: { ...good.constructorRead!, steps: [{ ...good.constructorRead!.steps[0], targetNodeId: 999 }] } }],
      [{ ...good, constructorRead: { ...good.constructorRead!, fieldId: 999999 } }],
      [{ ...good, source: 'card' }],
    ]
    for (const extra of invalid) {
      const saved = saveRegistryConfig(state, token, 102, { ...config, fields: [...config.fields, ...extra] })
      expect(saved.status).toBe(400)
      expect(saved.state).toBe(state)
    }
    const unauthorized = loginWithPassword(state, 'admin.a@example.test', PUBLIC_FIXTURE_PASSWORD)
    expect(saveRegistryConfig(unauthorized.state, (unauthorized.body as {access_token:string}).access_token, 102, { ...config, fields: [...config.fields, good] }).status).not.toBe(200)
    expect(saveRegistryConfig(state, token, 101, { ...registryConfig(state, 101), fields: [...registryConfig(state, 101).fields, good] }).status).toBe(400)
  })
})
