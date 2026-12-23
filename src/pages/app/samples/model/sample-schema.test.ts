import { describe, expect, it } from 'vitest'
import { makeSample } from '../../../../entities/sample/model/fixture'
import { defaultSampleRegistryConfig, type SampleRegistryField } from './registry-config'
import { initialSchemaValues, sampleSchemaGroups, schemaCustomValues, schemaFieldReadonly, schemaFieldRequired, schemaRequiredSystemFields, schemaSystemValues, validateSampleSchema } from './sample-schema'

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
