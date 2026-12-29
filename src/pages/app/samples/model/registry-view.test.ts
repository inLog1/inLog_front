import { describe, expect, it } from 'vitest'
import { makeSample } from '../../../../entities/sample/model/fixture'
import type { Sample } from '../../../../entities/sample'
import {
  canonicalDirectoryFacet,
  directoryFilterRecordIds,
  emptyRegistryFilters,
  inspectionFilterValues,
  registryPage,
  resolveDirectoryFilterValue,
  stageFilterValues,
  typeFilterValues,
} from './registry-view'
import { ALL_SAMPLE_INSPECTIONS, ALL_SAMPLE_STAGES, ALL_SAMPLE_TYPES } from '../../../../entities/sample'

const blank = emptyRegistryFilters()

describe('sample registry page', () => {
  it('restores a later page and clamps it when fewer records remain', () => {
    const records = Array.from({ length: 60 }, (_, index) => makeSample({ id: `p${index}`, code: `PRB-2026-${index + 1}` }))
    const restored = registryPage(records, blank, 3, 25, new Set(), new Set())
    expect(restored.page).toBe(3)
    expect(restored.rows).toHaveLength(10)
    const reduced = registryPage(records.slice(0, 30), blank, 3, 25, new Set(), new Set())
    expect(reduced.page).toBe(2)
    expect(reduced.rows).toHaveLength(5)
  })

  it('keeps a matching subsample under its parent and does not count that parent as a match', () => {
    const parent = makeSample({
      id: 'parent',
      code: 'PRB-2026-000010',
      events: [{ at: '2026-01-01T00:00:00Z', text: 'Создана запись' }],
    })
    const child = makeSample({
      id: 'child',
      parentId: 'parent',
      code: 'PRB-2026-000010-01',
      field: 'Южное',
      events: [{ at: '2026-02-01T00:00:00Z', text: 'Создана подпроба' }],
    })
    const page = registryPage([parent, child], { ...blank, search: child.code }, 1, 15, new Set(), new Set())
    expect(page.filteredCount).toBe(1)
    expect(page.rootCount).toBe(1)
    expect(page.rows.map((row) => [row.sample.id, row.matches, row.depth])).toEqual([
      ['parent', false, 0],
      ['child', true, 1],
    ])
  })

  it('collapses a group without dropping the parent and nests a second level', () => {
    const parent = makeSample({ id: 'parent', code: 'P', events: [{ at: '2026-01-01T00:00:00Z', text: 'a' }] })
    const child = makeSample({ id: 'child', parentId: 'parent', code: 'P-01', events: [{ at: '2026-01-02T00:00:00Z', text: 'b' }] })
    const nested = makeSample({ id: 'nested', parentId: 'child', code: 'P-01-01', events: [{ at: '2026-01-03T00:00:00Z', text: 'c' }] })
    const open = registryPage([parent, child, nested], blank, 1, 15, new Set(), new Set())
    expect(open.rows.map((row) => [row.sample.id, row.depth])).toEqual([
      ['parent', 0],
      ['child', 1],
      ['nested', 2],
    ])
    const closed = registryPage([parent, child, nested], blank, 1, 15, new Set(), new Set(['parent']))
    expect(closed.rows.map((row) => row.sample.id)).toEqual(['parent'])
  })

  it('pages by root samples and keeps every child on the parent page', () => {
    const parents = Array.from({ length: 16 }, (_, index) => makeSample({
      id: `p${index}`,
      code: `P${String(index).padStart(2, '0')}`,
      events: [{ at: `2026-01-${String(index + 1).padStart(2, '0')}T00:00:00Z`, text: 'Зарегистрировано' }],
    }))
    const child = makeSample({
      id: 'child',
      parentId: 'p15',
      code: 'P15-01',
      events: [{ at: '2026-02-01T00:00:00Z', text: 'Создана подпроба' }],
    })
    const records = [...parents, child]
    const first = registryPage(records, blank, 1, 15, new Set(), new Set())
    expect(first.pages).toBe(2)
    expect(first.rootCount).toBe(16)
    expect(first.rows.some((row) => row.sample.id === 'child' && row.depth === 1)).toBe(true)
    expect(first.rows.some((row) => row.sample.id === 'p0')).toBe(false)
    const second = registryPage(records, blank, 2, 15, new Set(), new Set())
    expect(second.rows.map((row) => row.sample.id)).toEqual(['p0'])
    expect(second.page).toBe(2)
  })

  it('adds a legacy displayed status to the stage filter', () => {
    const values = stageFilterValues([makeSample({ stage: 'Передана' })])
    expect(values[0]).toBe(blank.stage)
    expect(values).toContain('Передана')
    expect(values.filter((value) => value === 'На исследовании')).toHaveLength(1)
  })

  it('lists custom, renamed and archived inspection records without collapsing the same role', () => {
    const custom = '@directory:insp-custom'
    const renamed = '@directory:insp-renamed'
    const archived = '@directory:insp-archived'
    const samples = [
      makeSample({ id: 'custom', inspection: custom as Sample['inspection'] }),
      makeSample({ id: 'renamed', inspection: renamed as Sample['inspection'] }),
      makeSample({ id: 'archived', inspection: archived as Sample['inspection'] }),
    ]
    const values = inspectionFilterValues([custom, renamed, archived], samples)
    expect(values[0]).toBe(ALL_SAMPLE_INSPECTIONS)
    expect(values).toEqual(expect.arrayContaining([custom, renamed, archived]))
    expect(values).not.toContain('Соответствует')
    expect(samples.map((item) => item.inspection)).toEqual([custom, renamed, archived])
  })

  it('keeps directory type and stage records distinct when they share a system role', () => {
    const first = '@directory:stage-a'
    const second = '@directory:stage-b'
    const typeA = '@directory:type-a'
    const typeB = '@directory:type-b'
    const samples = [
      makeSample({ id: 'a', stage: first as Sample['stage'], sampleType: typeA }),
      makeSample({ id: 'b', stage: second as Sample['stage'], sampleType: typeB }),
    ]
    expect(stageFilterValues(samples, [first, second])).toEqual([ALL_SAMPLE_STAGES, 'Не указан', first, second])
    expect(typeFilterValues([typeA, typeB, typeA])).toEqual([ALL_SAMPLE_TYPES, 'Не указан', typeA, typeB])
    expect(directoryFilterRecordIds([{ id: 'stage-a' }, { id: 'stage-b' }])).toEqual([first, second])
    expect(resolveDirectoryFilterValue('Карантин', [{ id: 'stage-a', label: 'Карантин' }])).toBe(first)
    expect(resolveDirectoryFilterValue('Карантин', [{ id: 'stage-a', label: 'Карантин' }, { id: 'stage-b', label: 'Карантин' }])).toBe('Карантин')
    expect(canonicalDirectoryFacet('Карантин', [{ id: 'stage-a', label: 'Карантин' }, { id: 'stage-b', label: 'Карантин' }])).toBe('Карантин')
    expect(canonicalDirectoryFacet('@directory:stage-b', [{ id: 'stage-a', label: 'Карантин' }, { id: 'stage-b', label: 'Карантин' }])).toBe(second)
  })

  it('filters custom inspection identities and counts without rewriting stored sample values', () => {
    const custom = '@directory:insp-custom'
    const other = '@directory:insp-other'
    const records = [
      makeSample({ id: 'match', inspection: custom as Sample['inspection'], events: [{ at: '2026-02-01T00:00:00Z', text: 'a' }] }),
      makeSample({ id: 'skip', inspection: other as Sample['inspection'], events: [{ at: '2026-02-02T00:00:00Z', text: 'b' }] }),
    ]
    const snapshot = records.map((item) => item.inspection)
    const page = registryPage(records, { ...blank, inspection: custom }, 1, 15, new Set(), new Set())
    expect(page.filteredCount).toBe(1)
    expect(page.rows.map((row) => row.sample.id)).toEqual(['match'])
    expect(page.counts.inspection.get(custom)).toBe(1)
    expect(page.counts.inspection.get(other)).toBe(1)
    expect(page.counts.inspection.get(ALL_SAMPLE_INSPECTIONS)).toBe(2)
    expect(records.map((item) => item.inspection)).toEqual(snapshot)
  })

  it('matches a stored inspection label to the current directory record without rewriting the sample', () => {
    const records = [{ id: 'insp-pending', label: 'Не проведён' }]
    const sample = makeSample({ id: 'legacy', inspection: 'Не проведён' })
    const page = registryPage(
      [sample],
      { ...blank, inspection: '@directory:insp-pending' },
      1,
      15,
      new Set(),
      new Set(),
      undefined,
      undefined,
      undefined,
      (item) => canonicalDirectoryFacet(item.inspection, records),
    )
    expect(page.filteredCount).toBe(1)
    expect(page.counts.inspection.get('@directory:insp-pending')).toBe(1)
    expect(sample.inspection).toBe('Не проведён')
    expect(inspectionFilterValues(['@directory:insp-pending'], [sample], records)).toEqual([ALL_SAMPLE_INSPECTIONS, '@directory:insp-pending'])
  })
})
