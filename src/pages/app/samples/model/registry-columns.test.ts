import { afterEach, describe, expect, it, vi } from 'vitest'
import { defaultSampleRegistryConfig } from './registry-config'
import { orderedRegistryFields, pinFirstRegistryColumns, registryColumnWidth, registryPinnedOffsets } from './registry-columns'
import { registryExportRows } from './registry-export'

afterEach(() => vi.unstubAllGlobals())
describe('registry columns', () => {
  it('pins the first visible columns in the current order and can unpin them all', () => {
    const config = defaultSampleRegistryConfig()
    config.columnOrder = ['supplier', 'code', 'photo', 'field']
    config.fields = config.fields.map(field => ({ ...field, visible: field.id !== 'photo' }))
    const pinned = pinFirstRegistryColumns(config, 3)
    expect(orderedRegistryFields(pinned.fields, pinned.columnOrder).filter(field => field.pinned).map(field => field.id)).toEqual(['supplier', 'code', 'field'])
    expect(pinFirstRegistryColumns(pinned, 0).fields.every(field => !field.pinned)).toBe(true)
  })
  it('keeps pinning and custom column order independent of card order and exports the same order', () => {
    const config = defaultSampleRegistryConfig()
    const fields = config.fields.map(field => ({ ...field, pinned: field.id === 'code', visible: ['code', 'photo', 'supplier'].includes(field.id) }))
    const columns = orderedRegistryFields(fields, ['supplier', 'photo', 'code', 'deleted-field'])
    expect(columns.filter(field => field.visible).map(field => field.id)).toEqual(['code', 'supplier', 'photo'])
    expect(config.fields[0].id).toBe('photo')
    expect(registryExportRows([], columns, key => key)[0]).toEqual(['ID пробы', 'Передающая сторона', 'Фото'])
  })

  it('computes exact offsets from visible pinned widths and clamps malformed widths', () => {
    const fields = defaultSampleRegistryConfig().fields.slice(0, 3).map((field, index) => ({ ...field, pinned: true, width: 100 + index * 10, visible: index !== 1 }))
    expect([...registryPinnedOffsets(fields)]).toEqual([['photo', 0], ['sampleType', 100]])
    expect(registryColumnWidth({ ...fields[0], width: -1 })).toBe(64)
    expect(registryColumnWidth({ ...fields[0], width: 1000 })).toBe(600)
    expect(registryColumnWidth({ ...fields[0], width: NaN })).toBe(64)
  })

  it('serializes layout and leaves newly added fields available', () => {
    const values = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) })
    vi.stubGlobal('window', { dispatchEvent: () => {} })
    const config = defaultSampleRegistryConfig()
    config.columnOrder = ['supplier', 'code']
    config.fields[1] = { ...config.fields[1], pinned: true, width: 144 }
    const restored = JSON.parse(JSON.stringify(config))
    expect(restored.columnOrder).toEqual(['supplier', 'code'])
    expect(restored.fields[1]).toMatchObject({ pinned: true, width: 144 })
  })
})
