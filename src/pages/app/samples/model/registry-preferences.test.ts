import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyRegistryFilters } from './registry-view'
import { readRegistryPreferences, writeRegistryPreferences } from './registry-preferences'

describe('registry preferences', () => {
  beforeEach(() => {
    const values = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('restores search, all standard and custom filters, and descending sort per laboratory', () => {
    const preferences = {
      filters: { search: 'Сталь', sampleType: 'Керн', stage: 'Поступила', inspection: 'Не проведён' },
      customFilters: { 'custom-category': 'Первичная', 'custom-heat': 'ПЛ-17' },
      sort: { fieldId: 'code', direction: 'desc' as const },
      page: 3, pageSize: 25 as const,
    }
    writeRegistryPreferences(102, preferences)
    expect(readRegistryPreferences(102)).toEqual(preferences)
    expect(readRegistryPreferences(101)).toEqual({ filters: emptyRegistryFilters(), customFilters: {}, sort: null, page: 1, pageSize: 15 })
  })

  it('keeps filters cleared after another visit while preserving sort', () => {
    const cleared = { filters: emptyRegistryFilters(), customFilters: {}, sort: { fieldId: 'receivedAt', direction: 'asc' as const }, page: 2, pageSize: 35 as const }
    writeRegistryPreferences(102, { ...cleared, filters: { ...cleared.filters, search: 'Старый поиск' } })
    writeRegistryPreferences(102, cleared)
    expect(readRegistryPreferences(102)).toEqual(cleared)
  })

  it('restores date periods, numeric ranges and stable directory selections', () => {
    const preferences = { filters: emptyRegistryFilters(), customFilters: { receivedAt: { from: '2026-01-01', to: '' }, code: { from: '0', to: '20' }, 'custom-category': { selected: '@directory:entry-1' } }, sort: null, page: 2, pageSize: 25 as const }
    writeRegistryPreferences(102, preferences)
    expect(readRegistryPreferences(102)).toEqual(preferences)
  })

  it('recovers from malformed or partly invalid saved values', () => {
    localStorage.setItem('inlog:sample-registry-preferences:v2:0:102', '{invalid')
    expect(readRegistryPreferences(102).filters).toEqual(emptyRegistryFilters())
    localStorage.setItem('inlog:sample-registry-preferences:v2:0:102', JSON.stringify({ filters: { search: 'Завод', stage: 7, sampleType: '' }, customFilters: { valid: 'Сталь', invalid: 7 }, sort: { fieldId: 'code', direction: 'wrong' } }))
    expect(readRegistryPreferences(102)).toEqual({ filters: { ...emptyRegistryFilters(), search: 'Завод' }, customFilters: { valid: 'Сталь' }, sort: null, page: 1, pageSize: 15 })
  })

  it('restores older preferences without pagination and rejects invalid page sizes and page numbers', () => {
    const key = 'inlog:sample-registry-preferences:v2:0:102'
    localStorage.setItem(key, JSON.stringify({ filters: { search: 'Сталь' }, sort: { fieldId: 'code', direction: 'asc' } }))
    expect(readRegistryPreferences(102)).toMatchObject({ filters: { search: 'Сталь' }, sort: { fieldId: 'code', direction: 'asc' }, page: 1, pageSize: 15 })
    for (const page of [0, -1, 1.5, '2', null, 1e20]) {
      localStorage.setItem(key, JSON.stringify({ page, pageSize: 99 }))
      expect(readRegistryPreferences(102)).toMatchObject({ page: 1, pageSize: 15 })
    }
  })

  it('keeps working if browser storage is blocked', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } })
    const initial = { filters: emptyRegistryFilters(), customFilters: {}, sort: null, page: 1, pageSize: 15 as const }
    expect(readRegistryPreferences(102)).toEqual(initial)
    expect(() => writeRegistryPreferences(102, initial)).not.toThrow()
  })
})
