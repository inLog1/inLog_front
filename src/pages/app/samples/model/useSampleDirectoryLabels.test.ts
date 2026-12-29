import { configureStore } from '@reduxjs/toolkit'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { personnelApi, type DirectoryDetailResponse } from '../../../../entities/personnel/model/personnelApi'
import { allowedDirectoryQueryData, resetDirectoryQueryAccess } from '../../../../entities/personnel/model/directory-query'
import { platformApi } from '../../../../shared/api/platformApi'
import {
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

const organizationId = 101
const directoryId = 'dir:101:sample-inspections'
const sessionKey = '1:10'
const raw = '@directory:insp-custom'

const directoryPayload: DirectoryDetailResponse = {
  directory: {
    id: directoryId,
    organizationId,
    key: 'sample-inspections',
    title: 'Входной контроль',
    description: '',
    revision: 1,
    archived: false,
    source: { type: 'manual' },
    fields: [{ id: 'df:101:sample-inspections:role', key: 'role', label: 'Роль', type: 'text', required: true, archived: false }],
    permissions: { read: true, create: false, update: false, archive: false, delete: false, structure: false, schemaRead: false, schemaCreate: false, schemaUpdate: false, schemaDelete: false },
  },
  records: [{ id: 'insp-custom', revision: 1, label: 'Карантин лаборатории', archived: false, values: { 'df:101:sample-inspections:role': 'Соответствует' } }],
  usedFieldIds: [],
  permissions: { read: true, create: false, update: false, archive: false, delete: false, structure: false, schemaRead: false, schemaCreate: false, schemaUpdate: false, schemaDelete: false },
}

let nextStatus = 200

const server = setupServer(
  http.get(/\/directories\/dir:101:sample-inspections\//, () => {
    if (nextStatus === 200) return HttpResponse.json(directoryPayload)
    if (nextStatus === 0) return HttpResponse.error()
    return HttpResponse.json({ code: 'forbidden' }, { status: nextStatus })
  }),
)

function createStore() {
  return configureStore({
    reducer: { [platformApi.reducerPath]: platformApi.reducer },
    middleware: (getDefaultMiddleware) => getDefaultMiddleware().concat(platformApi.middleware),
  })
}

function cachedDirectory(store: ReturnType<typeof createStore>) {
  return personnelApi.endpoints.getDirectory.select({ organizationId, directoryId })(store.getState())
}

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
afterEach(() => {
  server.resetHandlers()
  nextStatus = 200
  resetSampleDirectoryCache()
  resetDirectoryQueryAccess()
})
afterAll(() => server.close())

