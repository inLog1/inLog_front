import { registryConfig } from './registry-settings'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { indexedDB } from 'fake-indexeddb'
import { readMockState, replaceMockRecord } from '../db/repository'
import { loginWithPassword } from '../auth/flow'
import { createSeed } from '../db/seed'
import { PUBLIC_FIXTURE_PASSWORD } from '../db/constants'
import { registerSample, updateSampleSchema, listSampleDocuments, readSampleDocumentContent } from './service'
import type { Sample, SampleDocumentView } from '../../../entities/sample'

const bytes = new TextEncoder().encode('%PDF-1.4\nTest document bytes\n%%EOF')
const file = { filename: 'Акт отбора.pdf', mimeType: 'application/pdf', bytes }
const input = { organizationId: 101, sampleType: 'Керн', field: 'Цех', well: 'Труба', receivedAt: '2026-12-17', location: 'Склад' }
afterEach(() => vi.unstubAllGlobals())
function session() {
  const login = loginWithPassword(createSeed(), 'admin.a@example.test', PUBLIC_FIXTURE_PASSWORD)
  const config = registryConfig(login.state, 101)
  const field = config.fields.find(f => f.id === 'sampleDocuments')!
  config.fields.push(...['custom-act','custom-protocol'].map(id => ({...field,id,system:false,required:false})))
  return { state: {...login.state, sampleRegistrySettings: {101:config}}, token: (login.body as { access_token: string }).access_token }
}

describe('files bound to sample schema fields', () => {
  it('retains binary content and stable field IDs after closing and reading browser storage again', async () => {
    vi.stubGlobal('indexedDB', indexedDB)
    const { state, token } = session()
    const result = registerSample(state, token, { ...input, documentFields: [{ fieldId: 'sampleDocuments', files: [file] }] })
    const sample = (result.body as { sample: Sample }).sample
    const id = result.state.sampleAttachments![0].id
    const namespace = `inlog:mock:file-test-${crypto.randomUUID()}`
    await replaceMockRecord(namespace, result.state)
    const disk = await readMockState(namespace)
    expect(disk.ok).toBe(true)
    if (!disk.ok) throw new Error('Missing saved state')
    expect(disk.state.sampleAttachments![0].fieldId).toBe('sampleDocuments')
    expect(readSampleDocumentContent(disk.state, token, 101, sample.id, id).bytes).toEqual(bytes)
  })
  it('registers actual bytes with a stable field binding and exposes them for downloading', () => {
    const { state, token } = session()
    const result = registerSample(state, token, { ...input, documentFields: [{ fieldId: 'custom-act', files: [file] }] })
    expect(result.status).toBe(201)
    const sample = (result.body as { sample: Sample }).sample
    expect(sample.documentFieldValues).toEqual({ 'custom-act': file.filename })
    const listed = listSampleDocuments(result.state, token, 101, sample.id)
    const documents = (listed.body as { documents: SampleDocumentView[] }).documents
    expect(documents[0]).toMatchObject({ fieldId: 'custom-act', filename: file.filename, size: bytes.length })
    const content = readSampleDocumentContent(result.state, token, 101, sample.id, documents[0].id)
    expect(content.bytes).toEqual(bytes)
    const persisted = structuredClone(result.state)
    expect(readSampleDocumentContent(persisted, token, 101, sample.id, documents[0].id).bytes).toEqual(bytes)
  })

  it('adds and removes files with the card in one operation and leaves other fields attached', () => {
    const { state, token } = session()
    const registered = registerSample(state, token, { ...input, documentFields: [{ fieldId: 'custom-act', files: [file] }, { fieldId: 'custom-protocol', files: [{ ...file, filename: 'Протокол.pdf' }] }] })
    const sample = (registered.body as { sample: Sample }).sample
    const first = registered.state.sampleAttachments!.find(file => file.fieldId === 'custom-act')!
    const updated = updateSampleSchema(registered.state, token, { organizationId: 101, sampleId: sample.id, requiredFields: [], values: { supplier: 'Новый цех' }, removeDocumentIds: [first.id], documentFields: [{ fieldId: 'custom-act', files: [{ ...file, filename: 'Новый акт.pdf' }] }] })
    expect(updated.status).toBe(200)
    expect(updated.state.sampleAttachments).toHaveLength(2)
    const saved = (updated.body as { sample: Sample }).sample
    expect(saved.documentFieldValues).toEqual({ 'custom-act': 'Новый акт.pdf', 'custom-protocol': 'Протокол.pdf' })
    expect(saved.supplier).toBe('Новый цех')
    expect(readSampleDocumentContent(updated.state, token, 101, sample.id, first.id).status).toBe(404)
    const replacement = updated.state.sampleAttachments!.find(file => file.fieldId === 'custom-act')!
    const removed = updateSampleSchema(updated.state, token, { organizationId: 101, sampleId: sample.id, requiredFields: [], values: {}, removeDocumentIds: [replacement.id] })
    expect((removed.body as { sample: Sample }).sample.documentFieldValues?.['custom-act']).toBe('')
    expect(removed.state.sampleAttachments).toHaveLength(1)
  })

  it('rolls back registration and counters if any file is invalid', () => {
    const { state, token } = session()
    const result = registerSample(state, token, { ...input, documentFields: [{ fieldId: 'custom-act', files: [file, { ...file, filename: 'bad.exe' }] }] })
    expect(result.status).toBe(400)
    expect(result.state).toBe(state)
    expect(result.state.sampleCodeCounters).toEqual(state.sampleCodeCounters)
    expect(result.state.sampleAttachments).toEqual(state.sampleAttachments)
  })

  it('rolls back field edits and removal if a replacement fails, and protects foreign files', () => {
    const { state, token } = session()
    const registered = registerSample(state, token, { ...input, documentFields: [{ fieldId: 'custom-act', files: [file] }] })
    const sample = (registered.body as { sample: Sample }).sample
    const id = registered.state.sampleAttachments![0].id
    const failed = updateSampleSchema(registered.state, token, { organizationId: 101, sampleId: sample.id, requiredFields: [], values: { supplier: 'Не сохранять' }, removeDocumentIds: [id], documentFields: [{ fieldId: 'custom-act', files: [{ ...file, bytes: new Uint8Array() }] }] })
    expect(failed.status).toBe(400)
    expect(failed.state).toBe(registered.state)
    expect(readSampleDocumentContent(failed.state, token, 101, sample.id, id).bytes).toEqual(bytes)
    const other = registerSample(registered.state, token, { ...input, well: 'Другая труба' })
    const otherSample = (other.body as { sample: Sample }).sample
    expect(updateSampleSchema(other.state, token, { organizationId: 101, sampleId: otherSample.id, requiredFields: [], values: {}, removeDocumentIds: [id] }).status).toBe(404)
  })
})
