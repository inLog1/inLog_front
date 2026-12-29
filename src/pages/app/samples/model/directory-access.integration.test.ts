import { configureStore } from '@reduxjs/toolkit'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { loginWithPassword } from '../../../../app/mocks/auth/flow'
import { PUBLIC_FIXTURE_PASSWORD } from '../../../../app/mocks/db/constants'
import { createSeed } from '../../../../app/mocks/db/seed'
import { createDirectoryRecord, readDirectory } from '../../../../app/mocks/personnel/directories'
import { listSamples, registerSample } from '../../../../app/mocks/samples/service'
import {
  directoryRecordRef,
  sampleInspectionDirectoryId,
  sampleInspectionRoleFieldId,
  sampleInspectionTitleFieldId,
  sampleStageDirectoryId,
  sampleStageRoleFieldId,
  sampleStageTitleFieldId,
} from '../../../../entities/sample/model/catalog'
import { personnelApi, type DirectoryDetailResponse } from '../../../../entities/personnel/model/personnelApi'
import {
  allowedDirectoryQueryData,
  bindDirectoryQuerySession,
  isDirectoryQueryAccessDenied,
  resetDirectoryQueryAccess,
} from '../../../../entities/personnel/model/directory-query'
import { sampleApi } from '../../../../entities/sample/model/sampleApi'
import { platformApi } from '../../../../shared/api/platformApi'
import {
  SAMPLE_DIRECTORY_LOADING,
  SAMPLE_DIRECTORY_UNAVAILABLE,
  bindSampleDirectoryCache,
  displaySampleDirectoryValue,
  resetSampleDirectoryCache,
  sampleDirectoryCacheEpoch,
  sampleDirectoryRole,
} from '../../../../entities/sample/model/catalog-fields'
import {
  applySampleDirectoryPayload,
  applySampleDirectoryQueryFailure,
  seedSampleDirectoryFromQuery,
} from './useSampleDirectoryLabels'
import { canonicalDirectoryFacet } from './registry-view'
import { filterSamples, ALL_SAMPLE_INSPECTIONS, ALL_SAMPLE_TYPES } from '../../../../entities/sample'
import type { Sample } from '../../../../entities/sample'

const organizationId = 101
const sessionKey = '1:10'

let mockState = createSeed()
let ownerToken = ''
let readerToken = ''
let directoryMode: 'owner' | 'denied' | 'network' | 'unavailable' = 'owner'
let holdRequests = false
let releaseHolds: Array<() => void> = []

function login(email: string, state = createSeed()) {
  const result = loginWithPassword(state, email, PUBLIC_FIXTURE_PASSWORD)
  return { state: result.state, token: (result.body as { access_token: string }).access_token }
}

function directoryIdFromUrl(url: string): string {
  const match = /\/directories\/([^/?]+)/.exec(url)
  return match ? decodeURIComponent(match[1]) : ''
}

const server = setupServer(
  http.get(/\/directories\/[^/?]+\/?(?:\?|$)/, async ({ request }) => {
    if (directoryMode === 'network') return HttpResponse.error()
    if (directoryMode === 'unavailable') return HttpResponse.json({ code: 'unavailable' }, { status: 503 })
    if (holdRequests) {
      await new Promise<void>((resolve) => {
        releaseHolds.push(resolve)
      })
    }
    const directoryId = directoryIdFromUrl(request.url)
    const token = directoryMode === 'denied' ? readerToken : ownerToken
    const result = readDirectory(mockState, token, organizationId, directoryId)
    return HttpResponse.json(result.body as object, { status: result.status })
  }),
  http.get(/\/samples\/?(?:\?|$)/, () => {
    const result = listSamples(mockState, ownerToken, organizationId)
    return HttpResponse.json(result.body as object, { status: result.status })
  }),
)

function createStore() {
  return configureStore({
    reducer: { [platformApi.reducerPath]: platformApi.reducer },
    middleware: (getDefaultMiddleware) => getDefaultMiddleware().concat(platformApi.middleware),
  })
}

function cachedDirectory(store: ReturnType<typeof createStore>, directoryId: string) {
  return personnelApi.endpoints.getDirectory.select({ organizationId, directoryId })(store.getState())
}

