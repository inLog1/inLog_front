import { describe, expect, it } from 'vitest'
import { loginWithPassword } from '../auth/flow'
import { createSeed } from '../db/seed'
import { PUBLIC_FIXTURE_PASSWORD } from '../db/constants'
import { applyConstructorTemplate } from '../constructor/templates'
import { STEEL_PIPE_TEMPLATE_ID } from '../../../entities/admin/model/constructor-steel-template'
import { applyRegistryStructure, ensureSampleRegistrySchema, readRegistryConfig, registryConfig, saveRegistryConfig, steelWorkspace } from './registry-settings'
import { migrateMockDocument } from '../db/migrate'
import { MOCK_SCHEMA_VERSION } from '../db/constants'
import { registerSample, readSample } from './service'
import type { Sample } from '../../../entities/sample/model/types'
function fixture() {
  const login = loginWithPassword(createSeed(),'admin.a@example.test',PUBLIC_FIXTURE_PASSWORD)
  return {state:login.state, token:(login.body as {access_token:string}).access_token}
}
describe('organization sample registry', () => {
  it('persists schema only for its organization, with revision checks and access rights', () => {
    const {state,token}=fixture()
    const config = registryConfig(state,101)
    const next={...config, columnOrder:['code','photo']}
    const saved=saveRegistryConfig(state,token,101,next)
    expect(saved.status).toBe(200)
    expect(registryConfig(structuredClone(saved.state),101)).toMatchObject({revision:1,columnOrder:['code','photo']})
    expect(registryConfig(saved.state,102).revision).toBe(0)
    expect(saveRegistryConfig(saved.state,token,101,next).status).toBe(409)
    expect(readRegistryConfig(saved.state,token,102).status).not.toBe(200)
    expect(saveRegistryConfig(saved.state,null,101,next).status).not.toBe(200)
  })
  it('saves custom sections with subsection fields', () => {
    const {state,token}=fixture()
    const config = registryConfig(state,101)
    const next = {
      ...config,
      customSections: [{ id: 'csec-lab', label: 'Испытания', subsections: [{ id: 'csub-strength', label: 'Прочность' }] }],
      fields: [...config.fields, { id: 'custom-strength', label: 'Предел', type: 'text' as const, section: 'csub-strength', source: 'card' as const, visible: true, filterable: true, sortable: true }],
    }
    const saved = saveRegistryConfig(state, token, 101, next)
    expect(saved.status).toBe(200)
    expect(registryConfig(saved.state, 101).customSections).toEqual(next.customSections)
    expect(registryConfig(saved.state, 101).fields.some(field => field.id === 'custom-strength' && field.section === 'csub-strength')).toBe(true)
  })
  it('saves custom values and enforces required fields independently of client requiredFields', () => {
    const {state,token}=fixture()
    const config=registryConfig(state,101)
    config.fields.push({id:'custom-number',label:'Количество',type:'number',section:'receipt',source:'card',required:true,visible:true,filterable:true,sortable:true})
    const saved=saveRegistryConfig(state,token,101,config)
    expect(saved.status).toBe(200)
    const input={organizationId:101,sampleType:'Керн',field:'Цех',well:'Труба',location:'Склад',receivedAt:'2026-12-18',requiredFields:[]}
    expect(registerSample(saved.state,token,input).status).toBe(400)
    const result=registerSample(saved.state,token,{...input,customValues:{'custom-number':'12'}})
    expect(result.status).toBe(201)
    const sample=(result.body as {sample:Sample}).sample
    expect((readSample(structuredClone(result.state),token,101,sample.id).body as {sample:Sample}).sample.customValues).toEqual({'custom-number':'12'})
  })
  it('enables metallurgy by applied template, not a seeded organization ID', () => {
    const {state}=fixture()
    expect(steelWorkspace(state,101)).toBe(false)
    expect(steelWorkspace(state,102)).toBe(false)
    const owner=loginWithPassword(state,'owner@example.test',PUBLIC_FIXTURE_PASSWORD)
    const applied=applyConstructorTemplate(owner.state,(owner.body as {access_token:string}).access_token,101,STEEL_PIPE_TEMPLATE_ID)
    expect(applied.status).toBe(201)
    expect(steelWorkspace(applied.state,101)).toBe(true)
    expect(steelWorkspace(applied.state,102)).toBe(false)
  })
  it('applies catalog operations to the same stored schema and keeps revision conflicts', () => {
    const {state,token}=fixture()
    const config = registryConfig(state,101)
    const added = applyRegistryStructure(state, token, 101, { expectedRevision: config.revision, operation: { type: 'add-field', field: { id: 'custom-batch', label: 'Номер партии', type: 'text', section: 'origin', source: 'card', visible: true, filterable: true, sortable: true } } })
    expect(added.status).toBe(200)
    expect(registryConfig(added.state, 101).fields.some(field => field.id === 'custom-batch' && field.section === 'origin')).toBe(true)
    const renamed = applyRegistryStructure(added.state, token, 101, { expectedRevision: registryConfig(added.state, 101).revision, operation: { type: 'update-field', fieldId: 'custom-batch', patch: { label: 'Партия' } } })
    expect(registryConfig(renamed.state, 101).fields.find(field => field.id === 'custom-batch')?.label).toBe('Партия')
    expect(applyRegistryStructure(renamed.state, token, 101, { expectedRevision: 0, operation: { type: 'archive-field', fieldId: 'custom-batch' } }).status).toBe(409)
    expect(registryConfig(renamed.state, 102).fields.some(field => field.id === 'custom-batch')).toBe(false)
  })
  it('rejects structure writes without schema permission and keeps used fields', () => {
    const {state,token}=fixture()
    const config = registryConfig(state,101)
    config.fields.push({id:'custom-batch',label:'Номер партии',type:'text',section:'origin',source:'card',visible:true,filterable:true,sortable:true})
    const saved = saveRegistryConfig(state, token, 101, config)
    const registered = registerSample(saved.state, token, { organizationId:101, sampleType:'Керн', field:'Цех', well:'Труба', location:'Склад', receivedAt:'2026-12-18', customValues:{'custom-batch':'A-1'} })
    expect(registered.status).toBe(201)
    const current = registryConfig(registered.state, 101)
    expect(saveRegistryConfig(registered.state, token, 101, { ...current, fields: current.fields.filter(field => field.id !== 'custom-batch') }).status).toBe(409)
    const stripped = { ...registered.state, roles: registered.state.roles.map(role => role.id === 'role-lab-admin' ? { ...role, grantIds: role.grantIds.filter(id => id !== 'g-constructor-schema-update') } : role) }
    expect(applyRegistryStructure(stripped, token, 101, { expectedRevision: current.revision, operation: { type: 'archive-field', fieldId: 'custom-batch' } }).status).toBe(403)
    const archived = applyRegistryStructure(registered.state, token, 101, { expectedRevision: current.revision, operation: { type: 'archive-field', fieldId: 'custom-batch' } })
    expect(archived.status).toBe(200)
    expect((readSample(archived.state, token, 101, (registered.body as { sample: { id: string } }).sample.id).body as { sample: { customValues?: Record<string, string> } }).sample.customValues?.['custom-batch']).toBe('A-1')
  })
  it('keeps a deleted unused system field removed after save and read', () => {
    const {state,token}=fixture()
    const config = registryConfig(state,101)
    const saved = saveRegistryConfig(state, token, 101, { ...config, fields: config.fields.filter(field => field.id !== 'material') })
    expect(saved.status).toBe(200)
    expect(registryConfig(saved.state, 101).fields.some(field => field.id === 'material')).toBe(false)
    expect((readRegistryConfig(saved.state, token, 101).body as { fields: { id: string }[] }).fields.some(field => field.id === 'material')).toBe(false)
  })
  it('keeps a deleted default registration group removed after save and read', () => {
    const {state,token}=fixture()
    const config = registryConfig(state,101)
    const saved = saveRegistryConfig(state, token, 101, {
      ...config,
      fields: config.fields.map(field => field.section === 'documents' ? { ...field, section: 'receipt' } : field),
      registrationSteps: config.registrationSteps?.filter(step => step.id !== 'sample-documents'),
    })
    expect(saved.status).toBe(200)
    expect(registryConfig(saved.state, 101).registrationSteps?.some(step => step.id === 'sample-documents')).toBe(false)
    expect((readRegistryConfig(saved.state, token, 101).body as { registrationSteps: { id: string }[] }).registrationSteps.some(step => step.id === 'sample-documents')).toBe(false)
  })
  it('migrates starter schema once and does not restore a deleted user field', () => {
    const {state}=fixture()
    const legacy = { ...state, schemaVersion: 26, sampleRegistrySettings: { 101: { ...registryConfig(state, 101), fields: registryConfig(state, 101).fields.filter(field => field.id !== 'photo'), revision: 3 } } }
    const migrated = migrateMockDocument(legacy)
    expect(migrated?.state.schemaVersion).toBe(MOCK_SCHEMA_VERSION)
    expect(migrated?.state.sampleRegistrySettings?.[101]?.fields.some(field => field.id === 'photo')).toBe(true)
    expect(migrated?.state.sampleRegistrySettings?.[101]?.revision).toBe(3)
    const again = migrateMockDocument(migrated!.state)
    expect(again?.changed).toBe(false)
    const withUser = ensureSampleRegistrySchema({ ...migrated!.state, sampleRegistrySettings: { ...migrated!.state.sampleRegistrySettings, 101: { ...migrated!.state.sampleRegistrySettings![101], fields: [...migrated!.state.sampleRegistrySettings![101].fields, { id: 'custom-gone', label: 'Временное', type: 'text', section: 'receipt', source: 'card', visible: true, filterable: true, sortable: true }] } } }, 101)
    const removed = { ...withUser, sampleRegistrySettings: { ...withUser.sampleRegistrySettings, 101: { ...withUser.sampleRegistrySettings![101], fields: withUser.sampleRegistrySettings![101].fields.filter(field => field.id !== 'custom-gone') } } }
    expect(ensureSampleRegistrySchema(removed, 101).sampleRegistrySettings?.[101]?.fields.some(field => field.id === 'custom-gone')).toBe(false)
  })
})
