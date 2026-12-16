import type { AdminPanelGroup } from '../../../../entities/admin/model/types'
import { displayLabel, identifyField, type ConnectedRow, type Scope } from './connected-report-model'
import type { GraphReportResult } from './graph-report-model'
import { linkedId } from './record-links'
import { reportFilterKind } from './report-filter-kind'

/** A view describes how one tab partitions rows of a shared table. */
export type ReportView = { id: number; group: number; name: string; discriminator: string; anchor: string; headers?: [string, string]; matches: (value: string) => boolean }
const keyFor = (view: ReportView, field: AdminPanelGroup) => `${field.group}:view:${view.id}:${field.id}`

/** Group selected views by their linked record, without pairing independent measurements. */
export function pivotReport(base: GraphReportResult, scopes: Scope[], fields: AdminPanelGroup[], views: ReportView[], anchors?: GraphReportResult, anchorKey?: (id: number) => number | undefined): GraphReportResult {
  if (!views.length) return anchors ?? base
  const viewFields = fields.filter(field => views.some(view => view.id === field.parent_tab && view.group === field.group)).sort((a, b) => {
    const viewOrder = views.findIndex(view => view.id === a.parent_tab && view.group === a.group) - views.findIndex(view => view.id === b.parent_tab && view.group === b.group)
    if (viewOrder) return viewOrder
    const own = scopes.find(scope => scope.node.id === a.group)?.fields ?? []
    return own.findIndex(field => field.id === a.id) - own.findIndex(field => field.id === b.id)
  })
  const columns = [...base.columns, ...viewFields.flatMap(field => {
    const view = views.find(item => item.id === field.parent_tab && item.group === field.group)
    const scope = view && scopes.find(item => item.node.id === view.group)
    if (!view || !scope) return []
    const group = scope.node.name_ru || scope.node.name_en
    const title = field.name_ru || field.name_en
    return [{ key: keyFor(view, field), label: `${group} · ${view.name} · ${title}`, headers: [view.headers?.[0] || group, view.headers?.[1] || view.name, title], groupKey: `${view.group}:${view.id}`, filterKind: reportFilterKind(field) }]
  })]
  const groups = new Map<string, ConnectedRow>()
  for (const row of anchors?.rows ?? []) groups.set(String(row.id), { ...row, values: { ...row.values } })
  const skipped = new Map<string, Set<number>>()
  // Index each table once: a report can contain thousands of measurements.
  const anchorLabels = new Map<number, string>()
  const scopeIndexes = new Map(scopes.map(scope => [scope.node.id, new Map(Object.entries(scope.data).map(([name, items]) => [name, new Map(items.map(item => [item.id, item.value]))]))]))
  for (const scope of scopes) {
    const identity = identifyField(scope.fields, 'identifier', 'идентификатор')
    if (!identity) continue
    for (const item of scope.data[displayLabel(identity)] ?? []) if (!anchorLabels.has(item.id)) anchorLabels.set(item.id, item.value)
  }
  const contexts = views.flatMap(view => {
    const scope = scopes.find(item => item.node.id === view.group)
    const discriminator = scope?.fields.find(field => field.name_en === view.discriminator)
    const anchor = scope?.fields.find(field => field.name_en === view.anchor)
    if (!scope || !discriminator || !anchor) return []
    const indexed = scopeIndexes.get(scope.node.id)!
    const lookup = (field: AdminPanelGroup, id: number) => indexed.get(displayLabel(field))?.get(id) ?? ''
    return [{ view, scope, discriminator, anchor, lookup, fields: viewFields.filter(item => item.group === view.group && item.parent_tab === view.id) }]
  })
  for (const original of base.rows) {
    for (const { view, scope, discriminator, anchor, lookup, fields: selectedFields } of contexts) {
      if (!view.matches(lookup(discriminator, original.id))) continue
      const ref = lookup(anchor, original.id), anchorId = linkedId(ref)
      // Only actual record links are joined: numeric labels alone can be ambiguous.
      if (anchorId == null) {
        const name = scope.node.name_ru || scope.node.name_en
        const ids = skipped.get(name) ?? new Set<number>()
        ids.add(original.id); skipped.set(name, ids)
        continue
      }
      const key = String(anchorKey ? anchorKey(anchorId) ?? '' : anchorId)
      let target = groups.get(key)
      // A result must not create a row for an object outside the selected path.
      if (anchors && !target) continue
      if (!target) {
        target = { ...original, id: anchorId, values: { ...original.values } }
        groups.set(key, target)
      } else {
        for (const [column, cell] of Object.entries(original.values)) if (!target.values[column]?.value && cell.value) target.values[column] = cell
      }
      for (const field of selectedFields) {
        const col = keyFor(view, field), current = target.values[col] ?? { value: '', type: field.type, items: [] }
        const items = current.items ?? []
        let value = lookup(field, original.id)
        if (field.id === anchor.id && value) {
          value = anchorLabels.get(anchorId) ?? 'Связанный раздел не выбран'
        }
        if (!items.some(item => item.id === original.id)) items.push({ id: original.id, value })
        target.values[col] = { value: items.map(item => item.value).join('\n'), type: field.type, items }
      }
    }
  }
  const unlinked = base.unlinked.map(item => ({ ...item }))
  for (const [node, ids] of skipped) {
    const existing = unlinked.find(item => item.node === node)
    if (existing) existing.count += ids.size
    else unlinked.push({ node, count: ids.size })
  }
  return { ...base, rows: [...groups.values()], columns, unlinked }
}

