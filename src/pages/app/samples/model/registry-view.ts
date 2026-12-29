import {
  ALL_SAMPLE_INSPECTIONS,
  ALL_SAMPLE_STAGES,
  ALL_SAMPLE_TYPES,
  SAMPLE_INSPECTIONS,
  SAMPLE_ROOT_PAGE_SIZES,
  SAMPLE_STAGES,
  buildSampleTree,
  displaySampleStage,
  filterSamples,
  flattenSampleTree,
  sampleInspectionStoredValue,
  sampleRootPageCount,
  sampleStageStoredValue,
  sliceSampleRoots,
  type Sample,
  type SampleListCounts,
  type SampleListFilters,
  type SampleRootPageSize,
  type VisibleSampleTreeRow,
} from '../../../../entities/sample'

export type RegistryFilters = SampleListFilters

export function emptyRegistryFilters(): RegistryFilters {
  return {
    search: '',
    sampleType: ALL_SAMPLE_TYPES,
    stage: ALL_SAMPLE_STAGES,
    inspection: ALL_SAMPLE_INSPECTIONS,
  }
}

export function registryFiltersActive(filters: RegistryFilters): boolean {
  const blank = emptyRegistryFilters()
  return filters.search.trim() !== ''
    || filters.sampleType !== blank.sampleType
    || filters.stage !== blank.stage
    || filters.inspection !== blank.inspection
}

export function isSampleRootPageSize(value: number): value is SampleRootPageSize {
  return (SAMPLE_ROOT_PAGE_SIZES as readonly number[]).includes(value)
}

export type RegistryFacetOption = { value: string; count: number }

export function facetOptions(counts: Map<string, number>, values: readonly string[]): RegistryFacetOption[] {
  return values.map((value) => ({ value, count: counts.get(value) ?? 0 }))
}

function uniqueFilterValues(base: readonly string[], extras: readonly string[]): string[] {
  const values = [...base]
  const known = new Set(values)
  for (const value of extras) {
    if (!value || known.has(value)) continue
    known.add(value)
    values.push(value)
  }
  return values
}

export function typeFilterValues(extra: readonly string[] = []): string[] {
  return uniqueFilterValues([ALL_SAMPLE_TYPES, 'Не указан'], extra)
}

export function inspectionFilterValues(
  extra: readonly string[] = [],
  samples: readonly Sample[] = [],
  records: ReadonlyArray<{ id: string; label: string }> = [],
): string[] {
  const stored = samples.flatMap((item) => {
    const value = sampleInspectionStoredValue(item)
    return value ? [canonicalDirectoryFacet(value, records)] : []
  })
  const fallback = extra.length ? [] : [...SAMPLE_INSPECTIONS]
  return uniqueFilterValues([ALL_SAMPLE_INSPECTIONS, ...fallback, ...extra], stored)
}

export function stageFilterValues(
  samples: readonly Sample[],
  extra: readonly string[] = [],
  records: ReadonlyArray<{ id: string; label: string }> = [],
): string[] {
  const stored = samples.map((item) => canonicalDirectoryFacet(displaySampleStage(sampleStageStoredValue(item) as Sample['stage'] | undefined) ?? 'Не указан', records))
  const fallback = extra.length ? [] : [...SAMPLE_STAGES]
  return uniqueFilterValues([ALL_SAMPLE_STAGES, 'Не указан', ...fallback, ...extra], stored)
}

export function directoryFilterRecordIds(records: ReadonlyArray<{ id: string }>): string[] {
  return records.map((record) => `@directory:${record.id}`)
}

function uniqueDirectoryRecord(raw: string, records: ReadonlyArray<{ id: string; label: string }>) {
  const byId = records.find((record) => raw === `@directory:${record.id}` || raw === record.id)
  if (byId) return byId
  if (raw.startsWith('@directory:') || raw.startsWith('de:') || raw.startsWith('de-')) return undefined
  const titled = records.filter((record) => record.label === raw)
  return titled.length === 1 ? titled[0] : undefined
}

export function resolveDirectoryFilterValue(raw: string, records: ReadonlyArray<{ id: string; label: string }>): string {
  if (!raw || raw.startsWith('@directory:')) return raw
  const matched = uniqueDirectoryRecord(raw, records)
  return matched ? `@directory:${matched.id}` : raw
}

export function canonicalDirectoryFacet(raw: string, records: ReadonlyArray<{ id: string; label: string }>): string {
  if (!raw) return raw
  const matched = uniqueDirectoryRecord(raw, records)
  return matched ? `@directory:${matched.id}` : raw
}

export type RegistryPage = {
  filteredCount: number
  counts: SampleListCounts
  rootCount: number
  pages: number
  page: number
  rows: VisibleSampleTreeRow[]
  allRows: VisibleSampleTreeRow[]
}

/**
 * Search and filters come from the domain helper.
 * Pages count root samples; each returned root is flattened with its children.
 */
export function registryPage(
  records: readonly Sample[],
  filters: RegistryFilters,
  page: number,
  pageSize: number,
  expanded: ReadonlySet<string>,
  collapsed: ReadonlySet<string>,
  compare?: (left: Sample, right: Sample) => number,
  typeLabel?: (sample: Sample) => string,
  stageKey?: (sample: Sample) => string,
  inspectionKey?: (sample: Sample) => string,
): RegistryPage {
  const { filtered, counts } = filterSamples(records, filters, typeLabel, stageKey, inspectionKey)
  const ordered = filterSamples(records, emptyRegistryFilters(), typeLabel, stageKey, inspectionKey).filtered
  if (compare) ordered.sort(compare)
  const roots = buildSampleTree(ordered, filtered)
  const pages = sampleRootPageCount(roots.length, pageSize)
  const safePage = Math.min(Math.max(page, 1), pages)
  const rows = flattenSampleTree(sliceSampleRoots(roots, safePage, pageSize), expanded, collapsed, true)
  return {
    filteredCount: filtered.length,
    counts,
    rootCount: roots.length,
    pages,
    page: safePage,
    rows,
    allRows: flattenSampleTree(roots, expanded, collapsed, true),
  }
}
