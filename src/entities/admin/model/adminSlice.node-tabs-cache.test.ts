import { configureStore } from '@reduxjs/toolkit'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { adminApi } from './adminSlice'

type Tab = { id: number; group: number; name_en: string; name_ru: string; related_structure_elements: number[] }
type Node = {
  id: number
  name_en: string
  name_ru: string
  organization: number
  parent: number
  related_groups: number[]
  pre_made_structure_elements: Tab[]
}

const server = setupServer(
  http.get(/\/structure-element-group\/(?:\?|$)/, () => {
    listCalls += 1
    return HttpResponse.json(nodes)
  }),
  http.post(/\/structure-element\/$/, async ({ request }) => {
    const body = await request.json() as { group: number; name_en: string; name_ru: string }
    const tab: Tab = {
      id: 50,
      group: body.group,
      name_en: body.name_en,
      name_ru: body.name_ru,
      related_structure_elements: [],
    }
    nodes = nodes.map((node) => node.id === body.group
      ? { ...node, pre_made_structure_elements: [...node.pre_made_structure_elements, tab] }
      : node)
    return HttpResponse.json(tab, { status: 201 })
  }),
  http.patch(/\/structure-element\/multiple-update\/$/, async ({ request }) => {
    const body = await request.json() as { id: number; name_ru: string; name_en: string }
    nodes = nodes.map((node) => ({
      ...node,
      pre_made_structure_elements: node.pre_made_structure_elements.map((tab) => tab.id === body.id
        ? { ...tab, name_ru: body.name_ru, name_en: body.name_en }
        : tab),
    }))
    return HttpResponse.json({ id: body.id, name_ru: body.name_ru, name_en: body.name_en })
  }),
  http.delete(/\/structure-element\/\d+\/$/, ({ request }) => {
    const id = Number(request.url.match(/structure-element\/(\d+)/)?.[1])
    nodes = nodes.map((node) => ({
      ...node,
      pre_made_structure_elements: node.pre_made_structure_elements.filter((tab) => tab.id !== id),
    }))
    return new HttpResponse(null, { status: 204 })
  }),
)

let listCalls = 0
let nodes: Node[] = []

function createStore() {
  return configureStore({
    reducer: { [adminApi.reducerPath]: adminApi.reducer },
    middleware: (getDefaultMiddleware) => getDefaultMiddleware().concat(adminApi.middleware),
  })
}

function fieldNode(): Node {
  return {
    id: 1,
    name_en: 'Field',
    name_ru: 'Месторождение',
    organization: 101,
    parent: 0,
    related_groups: [],
    pre_made_structure_elements: [],
  }
}

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
afterEach(() => {
  server.resetHandlers()
  listCalls = 0
  nodes = []
})
afterAll(() => server.close())

describe('constructor node list after tab changes', () => {
  it('reloads nodes so a tab created in this session can be linked without a page reload', async () => {
    nodes = [fieldNode()]
    const store = createStore()
    const listed = store.dispatch(adminApi.endpoints.getAdminPanelNodes.initiate({ organizationId: 101 }))
    await listed
    expect(listCalls).toBe(1)

    await store.dispatch(adminApi.endpoints.addAdminPanelNodeTab.initiate({
      organizationId: 101,
      body: { group: 1, name_en: 'Sheet', name_ru: 'Лист', related_structure_elements: [] },
    })).unwrap()

    await vi.waitFor(() => expect(listCalls).toBe(2))
    const tabs = adminApi.endpoints.getAdminPanelNodes.select({ organizationId: 101 })(store.getState()).data
      ?.find((node) => node.id === 1)?.pre_made_structure_elements
    expect(tabs?.map((tab) => tab.name_ru)).toEqual(['Лист'])
    listed.unsubscribe()
  })

  it('reloads nodes after a tab is renamed or removed', async () => {
    nodes = [{
      ...fieldNode(),
      pre_made_structure_elements: [{ id: 50, group: 1, name_en: 'Sheet', name_ru: 'Лист', related_structure_elements: [] }],
    }]
    const store = createStore()
    const listed = store.dispatch(adminApi.endpoints.getAdminPanelNodes.initiate({ organizationId: 101 }))
    await listed

    await store.dispatch(adminApi.endpoints.updateAdminPanelNodeTab.initiate({
      organizationId: 101,
      body: {
        id: 50,
        group: 1,
        name_en: 'General',
        name_ru: 'Общие',
        related_structure_elements: [],
        structure_elements: [{ id: 50, name_en: 'General', name_ru: 'Общие' }],
      },
    })).unwrap()
    await vi.waitFor(() => expect(listCalls).toBe(2))
    expect(adminApi.endpoints.getAdminPanelNodes.select({ organizationId: 101 })(store.getState()).data
      ?.find((node) => node.id === 1)?.pre_made_structure_elements?.[0]?.name_ru).toBe('Общие')

    await store.dispatch(adminApi.endpoints.deleteAdminPanelNodeTab.initiate({
      organizationId: 101,
      tabId: 50,
    })).unwrap()
    await vi.waitFor(() => expect(listCalls).toBe(3))
    expect(adminApi.endpoints.getAdminPanelNodes.select({ organizationId: 101 })(store.getState()).data
      ?.find((node) => node.id === 1)?.pre_made_structure_elements).toEqual([])
    listed.unsubscribe()
  })
})
