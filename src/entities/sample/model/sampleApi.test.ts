import { configureStore } from '@reduxjs/toolkit'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { sampleApi } from './sampleApi'
import { platformApi } from '../../../shared/api/platformApi'
import { defaultSampleRegistryConfig, type SampleRegistryConfig, type SampleRegistryField } from './registry-config'
import { personnelApi } from '../../personnel/model/personnelApi'
import type { DirectoryDefinition } from '../../personnel/model/types'
import type { SampleStructureOperation } from './section-schema'
import { samplesMode } from './availability'

const server = setupServer(
  http.get(/\/samples\/(?:\?|$)/, ({ request }) => {
    const organization = new URL(request.url).searchParams.get('organization')
    if (organization === '102') return HttpResponse.json({ code: 'forbidden' }, { status: 403 })
    listCalls += 1
    return HttpResponse.json({ samples: listed, organizationKind: 'laboratory' })
  }),
  http.post(/\/samples\/$/, async ({ request }) => {
    const body = await request.json() as { field?: string }
    listed = [{ id: 'created', code: 'PRB-2026-000009', field: body.field ?? '' }]
    return HttpResponse.json({ sample: listed[0] }, { status: 201 })
  }),
  http.get(/\/samples\/created\/(?:\?|$)/, () => {
    cardCalls += 1
    return HttpResponse.json({ sample: listed[0] })
  }),
  http.patch(/\/samples\/created\/status\/$/, () => {
    listed = [{ ...listed[0], field: 'После статуса' }]
    return HttpResponse.json({ sample: listed[0] })
  }),
)

let listCalls = 0
let cardCalls = 0
let listed: Array<{ id: string; code: string; field?: string }> = []

function createStore() {
  return configureStore({
    reducer: { [platformApi.reducerPath]: platformApi.reducer },
    middleware: (getDefaultMiddleware) => getDefaultMiddleware().concat(platformApi.middleware),
  })
}

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
afterEach(() => {
  server.resetHandlers()
  listCalls = 0
  cardCalls = 0
  listed = []
})
afterAll(() => server.close())

