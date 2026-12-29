import { afterEach, describe, expect, it } from 'vitest'
import {
  allowedDirectoryQueryData,
  bindDirectoryQuerySession,
  directoryQueryHttpStatus,
  isDirectoryQueryAccessDenied,
  isDirectoryQueryDenied,
  resetDirectoryQueryAccess,
  settleDirectoryQueryAccess,
} from './directory-query'

const payload = { records: [{ id: 'entry-1', label: 'Секрет' }] }
const identity = { organizationId: 101, directoryId: 'dir:101:sample-inspections', sessionKey: '1:10' }

afterEach(() => {
  resetDirectoryQueryAccess()
})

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

  it('keeps a denial through pending and FETCH_ERROR until a new successful response', () => {
    bindDirectoryQuerySession(identity.sessionKey)
    expect(allowedDirectoryQueryData({ data: payload, currentData: payload, isError: false, isSuccess: true }, identity)).toEqual(payload)
    expect(allowedDirectoryQueryData({ data: payload, currentData: payload, isError: true, error: { status: 403 } }, identity)).toBeUndefined()
    expect(allowedDirectoryQueryData({ data: payload, currentData: undefined, isError: false, isFetching: true, status: 'pending' }, identity)).toBeUndefined()
    expect(allowedDirectoryQueryData({ data: payload, currentData: payload, isError: true, error: { status: 'FETCH_ERROR' } }, identity)).toBeUndefined()
    expect(allowedDirectoryQueryData({ data: payload, currentData: payload, isError: false, isSuccess: true }, identity)).toEqual(payload)
  })

  it('records a denial from a finished query even when no consumer observes the result', () => {
    bindDirectoryQuerySession(identity.sessionKey)
    settleDirectoryQueryAccess({ ...identity, startedSession: identity.sessionKey }, { ok: true, data: payload })
    settleDirectoryQueryAccess({ ...identity, startedSession: identity.sessionKey }, { ok: false, error: { status: 403 } })
    expect(isDirectoryQueryAccessDenied(identity)).toBe(true)
    expect(allowedDirectoryQueryData({ data: payload, currentData: undefined, isFetching: true, status: 'pending' }, identity)).toBeUndefined()
    expect(allowedDirectoryQueryData({ data: payload, currentData: payload, isError: true, error: { status: 'FETCH_ERROR' } }, identity)).toBeUndefined()
    expect(allowedDirectoryQueryData({ data: payload, currentData: payload, isError: true, error: { status: 503 } }, identity)).toBeUndefined()
  })

  it('ignores a late denial or success from a previous session', () => {
    bindDirectoryQuerySession('1:10')
    settleDirectoryQueryAccess({ ...identity, startedSession: '1:10' }, { ok: true, data: payload })
    bindDirectoryQuerySession('2:11')
    const next = { ...identity, sessionKey: '2:11' }
    settleDirectoryQueryAccess({ ...identity, startedSession: '1:10' }, { ok: false, error: { status: 403 } })
    expect(isDirectoryQueryAccessDenied(next)).toBe(false)
    settleDirectoryQueryAccess({ ...next, startedSession: '2:11' }, { ok: false, error: { status: 403 } })
    expect(isDirectoryQueryAccessDenied(next)).toBe(true)
    settleDirectoryQueryAccess({ ...identity, startedSession: '1:10' }, { ok: true, data: payload })
    expect(isDirectoryQueryAccessDenied(next)).toBe(true)
    expect(allowedDirectoryQueryData({ data: payload, currentData: payload, isError: true, error: { status: 'FETCH_ERROR' } }, next)).toBeUndefined()
  })
})
