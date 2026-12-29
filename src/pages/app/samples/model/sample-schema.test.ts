import { describe, expect, it } from 'vitest'
import { makeSample } from '../../../../entities/sample/model/fixture'
import type { Sample } from '../../../../entities/sample'
import { defaultSampleRegistryConfig, type SampleRegistryField } from './registry-config'
import { initialSchemaValues, sampleSchemaCardTabs, sampleSchemaGroups, sampleSchemaTabForField, schemaCustomValues, schemaFieldReadonly, schemaFieldRequired, schemaRequiredSystemFields, schemaSystemValues, validateSampleSchema } from './sample-schema'

describe('shared sample card and registration schema', () => {
  it('uses field names, groups and order independently of registry columns', () => {
    const config = defaultSampleRegistryConfig()
    config.registrationSteps = [{ id: 'sample-receipt', label: 'Приёмка' }, { id: 'sample-extra', label: 'Испытания' }]
    const supplier = config.fields.find(field => field.id === 'supplier')!
    supplier.label = 'Кто передал'
    supplier.section = 'extra'
    config.columnOrder = ['supplier', 'code']
    const groups = sampleSchemaGroups(config)
    expect(groups[0].label).toBe('Приёмка')
    expect(groups[1].fields.map(field => field.label)).toEqual(['Кто передал'])
    expect(groups.flatMap(group => group.fields).filter(field => field.id === 'supplier')).toHaveLength(1)
    expect(config.fields[0].id).toBe('photo')
  })

  it('uses the same required overrides on existing samples and new registration', () => {
    const config = defaultSampleRegistryConfig()
    const supplier = config.fields.find(field => field.id === 'supplier')!
    supplier.requiredOverride = true
    supplier.label = 'Отправитель'
    const values = initialSchemaValues(makeSample({ supplier: '' }))
    expect(initialSchemaValues(makeSample({ stage: 'Карантин' as Sample['stage'], stageId: '@directory:stage-b', inspection: 'Карантин' as Sample['inspection'], inspectionId: '@directory:insp-b' }))).toMatchObject({
      stage: '@directory:stage-b',
      inspection: '@directory:insp-b',
    })
    expect(validateSampleSchema(config, values).supplier).toBe('Заполните поле «Отправитель»')
    expect(validateSampleSchema(config, { ...values, supplier: 'Цех' }).supplier).toBeUndefined()
    supplier.requiredOverride = false
    supplier.required = true // A later source update cannot override the local choice.
    expect(validateSampleSchema(config, values).supplier).toBeUndefined()
    expect(schemaRequiredSystemFields(config, values)).not.toContain('supplier')
  })

  it('keeps automatic ID and optional photo and applies receipt rules only after arrival', () => {
    const config = defaultSampleRegistryConfig()
    const values = { ...initialSchemaValues(), stage: 'Запланирован отбор' }
    for (const id of ['code', 'photo', 'receivedAt', 'location']) expect(schemaFieldRequired(config.fields.find(field => field.id === id)!, values)).toBe(false)
    values.stage = 'Поступила'
    expect(schemaFieldRequired(config.fields.find(field => field.id === 'receivedAt')!, values)).toBe(true)
    expect(schemaFieldRequired(config.fields.find(field => field.id === 'inspectionNote')!, { ...values, inspection: 'Не соответствует' })).toBe(true)
  })

  it('accepts ISO collection and receipt dates and rejects an empty required receipt date', () => {
    const config = defaultSampleRegistryConfig()
    const filled = { ...initialSchemaValues(), sampleType: 'Керн', field: 'Цех', well: 'Труба', location: 'Склад', collectedAt: '2026-12-16', receivedAt: '2026-12-17' }
    expect(validateSampleSchema(config, filled)).toEqual({})
    expect(validateSampleSchema(config, { ...filled, receivedAt: '' }).receivedAt).toBe('Заполните поле «Дата поступления»')
    expect(validateSampleSchema(config, { ...filled, collectedAt: '16.12.2026' }).collectedAt).toBe('Укажите корректную дату')
    expect(validateSampleSchema(config, { ...filled, receivedAt: '17.12.2026' }).receivedAt).toBe('Укажите корректную дату')
  })

  it('locks inherited origin fields and leaves the subsample material editable', () => {
    const config = defaultSampleRegistryConfig()
    const material = config.fields.find(field => field.id === 'material')!
    const formation = config.fields.find(field => field.id === 'formation')!
    const values = initialSchemaValues()
    expect(schemaFieldReadonly(formation, values, true)).toBe(true)
    expect(schemaFieldReadonly(material, values, true)).toBe(false)
    expect(schemaFieldReadonly(material, { ...values, 'constructor-root-node': '7' })).toBe(true)
  })

  it('does not detach source values or leak internal fields into API edits', () => {
    const config = defaultSampleRegistryConfig()
    const linked: SampleRegistryField = { ...config.fields[1], id: 'custom-constructor-10', system: false, constructorFieldId: 10 }
    config.fields.push(linked)
    const values = { ...initialSchemaValues(makeSample()), photo: 'data:image/png;base64,x', 'constructor-root-node': '2', 'constructor-value-10': '@directory:steel', 'custom-constructor-10': 'Сталь' }
    expect(schemaFieldReadonly(linked, values)).toBe(true)
    const patch = schemaSystemValues(config, values)
    expect(patch).not.toHaveProperty('field')
    expect(patch).not.toHaveProperty('code')
    expect(patch).not.toHaveProperty('photo')
    expect(patch.supplier).toBe('Подрядчик')
    expect(schemaCustomValues(config, values)).toEqual({ 'constructor-root-node': '2', 'constructor-value-10': '@directory:steel', 'custom-constructor-10': 'Сталь' })
  })

  it('lists card tabs in the same order as groups and custom sections', () => {
    const config = defaultSampleRegistryConfig()
    config.customSections = [{ id: 'csec-lab', label: 'Лаборатория', subsections: [{ id: 'csub-notes', label: 'Заметки' }] }]
    config.fields.push({ id: 'custom-note', label: 'Заметка', type: 'text', section: 'csub-notes', source: 'card', visible: true, filterable: true, sortable: true })
    expect(sampleSchemaCardTabs(config).map(tab => tab.id)).toEqual([...sampleSchemaGroups(config).map(group => group.stepId), 'csec-lab'])
    expect(sampleSchemaTabForField(config, 'supplier')).toBe(sampleSchemaGroups(config).find(group => group.fields.some(field => field.id === 'supplier'))?.stepId)
    expect(sampleSchemaTabForField(config, 'custom-note')).toBe('csec-lab')
  })

  it('keeps constructor fields in the same card and registration groups', () => {
    const config = defaultSampleRegistryConfig()
    config.fields.push({
      id: 'custom-melt-date', label: 'Дата плавки', type: 'date', section: 'receipt', source: 'constructor',
      constructorRead: { rootNodeId: 7, steps: [{ fieldId: 91, targetNodeId: 3, targetTabId: null }], fieldId: 37 },
      visible: true, filterable: true, sortable: true,
    })
    config.fields.push({
      id: 'custom-melt-plant', label: 'Предприятие плавки', type: 'select', section: 'receipt', source: 'constructor',
      constructorRead: { rootNodeId: 7, steps: [{ fieldId: 91, targetNodeId: 3, targetTabId: null }], fieldId: 94 },
      constructorFill: true, visible: true, filterable: true, sortable: true,
    })
    const receipt = sampleSchemaGroups(config).find(group => group.id === 'receipt')
    expect(receipt?.fields.map(field => field.label)).toEqual(expect.arrayContaining(['Дата плавки', 'Предприятие плавки']))
  })

  it('hides archived user fields from the active card and registration groups', () => {
    const config = defaultSampleRegistryConfig()
    config.fields.push({ id: 'custom-batch', label: 'Номер партии', type: 'text', section: 'origin', source: 'card', visible: true, filterable: true, sortable: true, archived: true })
    expect(sampleSchemaGroups(config).flatMap(group => group.fields).some(field => field.id === 'custom-batch')).toBe(false)
    expect(sampleSchemaGroups(config, true).flatMap(group => group.fields).some(field => field.id === 'custom-batch')).toBe(true)
    expect(validateSampleSchema(config, { 'custom-batch': '' })).not.toHaveProperty('custom-batch')
  })

  it('checks required answers and numeric constraints without rejecting false or zero', () => {
    const config = defaultSampleRegistryConfig()
    config.fields = [{ ...config.fields[0], id: 'custom-check', system: false, type: 'checkbox', required: true }, { ...config.fields[1], id: 'custom-count', system: false, required: true, constraints: { min: 0, max: 2, integer: true } }]
    expect(validateSampleSchema(config, { 'custom-check': 'false', 'custom-count': '0' })).toEqual({})
    expect(validateSampleSchema(config, { 'custom-check': '', 'custom-count': '3' })).toHaveProperty('custom-check')
    expect(validateSampleSchema(config, { 'custom-check': 'true', 'custom-count': '0.5' })['custom-count']).toBe('Введите целое число')
  })
})