describe('sample directory label cache and RTK Query', () => {
  it('does not restore revoked names after HTTP 200 then 403 and a remount', async () => {
    const store = createStore()
    bindSampleDirectoryCache(organizationId, sessionKey)
    const epoch = sampleDirectoryCacheEpoch()

    const first = store.dispatch(personnelApi.endpoints.getDirectory.initiate({ organizationId, directoryId }))
    await first.unwrap()
    expect(seedSampleDirectoryFromQuery(directoryId, organizationId, sessionKey, epoch, cachedDirectory(store))).toBe(true)
    expect(displaySampleDirectoryValue(directoryId, raw)).toBe('Карантин лаборатории')
    expect(sampleDirectoryRole(directoryId, raw)).toBe('Соответствует')

    nextStatus = 403
    const denied = store.dispatch(personnelApi.endpoints.getDirectory.initiate({ organizationId, directoryId }, { forceRefetch: true }))
    await expect(denied.unwrap()).rejects.toMatchObject({ status: 403 })
    const failed = cachedDirectory(store)
    expect(failed.data?.records[0]?.label).toBe('Карантин лаборатории')
    expect(failed.isError).toBe(true)
    expect(allowedDirectoryQueryData(failed)).toBeUndefined()
    expect(applySampleDirectoryQueryFailure(directoryId, organizationId, failed.error)).toBe(true)
    expect(displaySampleDirectoryValue(directoryId, raw)).toBe(SAMPLE_DIRECTORY_UNAVAILABLE)
    expect(sampleDirectoryRole(directoryId, raw)).toBeUndefined()

    first.unsubscribe()
    denied.unsubscribe()

    const remounted = seedSampleDirectoryFromQuery(directoryId, organizationId, sessionKey, epoch, cachedDirectory(store))
    expect(remounted).toBe(false)
    expect(cachedDirectory(store).data?.records[0]?.label).toBe('Карантин лаборатории')
    expect(displaySampleDirectoryValue(directoryId, raw)).toBe(SAMPLE_DIRECTORY_UNAVAILABLE)
    expect(sampleDirectoryRole(directoryId, raw)).toBeUndefined()

    nextStatus = 200
    const restored = store.dispatch(personnelApi.endpoints.getDirectory.initiate({ organizationId, directoryId }, { forceRefetch: true }))
    const payload = await restored.unwrap()
    expect(applySampleDirectoryPayload(directoryId, organizationId, sessionKey, epoch, payload)).toBe(true)
    expect(displaySampleDirectoryValue(directoryId, raw)).toBe('Карантин лаборатории')
    expect(sampleDirectoryRole(directoryId, raw)).toBe('Соответствует')
    restored.unsubscribe()
    store.dispatch(platformApi.util.resetApiState())
  })

  it('keeps previously loaded names after a temporary network error', async () => {
    const store = createStore()
    bindSampleDirectoryCache(organizationId, sessionKey)
    const epoch = sampleDirectoryCacheEpoch()
    const first = store.dispatch(personnelApi.endpoints.getDirectory.initiate({ organizationId, directoryId }))
    await first.unwrap()
    seedSampleDirectoryFromQuery(directoryId, organizationId, sessionKey, epoch, cachedDirectory(store))

    nextStatus = 0
    const failedRequest = store.dispatch(personnelApi.endpoints.getDirectory.initiate({ organizationId, directoryId }, { forceRefetch: true }))
    await expect(failedRequest.unwrap()).rejects.toBeTruthy()
    const failed = cachedDirectory(store)
    expect(failed.data?.records[0]?.label).toBe('Карантин лаборатории')
    expect(applySampleDirectoryQueryFailure(directoryId, organizationId, failed.error)).toBe(false)
    expect(displaySampleDirectoryValue(directoryId, raw)).toBe('Карантин лаборатории')
    expect(seedSampleDirectoryFromQuery(directoryId, organizationId, sessionKey, epoch, failed)).toBe(false)
    expect(displaySampleDirectoryValue(directoryId, raw)).toBe('Карантин лаборатории')
    expect(displaySampleDirectoryValue(directoryId, raw)).not.toBe('Значение удалено или недоступно')

    first.unsubscribe()
    failedRequest.unsubscribe()
    store.dispatch(platformApi.util.resetApiState())
  })

  it('does not apply a denied directory from another organization or session', async () => {
    const store = createStore()
    bindSampleDirectoryCache(organizationId, sessionKey)
    const epoch = sampleDirectoryCacheEpoch()
    const first = store.dispatch(personnelApi.endpoints.getDirectory.initiate({ organizationId, directoryId }))
    await first.unwrap()
    seedSampleDirectoryFromQuery(directoryId, organizationId, sessionKey, epoch, cachedDirectory(store))

    bindSampleDirectoryCache(102, sessionKey)
    expect(displaySampleDirectoryValue(directoryId, raw)).not.toBe('Карантин лаборатории')
    expect(seedSampleDirectoryFromQuery(directoryId, 102, sessionKey, sampleDirectoryCacheEpoch(), cachedDirectory(store))).toBe(false)

    bindSampleDirectoryCache(102, '2:11')
    expect(sampleDirectoryRole(directoryId, raw)).toBeUndefined()
    first.unsubscribe()
    store.dispatch(platformApi.util.resetApiState())
  })
})
