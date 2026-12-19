import { describe, expect, it } from 'vitest'
import { defaultSampleRegistryConfig } from './registry-config'
import { documentNames, emptyFieldFileDraft, inspectFieldFiles } from './sample-field-documents'
import { initialSchemaValues, validateSampleSchema } from './sample-schema'
import { makeSample } from '../../../../entities/sample/model/fixture'
import { sampleSchemaWriteRequest } from '../../../../entities/sample/model/sampleApi'

const field = { ...defaultSampleRegistryConfig().fields[0], id: 'custom-act', label: 'Акт отбора', required: true, system: false }
describe('document field drafts', () => {
  it('sends original file bytes in multipart instead of saving just a name', async () => {
    const file = new File(['%PDF-test'], 'Акт.pdf', { type: 'application/pdf' })
    const body = sampleSchemaWriteRequest({ organizationId: 101, sampleType: 'Керн', field: 'Цех', well: 'Труба', documentFields: [{ fieldId: field.id, files: [file] }] }) as FormData
    expect(JSON.parse(String(body.get('payload'))).documentFieldIds).toEqual(['custom-act'])
    expect(await (body.get('field:custom-act') as File).text()).toBe('%PDF-test')
    expect((body.get('field:custom-act') as File).name).toBe('Акт.pdf')
  })

  it('validates file formats, sizes, counts and source constraints before saving', () => {
    expect(inspectFieldFiles(field, [new File(['data'], 'test.exe')], [], emptyFieldFileDraft())).toContain('не поддерживается')
    expect(inspectFieldFiles(field, [new File([], 'empty.pdf')], [], emptyFieldFileDraft())).toContain('непустым')
    const file = new File(['pdf'], 'act.pdf', { type: 'application/pdf' })
    expect(inspectFieldFiles({ ...field, constraints: { maxFileCount: 1 } }, [file, file], [], emptyFieldFileDraft())).toContain('до 1 файлов')
    expect(inspectFieldFiles(field, [file], [], emptyFieldFileDraft())).toBeNull()
    expect(inspectFieldFiles({ ...field, constraints: { extensions: 'docx' } }, [file], [], emptyFieldFileDraft())).toContain('разрешены: docx')
  })

  it('uses only retained and staged file names for required validation and prefers actual saved names', () => {
    const config = { ...defaultSampleRegistryConfig(), fields: [field] }
    const draft = { files: { 'custom-act': [new File(['pdf'], 'Новый.pdf')] }, removed: ['old'] }
    const names = documentNames(field.id, [], draft)
    expect(names).toBe('Новый.pdf')
    expect(validateSampleSchema(config, { 'custom-act': names })).toEqual({})
    expect(validateSampleSchema(config, { 'custom-act': '' })).toHaveProperty('custom-act')
    expect(initialSchemaValues({ ...makeSample(), documentFieldValues: { 'custom-act': '' } }, { 'custom-act': 'Старое имя.pdf' })['custom-act']).toBe('')
  })
})
