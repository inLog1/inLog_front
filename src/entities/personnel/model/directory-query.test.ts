import { describe, expect, it } from 'vitest'
import { allowedDirectoryQueryData, directoryQueryHttpStatus, isDirectoryQueryDenied } from './directory-query'

const payload = { records: [{ id: 'entry-1', label: 'Секрет' }] }

describe('directory query access', () => {
  it('reads numeric HTTP status from RTK Query errors', () => {
    expect(directoryQueryHttpStatus({ status: 403 })).toBe(403)
    expect(directoryQueryHttpStatus({ status: 'PARSING_ERROR', originalStatus: 401 })).toBe(401)
    expect(isDirectoryQueryDenied({ status: 404 })).toBe(true)
    expect(isDirectoryQueryDenied({ status: 'FETCH_ERROR' })).toBe(false)
  })

  it('hides stale directory data after 401, 403 and 404 and keeps it for a temporary network error', () => {
    expect(allowedDirectoryQueryData({ data: payload, currentData: payload, isError: true, error: { status: 403 } })).toBeUndefined()
    expect(allowedDirectoryQueryData({ data: payload, currentData: payload, isError: true, error: { status: 401 } })).toBeUndefined()
    expect(allowedDirectoryQueryData({ data: payload, currentData: payload, isError: true, error: { status: 404 } })).toBeUndefined()
    expect(allowedDirectoryQueryData({ data: payload, currentData: payload, isError: true, error: { status: 'FETCH_ERROR' } })).toEqual(payload)
    expect(allowedDirectoryQueryData({ data: payload, currentData: payload, isError: false })).toEqual(payload)
  })
})
