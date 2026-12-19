import { describe, expect, it } from 'vitest'
import { loginWithPassword } from '../auth/flow'
import { createSeed } from '../db/seed'
import { PUBLIC_FIXTURE_PASSWORD } from '../db/constants'
import { applyConstructorTemplate } from '../constructor/templates'
import { STEEL_PIPE_TEMPLATE_ID } from '../../../entities/admin/model/constructor-steel-template'
import { readRegistryConfig, registryConfig, saveRegistryConfig, steelWorkspace } from './registry-settings'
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
})
