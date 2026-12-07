import { configureStore } from '@reduxjs/toolkit'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { adminApi } from './adminSlice'

type Option = { id: number; label: string; tabId: number | null; values: Record<string, string> }

const server = setupServer(
  http.get(/\/structure-element-object\/(?:\?|$)/, ({ request }) => {
    const group = new URL(request.url).searchParams.get('group')
    listCalls += 1
    return HttpResponse.json(records[Number(group)] ?? [])
  }),
  http.post(/\/structure-element-object\/$/, async ({ request }) => {
    const body = await request.json() as { group?: number }
    const nodeId = body.group ?? 0
    const next = (records[nodeId]?.at(-1)?.id ?? 0) + 1
    const created: Option = { id: next, label: `${next} — Новое`, tabId: null, values: {} }
    records[nodeId] = [...(records[nodeId] ?? []), created]
    return HttpResponse.json({ id: created.id }, { status: 201 })
  }),
  http.patch(/\/structure-element-object\/\d+\/$/, async ({ request }) => {
    const body = await request.json() as { group?: number; data?: Record<string, { value?: string }> }
    const nodeId = body.group ?? 0
    const label = body.data?.Name?.value
    records[nodeId] = (records[nodeId] ?? []).map((item) => item.id === 1 && label
      ? { ...item, label }
      : item)
    return HttpResponse.json({ id: 1 })
  }),
  http.delete(/\/structure-element-object\/\d+\/$/, () => new HttpResponse(null, { status: 204 })),
)

let listCalls = 0
let records: Record<number, Option[]> = {}

function createStore() {
  return configureStore({
    reducer: { [adminApi.reducerPath]: adminApi.reducer },
    middleware: (getDefaultMiddleware) => getDefaultMiddleware().concat(adminApi.middleware),
  })
}

function options(nodeId: number) {
  return { organizationId: 101, nodeId, tabId: null as number | null }
}

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
afterEach(() => {
  server.resetHandlers()
  listCalls = 0
  records = {}
})
afterAll(() => server.close())

describe('constructor record options cache', () => {
  it('reloads a deposit list after a record is created, without touching another node', async () => {
    records[7] = [{ id: 1, label: '1 — Старое', tabId: null, values: {} }]
    records[8] = [{ id: 9, label: '9 — Куст', tabId: null, values: {} }]
    const store = createStore()
    const deposit = store.dispatch(adminApi.endpoints.listConstructorRecordOptions.initiate(options(7)))
    const pad = store.dispatch(adminApi.endpoints.listConstructorRecordOptions.initiate(options(8)))
    await deposit
    await pad
    expect(listCalls).toBe(2)
    deposit.unsubscribe()
    pad.unsubscribe()

    await store.dispatch(adminApi.endpoints.addAdminPanelRow.initiate({
      organizationId: 101,
      body: { group: 7, data: { Name: { type: 'string', value: 'Новое' } } },
    })).unwrap()

    const depositAgain = store.dispatch(adminApi.endpoints.listConstructorRecordOptions.initiate(options(7)))
    const padAgain = store.dispatch(adminApi.endpoints.listConstructorRecordOptions.initiate(options(8)))
    await depositAgain
    await padAgain
    expect(listCalls).toBe(3)
    expect(adminApi.endpoints.listConstructorRecordOptions.select(options(7))(store.getState()).data?.map((item) => item.label)).toEqual([
      '1 — Старое',
      '2 — Новое',
    ])
    expect(adminApi.endpoints.listConstructorRecordOptions.select(options(8))(store.getState()).data?.map((item) => item.id)).toEqual([9])
    depositAgain.unsubscribe()
    padAgain.unsubscribe()
  })

  it('refreshes an open relation list when the source record is renamed', async () => {
    records[7] = [{ id: 1, label: '1 — Старое', tabId: null, values: {} }]
    const store = createStore()
    const deposit = store.dispatch(adminApi.endpoints.listConstructorRecordOptions.initiate(options(7)))
    await deposit
    expect(listCalls).toBe(1)

    await store.dispatch(adminApi.endpoints.updateAdminPanelRow.initiate({
      organizationId: 101,
      rowId: 1,
      body: { group: 7, data: { Name: { type: 'string', value: '1 — Переименовано' } } },
    })).unwrap()
    await vi.waitFor(() => expect(listCalls).toBe(2))
    expect(adminApi.endpoints.listConstructorRecordOptions.select(options(7))(store.getState()).data?.[0]?.label).toBe('1 — Переименовано')
    deposit.unsubscribe()
  })

  it('drops every option list in the organization after a record is deleted', async () => {
    records[7] = [{ id: 1, label: '1 — Старое', tabId: null, values: {} }]
    records[8] = [{ id: 9, label: '9 — Куст', tabId: null, values: {} }]
    const store = createStore()
    const deposit = store.dispatch(adminApi.endpoints.listConstructorRecordOptions.initiate(options(7)))
    const pad = store.dispatch(adminApi.endpoints.listConstructorRecordOptions.initiate(options(8)))
    await deposit
    await pad
    deposit.unsubscribe()
    pad.unsubscribe()

    await store.dispatch(adminApi.endpoints.deleteAdminPanelRow.initiate({
      organizationId: 101,
      rowId: 1,
    })).unwrap()

    const depositAgain = store.dispatch(adminApi.endpoints.listConstructorRecordOptions.initiate(options(7)))
    const padAgain = store.dispatch(adminApi.endpoints.listConstructorRecordOptions.initiate(options(8)))
    await depositAgain
    await padAgain
    expect(listCalls).toBe(4)
    depositAgain.unsubscribe()
    padAgain.unsubscribe()
  })
})
