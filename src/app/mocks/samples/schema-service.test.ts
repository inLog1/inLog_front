import { describe, expect, it } from 'vitest'
import { loginWithPassword } from '../auth/flow'
import { createSeed } from '../db/seed'
import { PUBLIC_FIXTURE_PASSWORD } from '../db/constants'
import type { Sample } from '../../../entities/sample'
import { registryConfig, saveRegistryConfig } from './registry-settings'
import { registerSample, updateSampleSchema } from './service'

function session() {
  const login = loginWithPassword(createSeed(), 'admin.a@example.test', PUBLIC_FIXTURE_PASSWORD)
  return { state: login.state, token: (login.body as { access_token: string }).access_token }
}

describe('sample schema writes', () => {
  it('honors optional system fields while preserving legacy mandatory validation', () => {
    const { state, token } = session()
    const input = { organizationId: 101, sampleType: '', field: '', well: '' }
    expect(registerSample(state, token, input).status).toBe(400)
    expect(registerSample(state, token, { ...input, requiredFields: [] }).status).toBe(400)
    const config = registryConfig(state, 101)
    const saved = saveRegistryConfig(state, token, 101, {...config, fields: config.fields.map(f => ({...f, requiredOverride: false}))})
    expect(saved.status).toBe(200)
    const created = registerSample(saved.state, token, input)
    expect(created.status).toBe(201)
    expect((created.body as { sample: Sample }).sample.code).toMatch(/^PRB-/)
    expect(registerSample(state, token, { ...input, requiredFields: ['field'] }).status).toBe(400)
  })

  it('updates the complete system card atomically and records readable history', () => {
    const { state, token } = session()
    const created = registerSample(state, token, { organizationId: 101, sampleType: 'Керн', field: 'Завод', well: 'Труба', receivedAt: '2026-12-17', location: 'Склад' })
    const sample = (created.body as { sample: Sample }).sample
    const updated = updateSampleSchema(created.state, token, { organizationId: 101, sampleId: sample.id, values: { supplier: 'Цех №4', externalCode: 'Т-123', receivedAt: '2026-12-18' }, requiredFields: ['supplier'] })
    expect(updated.status).toBe(200)
    const saved = (updated.body as { sample: Sample }).sample
    expect(saved).toMatchObject({ code: sample.code, supplier: 'Цех №4', externalCode: 'Т-123', receivedAt: '2026-12-18' })
    expect(saved.events.at(-1)?.text).toContain('Дата поступления')
    const refused = updateSampleSchema(updated.state, token, { organizationId: 101, sampleId: sample.id, values: { supplier: '', receivedAt: 'wrong' }, requiredFields: ['supplier'] })
    expect(refused.status).toBe(400)
    expect(refused.state.samples?.find(item => item.id === sample.id)?.supplier).toBe('Цех №4')
  })

  it('protects ID and organization boundaries and checks conditional inspection notes', () => {
    const { state, token } = session()
    const created = registerSample(state, token, { organizationId: 101, sampleType: 'Другое', field: 'Цех', well: 'Труба', stage: 'Запланирован отбор' })
    const sample = (created.body as { sample: Sample }).sample
    expect(updateSampleSchema(created.state, token, { organizationId: 101, sampleId: sample.id, values: { code: '999' }, requiredFields: [] }).status).toBe(400)
    expect(updateSampleSchema(created.state, token, { organizationId: 102, sampleId: sample.id, values: {}, requiredFields: [] }).status).not.toBe(200)
    expect(updateSampleSchema(created.state, token, { organizationId: 101, sampleId: sample.id, values: { inspection: 'Не соответствует', inspectionNote: '' }, requiredFields: [] }).status).toBe(400)
  })
})