function releaseHeldRequests() {
  const pending = releaseHolds
  releaseHolds = []
  pending.forEach((release) => release())
}

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
afterEach(() => {
  releaseHeldRequests()
  server.resetHandlers()
  directoryMode = 'owner'
  holdRequests = false
  resetSampleDirectoryCache()
  resetDirectoryQueryAccess()
})
afterAll(() => server.close())

describe('sample directory identity and revoked access via mock service and RTK Query', () => {
  it('AC-01 AC-02 AC-10: RTK Query keeps distinct ids from mock sample and directory responses', async () => {
    const owner = login('owner@example.test')
    mockState = owner.state
    ownerToken = owner.token
    const first = createDirectoryRecord(mockState, ownerToken, sampleStageDirectoryId(organizationId), {
      organizationId,
      values: { [sampleStageTitleFieldId(organizationId)]: 'Карантин', [sampleStageRoleFieldId(organizationId)]: 'На хранении' },
    })
    expect(first.status).toBe(201)
    const second = createDirectoryRecord(first.state, ownerToken, sampleStageDirectoryId(organizationId), {
      organizationId,
      values: { [sampleStageTitleFieldId(organizationId)]: 'Карантин', [sampleStageRoleFieldId(organizationId)]: 'На хранении' },
    })
    expect(second.status).toBe(201)
    mockState = second.state
    const firstId = (first.body as { id: string }).id
    const secondId = (second.body as { id: string }).id
    const left = registerSample(mockState, ownerToken, {
      organizationId, sampleType: 'Керн', field: 'Цех', well: 'A', location: 'Склад', receivedAt: '2026-12-18', stage: directoryRecordRef(firstId),
    })
    const right = registerSample(left.state, ownerToken, {
      organizationId, sampleType: 'Керн', field: 'Цех', well: 'B', location: 'Склад', receivedAt: '2026-12-18', stage: directoryRecordRef(secondId),
    })
    expect(left.status).toBe(201)
    expect(right.status).toBe(201)
    mockState = right.state

    const store = createStore()
    const samplesQuery = store.dispatch(sampleApi.endpoints.getSamples.initiate({ organizationId }))
    const directoryQuery = store.dispatch(personnelApi.endpoints.getDirectory.initiate({ organizationId, directoryId: sampleStageDirectoryId(organizationId) }))
    const samplesPayload = await samplesQuery.unwrap()
    const directoryPayload = await directoryQuery.unwrap() as DirectoryDetailResponse
    const created = samplesPayload.samples.filter((item) => item.well === 'A' || item.well === 'B')
    expect(created.map((item) => item.stage)).toEqual(['Карантин', 'Карантин'])
    expect(new Set(created.map((item) => item.stageId)).size).toBe(2)
    const records = directoryPayload.records.filter((row) => row.label === 'Карантин')
    expect(records).toHaveLength(2)
    const filtered = filterSamples(
      created,
      { search: '', sampleType: ALL_SAMPLE_TYPES, stage: directoryRecordRef(firstId), inspection: ALL_SAMPLE_INSPECTIONS },
      undefined,
      (sample: Sample) => canonicalDirectoryFacet(sample.stageId || sample.stage || '', records),
      (sample: Sample) => sample.inspectionId || sample.inspection,
    )
    expect(filtered.filtered).toHaveLength(1)
    expect(filtered.filtered[0]?.stageId).toBe(directoryRecordRef(firstId))
    expect(filtered.counts.stage.get(directoryRecordRef(firstId))).toBe(1)
    expect(filtered.counts.stage.get(directoryRecordRef(secondId))).toBe(1)
    samplesQuery.unsubscribe()
    directoryQuery.unsubscribe()
    store.dispatch(platformApi.util.resetApiState())
  })

  it('AC-05 AC-06 AC-07 AC-08 AC-09: revoked mock directory stays hidden through pending, FETCH_ERROR and remount', async () => {
    const owner = login('owner@example.test')
    const reader = login('constructor.reader@example.test', owner.state)
    mockState = reader.state
    ownerToken = owner.token
    readerToken = reader.token
    const directoryId = sampleInspectionDirectoryId(organizationId)
    const created = createDirectoryRecord(mockState, ownerToken, directoryId, {
      organizationId,
      values: {
        [sampleInspectionTitleFieldId(organizationId)]: 'Карантин лаборатории',
        [sampleInspectionRoleFieldId(organizationId)]: 'Соответствует',
      },
    })
    expect(created.status).toBe(201)
    mockState = created.state
    const recordId = (created.body as { id: string }).id
    const raw = directoryRecordRef(recordId)
    const identity = { organizationId, directoryId, sessionKey }

    const store = createStore()
    bindSampleDirectoryCache(organizationId, sessionKey)
    bindDirectoryQuerySession(sessionKey)
    const epoch = sampleDirectoryCacheEpoch()

    const first = store.dispatch(personnelApi.endpoints.getDirectory.initiate({ organizationId, directoryId }))
    const payload = await first.unwrap()
    expect(payload.records.some((row) => row.id === recordId && row.label === 'Карантин лаборатории')).toBe(true)
    expect(allowedDirectoryQueryData(cachedDirectory(store, directoryId), identity)?.records.some((row) => row.label === 'Карантин лаборатории')).toBe(true)
    expect(seedSampleDirectoryFromQuery(directoryId, organizationId, sessionKey, epoch, cachedDirectory(store, directoryId))).toBe(true)
    expect(displaySampleDirectoryValue(directoryId, raw)).toBe('Карантин лаборатории')
    expect(sampleDirectoryRole(directoryId, raw)).toBe('Соответствует')

    directoryMode = 'denied'
    const denied = store.dispatch(personnelApi.endpoints.getDirectory.initiate({ organizationId, directoryId }, { forceRefetch: true }))
    await expect(denied.unwrap()).rejects.toMatchObject({ status: 403 })
    const failed = cachedDirectory(store, directoryId)
    expect(failed.data?.records.some((row) => row.label === 'Карантин лаборатории')).toBe(true)
    expect(allowedDirectoryQueryData(failed, identity)).toBeUndefined()
    applySampleDirectoryQueryFailure(directoryId, organizationId, failed.error, sessionKey)
    expect(displaySampleDirectoryValue(directoryId, raw)).toBe(SAMPLE_DIRECTORY_UNAVAILABLE)

    holdRequests = true
    const pending = store.dispatch(personnelApi.endpoints.getDirectory.initiate({ organizationId, directoryId }, { forceRefetch: true }))
    await Promise.resolve()
    const pendingState = cachedDirectory(store, directoryId)
    expect(pendingState.status === 'pending' || ('isFetching' in pendingState && pendingState.isFetching)).toBe(true)
    expect(allowedDirectoryQueryData(pendingState, identity)).toBeUndefined()
    expect(seedSampleDirectoryFromQuery(directoryId, organizationId, sessionKey, epoch, pendingState)).toBe(false)
    expect(displaySampleDirectoryValue(directoryId, raw)).toBe(SAMPLE_DIRECTORY_UNAVAILABLE)
    holdRequests = false
    releaseHeldRequests()
    await pending

    directoryMode = 'network'
    const network = store.dispatch(personnelApi.endpoints.getDirectory.initiate({ organizationId, directoryId }, { forceRefetch: true }))
    await expect(network.unwrap()).rejects.toBeTruthy()
    const networkState = cachedDirectory(store, directoryId)
    expect(allowedDirectoryQueryData(networkState, identity)).toBeUndefined()
    expect(applySampleDirectoryQueryFailure(directoryId, organizationId, networkState.error, sessionKey)).toBe(false)
    expect(displaySampleDirectoryValue(directoryId, raw)).toBe(SAMPLE_DIRECTORY_UNAVAILABLE)
    expect(seedSampleDirectoryFromQuery(directoryId, organizationId, sessionKey, epoch, networkState)).toBe(false)
    expect(displaySampleDirectoryValue(directoryId, raw)).toBe(SAMPLE_DIRECTORY_UNAVAILABLE)

    first.unsubscribe()
    denied.unsubscribe()
    pending.unsubscribe()
    network.unsubscribe()

    const remounted = seedSampleDirectoryFromQuery(directoryId, organizationId, sessionKey, epoch, cachedDirectory(store, directoryId))
    expect(remounted).toBe(false)
    expect(allowedDirectoryQueryData(cachedDirectory(store, directoryId), identity)).toBeUndefined()
    expect(displaySampleDirectoryValue(directoryId, raw)).toBe(SAMPLE_DIRECTORY_UNAVAILABLE)

    directoryMode = 'owner'
    const restored = store.dispatch(personnelApi.endpoints.getDirectory.initiate({ organizationId, directoryId }, { forceRefetch: true }))
    const restoredPayload = await restored.unwrap()
    expect(allowedDirectoryQueryData(cachedDirectory(store, directoryId), identity)?.records.some((row) => row.id === recordId)).toBe(true)
    expect(applySampleDirectoryPayload(directoryId, organizationId, sessionKey, epoch, restoredPayload)).toBe(true)
    expect(displaySampleDirectoryValue(directoryId, raw)).toBe('Карантин лаборатории')
    expect(sampleDirectoryRole(directoryId, raw)).toBe('Соответствует')
    restored.unsubscribe()
    store.dispatch(platformApi.util.resetApiState())
  })

  it('AC-01 AC-02 AC-03 AC-06: 403 after consumers unsubscribe stays hidden through remount, pending, FETCH_ERROR and 503', async () => {
    const owner = login('owner@example.test')
    const reader = login('constructor.reader@example.test', owner.state)
    mockState = reader.state
    ownerToken = owner.token
    readerToken = reader.token
    const directoryId = sampleInspectionDirectoryId(organizationId)
    const created = createDirectoryRecord(mockState, ownerToken, directoryId, {
      organizationId,
      values: {
        [sampleInspectionTitleFieldId(organizationId)]: 'Карантин лаборатории',
        [sampleInspectionRoleFieldId(organizationId)]: 'Соответствует',
      },
    })
    expect(created.status).toBe(201)
    mockState = created.state
    const recordId = (created.body as { id: string }).id
    const raw = directoryRecordRef(recordId)
    const identity = { organizationId, directoryId, sessionKey }

    const store = createStore()
    bindSampleDirectoryCache(organizationId, sessionKey)
    bindDirectoryQuerySession(sessionKey)
    const epoch = sampleDirectoryCacheEpoch()

    const first = store.dispatch(personnelApi.endpoints.getDirectory.initiate({ organizationId, directoryId }))
    const payload = await first.unwrap()
    expect(seedSampleDirectoryFromQuery(directoryId, organizationId, sessionKey, epoch, cachedDirectory(store, directoryId))).toBe(true)
    expect(displaySampleDirectoryValue(directoryId, raw)).toBe('Карантин лаборатории')
    expect(sampleDirectoryRole(directoryId, raw)).toBe('Соответствует')
    expect(payload.records.some((row) => row.id === recordId)).toBe(true)

    directoryMode = 'denied'
    holdRequests = true
    const denied = store.dispatch(personnelApi.endpoints.getDirectory.initiate({ organizationId, directoryId }, { forceRefetch: true }))
    await Promise.resolve()
    first.unsubscribe()
    denied.unsubscribe()
    holdRequests = false
    releaseHeldRequests()
    const failed = await waitForDirectorySettled(store, directoryId)
    expect(failed.isError).toBe(true)
    expect(failed.error).toMatchObject({ status: 403 })
    expect(isDirectoryQueryAccessDenied(identity)).toBe(true)
    expect(allowedDirectoryQueryData(failed, identity)).toBeUndefined()
    expect(displaySampleDirectoryValue(directoryId, raw)).toBe(SAMPLE_DIRECTORY_UNAVAILABLE)
    expect(sampleDirectoryRole(directoryId, raw)).toBeUndefined()

    holdRequests = true
    const remounted = store.dispatch(personnelApi.endpoints.getDirectory.initiate({ organizationId, directoryId }, { forceRefetch: true }))
    await Promise.resolve()
    const pendingState = cachedDirectory(store, directoryId)
    expect(pendingState.status === 'pending' || ('isFetching' in pendingState && pendingState.isFetching)).toBe(true)
    expect(allowedDirectoryQueryData(pendingState, identity)).toBeUndefined()
    expect(seedSampleDirectoryFromQuery(directoryId, organizationId, sessionKey, epoch, pendingState)).toBe(false)
    expect(displaySampleDirectoryValue(directoryId, raw)).toBe(SAMPLE_DIRECTORY_UNAVAILABLE)
    expect(sampleDirectoryRole(directoryId, raw)).toBeUndefined()
    holdRequests = false
    releaseHeldRequests()
    await remounted

    directoryMode = 'network'
    const network = store.dispatch(personnelApi.endpoints.getDirectory.initiate({ organizationId, directoryId }, { forceRefetch: true }))
    await expect(network.unwrap()).rejects.toBeTruthy()
    const networkState = cachedDirectory(store, directoryId)
    expect(allowedDirectoryQueryData(networkState, identity)).toBeUndefined()
    expect(seedSampleDirectoryFromQuery(directoryId, organizationId, sessionKey, epoch, networkState)).toBe(false)
    expect(displaySampleDirectoryValue(directoryId, raw)).toBe(SAMPLE_DIRECTORY_UNAVAILABLE)
    expect(sampleDirectoryRole(directoryId, raw)).toBeUndefined()

    directoryMode = 'unavailable'
    const unavailable = store.dispatch(personnelApi.endpoints.getDirectory.initiate({ organizationId, directoryId }, { forceRefetch: true }))
    await expect(unavailable.unwrap()).rejects.toMatchObject({ status: 503 })
    expect(allowedDirectoryQueryData(cachedDirectory(store, directoryId), identity)).toBeUndefined()
    expect(seedSampleDirectoryFromQuery(directoryId, organizationId, sessionKey, epoch, cachedDirectory(store, directoryId))).toBe(false)
    expect(displaySampleDirectoryValue(directoryId, raw)).toBe(SAMPLE_DIRECTORY_UNAVAILABLE)
    expect(sampleDirectoryRole(directoryId, raw)).toBeUndefined()

    remounted.unsubscribe()
    network.unsubscribe()
    unavailable.unsubscribe()

    directoryMode = 'owner'
    const restored = store.dispatch(personnelApi.endpoints.getDirectory.initiate({ organizationId, directoryId }, { forceRefetch: true }))
    const restoredPayload = await restored.unwrap()
    expect(isDirectoryQueryAccessDenied(identity)).toBe(false)
    expect(allowedDirectoryQueryData(cachedDirectory(store, directoryId), identity)?.records.some((row) => row.id === recordId)).toBe(true)
    expect(applySampleDirectoryPayload(directoryId, organizationId, sessionKey, epoch, restoredPayload)).toBe(true)
    expect(displaySampleDirectoryValue(directoryId, raw)).toBe('Карантин лаборатории')
    expect(sampleDirectoryRole(directoryId, raw)).toBe('Соответствует')
    restored.unsubscribe()
    store.dispatch(platformApi.util.resetApiState())
  })

  it('AC-04: a late directory response from the previous session does not change the new session cache', async () => {
    const owner = login('owner@example.test')
    const reader = login('constructor.reader@example.test', owner.state)
    mockState = reader.state
    ownerToken = owner.token
    readerToken = reader.token
    const directoryId = sampleInspectionDirectoryId(organizationId)
    const created = createDirectoryRecord(mockState, ownerToken, directoryId, {
      organizationId,
      values: {
        [sampleInspectionTitleFieldId(organizationId)]: 'Карантин лаборатории',
        [sampleInspectionRoleFieldId(organizationId)]: 'Соответствует',
      },
    })
    expect(created.status).toBe(201)
    mockState = created.state
    const recordId = (created.body as { id: string }).id
    const raw = directoryRecordRef(recordId)

    const store = createStore()
    bindSampleDirectoryCache(organizationId, sessionKey)
    bindDirectoryQuerySession(sessionKey)
    const first = store.dispatch(personnelApi.endpoints.getDirectory.initiate({ organizationId, directoryId }))
    await first.unwrap()
    seedSampleDirectoryFromQuery(directoryId, organizationId, sessionKey, sampleDirectoryCacheEpoch(), cachedDirectory(store, directoryId))
    expect(displaySampleDirectoryValue(directoryId, raw)).toBe('Карантин лаборатории')

    directoryMode = 'denied'
    holdRequests = true
    const stale = store.dispatch(personnelApi.endpoints.getDirectory.initiate({ organizationId, directoryId }, { forceRefetch: true }))
    await Promise.resolve()
    first.unsubscribe()
    stale.unsubscribe()

    const nextSession = '2:11'
    bindDirectoryQuerySession(nextSession)
    bindSampleDirectoryCache(organizationId, nextSession)
    store.dispatch(platformApi.util.resetApiState())
    const nextEpoch = sampleDirectoryCacheEpoch()
    expect(displaySampleDirectoryValue(directoryId, raw)).toBe(SAMPLE_DIRECTORY_LOADING)

    holdRequests = false
    directoryMode = 'owner'
    releaseHeldRequests()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(isDirectoryQueryAccessDenied({ organizationId, directoryId, sessionKey: nextSession })).toBe(false)
    expect(displaySampleDirectoryValue(directoryId, raw)).not.toBe('Карантин лаборатории')

    const next = store.dispatch(personnelApi.endpoints.getDirectory.initiate({ organizationId, directoryId }, { forceRefetch: true }))
    const nextPayload = await next.unwrap()
    expect(applySampleDirectoryPayload(directoryId, organizationId, nextSession, nextEpoch, nextPayload)).toBe(true)
    expect(displaySampleDirectoryValue(directoryId, raw)).toBe('Карантин лаборатории')
    expect(sampleDirectoryRole(directoryId, raw)).toBe('Соответствует')
    expect(isDirectoryQueryAccessDenied({ organizationId, directoryId, sessionKey: nextSession })).toBe(false)

    next.unsubscribe()
    store.dispatch(platformApi.util.resetApiState())
  })

  it('AC-09: a network error after a successful mock load keeps allowed names when access was not revoked', async () => {
    const owner = login('owner@example.test')
    mockState = owner.state
    ownerToken = owner.token
    const directoryId = sampleInspectionDirectoryId(organizationId)
    const store = createStore()
    bindSampleDirectoryCache(organizationId, sessionKey)
    bindDirectoryQuerySession(sessionKey)
    const epoch = sampleDirectoryCacheEpoch()
    const identity = { organizationId, directoryId, sessionKey }
    const first = store.dispatch(personnelApi.endpoints.getDirectory.initiate({ organizationId, directoryId }))
    await first.unwrap()
    seedSampleDirectoryFromQuery(directoryId, organizationId, sessionKey, epoch, cachedDirectory(store, directoryId))
    const raw = `@directory:${directoryPayloadRecord(cachedDirectory(store, directoryId).data)}`

    directoryMode = 'network'
    const failedRequest = store.dispatch(personnelApi.endpoints.getDirectory.initiate({ organizationId, directoryId }, { forceRefetch: true }))
    await expect(failedRequest.unwrap()).rejects.toBeTruthy()
    const failed = cachedDirectory(store, directoryId)
    expect(allowedDirectoryQueryData(failed, identity)?.records.length).toBeGreaterThan(0)
    expect(applySampleDirectoryQueryFailure(directoryId, organizationId, failed.error, sessionKey)).toBe(false)
    expect(displaySampleDirectoryValue(directoryId, raw)).not.toBe(SAMPLE_DIRECTORY_UNAVAILABLE)
    first.unsubscribe()
    failedRequest.unsubscribe()
    store.dispatch(platformApi.util.resetApiState())
  })
})

function directoryPayloadRecord(payload?: DirectoryDetailResponse): string {
  return payload?.records[0]?.id ?? ''
}

async function waitForDirectorySettled(store: ReturnType<typeof createStore>, directoryId: string) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const state = cachedDirectory(store, directoryId)
    if (state.status !== 'pending' && !('isFetching' in state && state.isFetching)) return state
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
  throw new Error('directory query did not settle')
}
