import { afterEach, describe, expect, it } from 'vitest'
import {
  SAMPLE_DIRECTORY_LOADING,
  SAMPLE_DIRECTORY_MISSING,
  SAMPLE_DIRECTORY_UNAVAILABLE,
  bindSampleDirectoryCache,
  cachedSampleDirectoryRole,
  displaySampleDirectoryValue,
  markSampleDirectoryLoading,
  markSampleDirectoryUnavailable,
  resetSampleDirectoryCache,
  sampleDirectoryCacheEpoch,
  sampleDirectoryRecordLabels,
  sampleDirectoryRole,
  sampleDirectoryWriteCurrent,
  setSampleDirectoryLabels,
  setSampleDirectoryRoles,
} from './catalog-fields'

const raw = '@directory:entry-1'
const directory101 = 'dir:101:sample-types'
const directory102 = 'dir:102:sample-types'

afterEach(() => {
  resetSampleDirectoryCache()
})

describe('sample directory label cache', () => {
  it('shows loading until the directory is ready and does not treat an empty cache as a deleted value', () => {
    expect(displaySampleDirectoryValue(directory101, raw)).toBe(SAMPLE_DIRECTORY_LOADING)
    markSampleDirectoryLoading(directory101, 101)
    expect(displaySampleDirectoryValue(directory101, raw)).toBe(SAMPLE_DIRECTORY_LOADING)
    setSampleDirectoryLabels(directory101, { 'entry-1': 'Керн' })
    expect(displaySampleDirectoryValue(directory101, raw)).toBe('Керн')
  })

  it('keeps labels after a consumer unmounts and distinguishes missing records from load errors', () => {
    setSampleDirectoryLabels(directory101, { 'entry-1': 'Керн' })
    expect(displaySampleDirectoryValue(directory101, raw)).toBe('Керн')
    setSampleDirectoryLabels(directory101, {})
    expect(displaySampleDirectoryValue(directory101, raw)).toBe(SAMPLE_DIRECTORY_MISSING)
    markSampleDirectoryUnavailable(directory101, 101)
    expect(displaySampleDirectoryValue(directory101, raw)).toBe(SAMPLE_DIRECTORY_UNAVAILABLE)
    expect(SAMPLE_DIRECTORY_UNAVAILABLE).not.toBe(SAMPLE_DIRECTORY_MISSING)
  })

  it('reflects rename and archive without changing the stored identity', () => {
    setSampleDirectoryLabels(directory101, sampleDirectoryRecordLabels([{ id: 'entry-1', label: 'Керн' }]))
    expect(displaySampleDirectoryValue(directory101, raw)).toBe('Керн')
    setSampleDirectoryLabels(directory101, sampleDirectoryRecordLabels([{ id: 'entry-1', label: 'Керн скважинный' }]))
    expect(displaySampleDirectoryValue(directory101, raw)).toBe('Керн скважинный')
    setSampleDirectoryLabels(directory101, sampleDirectoryRecordLabels([{ id: 'entry-1', label: 'Керн скважинный', archived: true }]))
    expect(displaySampleDirectoryValue(directory101, raw)).toBe('Керн скважинный (архив)')
    expect(raw).toBe('@directory:entry-1')
  })

  it('isolates labels and roles by organization and session and ignores a stale write', () => {
    bindSampleDirectoryCache(101, '1:10')
    setSampleDirectoryLabels(directory101, { 'entry-1': 'Лаборатория А' })
    setSampleDirectoryRoles(directory101, { 'entry-1': 'Поступила' })
    expect(displaySampleDirectoryValue(directory101, raw)).toBe('Лаборатория А')
    expect(sampleDirectoryRole(directory101, raw)).toBe('Поступила')

    const epoch = sampleDirectoryCacheEpoch()
    bindSampleDirectoryCache(102, '1:10')
    expect(sampleDirectoryWriteCurrent(101, '1:10', epoch)).toBe(false)
    expect(setSampleDirectoryLabels(directory101, { 'entry-1': 'Чужое имя' })).toBe(false)
    expect(displaySampleDirectoryValue(directory101, raw)).toBe(SAMPLE_DIRECTORY_LOADING)
    setSampleDirectoryLabels(directory102, { 'entry-1': 'Лаборатория Б' })
    expect(displaySampleDirectoryValue(directory102, raw)).toBe('Лаборатория Б')

    bindSampleDirectoryCache(102, '2:11')
    expect(displaySampleDirectoryValue(directory102, raw)).toBe(SAMPLE_DIRECTORY_LOADING)
    expect(cachedSampleDirectoryRole(raw)).toBeUndefined()
  })
})
