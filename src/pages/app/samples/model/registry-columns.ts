import type { SampleRegistryConfig, SampleRegistryField } from './registry-config'

export function registryColumnWidth(field: SampleRegistryField): number {
  const fallback = field.id === 'photo' ? 64 : field.id === 'code' ? 110 : 180
  return typeof field.width === 'number' && Number.isFinite(field.width) ? Math.max(64, Math.min(600, Math.round(field.width))) : fallback
}

/** Pinned columns form a left group; card field order remains independent. */
export function orderedRegistryFields(fields: readonly SampleRegistryField[], order: readonly string[] = []): SampleRegistryField[] {
  const rank = new Map(order.map((id, index) => [id, index]))
  return fields.map((field, index) => ({ field, index })).sort((a, b) =>
    Number(Boolean(b.field.pinned)) - Number(Boolean(a.field.pinned))
    || (rank.get(a.field.id) ?? order.length + a.index) - (rank.get(b.field.id) ?? order.length + b.index),
  ).map(item => item.field)
}

export function registryPinnedOffsets(fields: readonly SampleRegistryField[]): Map<string, number> {
  let left = 0
  const offsets = new Map<string, number>()
  for (const field of fields) {
    if (!field.visible || !field.pinned) continue
    offsets.set(field.id, left)
    left += registryColumnWidth(field)
  }
  return offsets
}

export function pinFirstRegistryColumns(config: SampleRegistryConfig, count: number): SampleRegistryConfig {
  const ordered = orderedRegistryFields(config.fields, config.columnOrder)
  const selected = new Set(ordered.filter(field => field.visible).slice(0, Math.max(0, count)).map(field => field.id))
  return { ...config, columnOrder: ordered.map(field => field.id), fields: config.fields.map(field => ({ ...field, pinned: selected.has(field.id) })) }
}