describe('sample RTK query', () => {
  it('marks live mode unavailable and mock mode ready', () => {
    expect(samplesMode('mock')).toBe('mock')
    expect(samplesMode('live')).toBe('unavailable')
    expect(samplesMode(undefined)).toBe('unavailable')
  })

  it('refreshes shared registry and directory queries after saves in either view', async () => {
    let config = defaultSampleRegistryConfig()
    const field: SampleRegistryField = { id: 'custom-sync-cache', label: 'Атрибут реестра', type: 'text', source: 'card', section: 'receipt', visible: true, filterable: true, sortable: true }
    let definitions: DirectoryDefinition[] = [{
      id: 'dir-test', organizationId: 101, key: 'test', title: 'Справочник', description: '', revision: 0, fields: [], source: { type: 'manual' }, archived: false,
    }]
    server.use(
      http.get(/\/sample-registry\/101\/$/, () => HttpResponse.json(config)),
      http.put(/\/sample-registry\/101\/$/, async ({ request }) => {
        config = await request.json() as SampleRegistryConfig
        return HttpResponse.json(config)
      }),
      http.post(/\/sample-registry\/101\/structure\/$/, async ({ request }) => {
        const { operation } = await request.json() as { operation: SampleStructureOperation }
        if (operation.type === 'update-field') config = { ...config, fields: config.fields.map(item => item.id === operation.fieldId ? { ...item, ...operation.patch } : item) }
        return HttpResponse.json(config)
      }),
      http.get(/\/directories\/(?:\?|$)/, () => HttpResponse.json({ directories: definitions })),
      http.patch(/\/directories\/dir-test\/$/, async ({ request }) => {
        const { fields } = await request.json() as Pick<DirectoryDefinition, 'fields'>
        definitions = [{ ...definitions[0], fields }]
        return HttpResponse.json(definitions[0])
      }),
    )
    const store = createStore()
    const registry = store.dispatch(sampleApi.endpoints.getSampleRegistryConfig.initiate(101))
    const directories = store.dispatch(personnelApi.endpoints.getDirectories.initiate({ organizationId: 101 }))
    await Promise.all([registry.unwrap(), directories.unwrap()])
    const readConfig = () => sampleApi.endpoints.getSampleRegistryConfig.select(101)(store.getState()).data
    const readDirectories = () => personnelApi.endpoints.getDirectories.select({ organizationId: 101 })(store.getState()).data?.directories
    try {
      await store.dispatch(sampleApi.endpoints.saveSampleRegistryConfig.initiate({ organizationId: 101, config: { ...config, fields: [...config.fields, field] } })).unwrap()
      await vi.waitFor(() => expect(readConfig()?.fields.find(item => item.id === field.id)?.label).toBe(field.label))
      await store.dispatch(sampleApi.endpoints.applySampleRegistryStructure.initiate({ organizationId: 101, expectedRevision: 0, operation: { type: 'update-field', fieldId: field.id, patch: { label: 'Изменено в каталоге' } } })).unwrap()
      await vi.waitFor(() => expect(readConfig()?.fields.find(item => item.id === field.id)?.label).toBe('Изменено в каталоге'))

      const attr = { id: 'df-sync', key: 'custom', label: 'Новый атрибут справочника', type: 'text', required: false, archived: false }
      await store.dispatch(personnelApi.endpoints.updateDirectoryDefinition.initiate({ directoryId: 'dir-test', body: { organizationId: 101, fields: [attr] } })).unwrap()
      await vi.waitFor(() => expect(readDirectories()?.[0].fields).toContainEqual(attr))
    } finally {
      registry.unsubscribe()
      directories.unsubscribe()
      store.dispatch(sampleApi.util.resetApiState())
    }
  })

  it('loads, reports an error, and refreshes the list and card after a mutation', async () => {
    const store = createStore()
    const list = store.dispatch(sampleApi.endpoints.getSamples.initiate({ organizationId: 101 }))
    expect(sampleApi.endpoints.getSamples.select({ organizationId: 101 })(store.getState()).isLoading).toBe(true)
    await list
    expect(listCalls).toBe(1)
    expect(sampleApi.endpoints.getSamples.select({ organizationId: 101 })(store.getState()).data?.samples).toEqual([])

    const denied = store.dispatch(sampleApi.endpoints.getSamples.initiate({ organizationId: 102 }))
    await denied
    const failed = sampleApi.endpoints.getSamples.select({ organizationId: 102 })(store.getState())
    expect(failed.isError).toBe(true)
    expect(failed.isLoading).toBe(false)
    expect(failed.data).toBeUndefined()

    await store.dispatch(sampleApi.endpoints.createSample.initiate({
      organizationId: 101,
      sampleType: 'Керн',
      field: 'Северное',
      well: '1',
      receivedAt: '2026-11-17',
      location: 'Склад',
    })).unwrap()
    await vi.waitFor(() => expect(listCalls).toBe(2))
    expect(sampleApi.endpoints.getSamples.select({ organizationId: 101 })(store.getState()).data?.samples).toEqual([
      expect.objectContaining({ id: 'created', code: 'PRB-2026-000009' }),
    ])

    const card = store.dispatch(sampleApi.endpoints.getSample.initiate({ organizationId: 101, sampleId: 'created' }))
    await card
    expect(cardCalls).toBe(1)
    await store.dispatch(sampleApi.endpoints.updateSampleStatus.initiate({
      organizationId: 101,
      sampleId: 'created',
      stage: 'На хранении',
    })).unwrap()
    await vi.waitFor(() => expect(cardCalls).toBe(2))
    expect(sampleApi.endpoints.getSample.select({ organizationId: 101, sampleId: 'created' })(store.getState()).data?.sample.field).toBe('После статуса')
    list.unsubscribe()
    card.unsubscribe()
  })
})
