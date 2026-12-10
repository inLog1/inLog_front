import { describe, expect, it } from 'vitest'
import { applyFailureMessage, nextApplyStep } from './apply-organization-template'

const translate = (key: string) => key

describe('apply organization template', () => {
  it('asks for an organization before it warns or applies', () => {
    expect(nextApplyStep({ organizationId: null, hasStructure: false })).toBe('choose-organization')
    expect(nextApplyStep({ organizationId: null, hasStructure: true })).toBe('choose-organization')
    expect(nextApplyStep({ organizationId: 101, hasStructure: false })).toBe('apply')
    expect(nextApplyStep({ organizationId: 101, hasStructure: true })).toBe('confirm-replace')
  })

  it('keeps a failed apply on a message that says the structure was not changed', () => {
    expect(applyFailureMessage({ status: 403, data: { code: 'forbidden', detail: 'English detail' } }, translate)).toBe('db-constructor.apply-forbidden')
    expect(applyFailureMessage({ status: 409, data: { code: 'structure_exists' } }, translate)).toBe('db-constructor.apply-unchanged')
    expect(applyFailureMessage({ status: 400, data: { code: 'invalid_template' } }, translate)).toBe('db-constructor.apply-invalid')
    expect(applyFailureMessage({ status: 404, data: { code: 'not_found' } }, translate)).toBe('db-constructor.apply-not-found')
    expect(applyFailureMessage({ status: 'FETCH_ERROR' }, translate)).toBe('errors.network-error')
    expect(applyFailureMessage({ status: 409, data: { code: 'mock_writer_held', detail: 'English detail' } }, translate)).toBe('errors.writer-held')
    expect(applyFailureMessage({ status: 409, data: { code: 'stale_write' } }, translate)).toBe('errors.organization-stale')
    expect(applyFailureMessage({ status: 500, data: {} }, translate)).toBe('db-constructor.apply-failed')
  })
})
