import type { AdminPanelGroup, AdminPanelNode } from '../../admin/model/types'
import { parseDirectoryRef, parseRecordRef } from '../../admin/model/constructor-refs'
import type { SampleRegistryField } from './registry-config'

export type ConstructorSyncRecord = { id: number; label: string; tabId: number | null; values: Record<string, string> }
export type ConstructorSyncData = { nodes: AdminPanelNode[]; fields: AdminPanelGroup[]; records: Record<number, ConstructorSyncRecord[]>; directories: Record<string, string> }

export function synchronizeConstructorValues(previous: Record<string, string>, configured: SampleRegistryField[], data: ConstructorSyncData): Record<string, string> {
  const saved = Object.entries(previous).filter(([key]) => key.startsWith('constructor-record-'))
  if (!saved.length) return previous
  const savedIds = saved.map(([key, value]) => ({ group: Number(key.slice('constructor-record-'.length)), id: Number(value) }))
  const sampleNode = data.nodes.find(node => /^проба$/i.test(node.name_ru) && savedIds.some(ref => ref.group === node.id))
  const root = previous['constructor-root-node']
    ? { group: Number(previous['constructor-root-node']), id: Number(previous['constructor-root-record']) }
    : savedIds.find(ref => ref.group === sampleNode?.id) ?? savedIds.find(ref => !savedIds.some(other => {
      const row = data.records[other.group]?.find(row => row.id === other.id)
      return other.group !== ref.group && Object.values(row?.values ?? {}).some(value => parseRecordRef(value) === ref.id)
    })) ?? savedIds[0]
  const linked = new Map<number, ConstructorSyncRecord>()
  function visit(group: number, id: number) {
    if (linked.has(group)) return
    const row = data.records[group]?.find(row => row.id === id)
    if (!row) return
    linked.set(group, row)
    for (const field of data.fields.filter(field => field.group === group)) {
      const raw = row.values[String(field.id)] ?? ''
      const target = field.relation_target_id ?? field.demo_relation_target_id
      const ref = parseRecordRef(raw) ?? (target && /^\d+$/.test(raw) ? Number(raw) : null)
      if (ref == null) continue
      const nextGroup = target ?? data.nodes.find(node => data.records[node.id]?.some(row => row.id === ref))?.id
      if (nextGroup != null) visit(nextGroup, ref)
    }
  }
  visit(root.group, root.id)
  const descendantOfRoot = (nodeId: number) => {
    const seen = new Set<number>()
    let node = data.nodes.find(node => node.id === nodeId)
    while (node && !seen.has(node.id)) {
      if (node.id === root.group) return true
      seen.add(node.id)
      node = data.nodes.find(parent => parent.id === node!.parent)
    }
    return false
  }
  for (let pass = 0; pass < savedIds.length; pass++) for (const ref of savedIds) {
    if (linked.has(ref.group) || !linked.size || !descendantOfRoot(ref.group)) continue
    const row = data.records[ref.group]?.find(row => row.id === ref.id && row.tabId == null)
    if (row && Object.values(row.values).some(value => [...linked.values()].some(parent => parent.id === parseRecordRef(value)))) visit(ref.group, ref.id)
  }
  // Junction rows connect the batch to its billet in the reverse direction.
  // Only a unique, consistent junction is safe for a scalar card field.
  for (let pass = 0; pass < data.nodes.length; pass++) {
    const size = linked.size
    for (const node of data.nodes) {
      if (linked.has(node.id)) continue
      const own = data.fields.filter(field => field.group === node.id && !field.structure_element && field.name_en.toLowerCase() !== 'identifier')
      if (own.length < 2 || !own.every(field => field.relation_target_id ?? field.demo_relation_target_id)) continue
      const known = own.filter(field => linked.has((field.relation_target_id ?? field.demo_relation_target_id)!))
      if (!known.length) continue
      const matches = (data.records[node.id] ?? []).filter(row => row.tabId == null && known.every(field => parseRecordRef(row.values[String(field.id)] ?? '') === linked.get((field.relation_target_id ?? field.demo_relation_target_id)!)?.id))
      if (matches.length === 1) visit(node.id, matches[0].id)
    }
    if (linked.size === size) break
  }
  const display = (raw: string) => {
    const directory = parseDirectoryRef(raw)
    if (directory) return data.directories[directory] ?? 'Значение справочника недоступно'
    const ref = parseRecordRef(raw)
    return ref == null ? raw : Object.values(data.records).flat().find(row => row.id === ref)?.label ?? 'Связанная запись удалена'
  }
  const next: Record<string, string> = { ...previous, 'constructor-root-node': String(root.group), 'constructor-root-record': String(root.id) }
  for (const [key] of saved) delete next[key]
  for (const [group, row] of linked) next[`constructor-record-${group}`] = String(row.id)
  // Keep the root identity even when it was deleted so later refreshes cannot attach another record.
  next[`constructor-record-${root.group}`] = String(root.id)
  for (const field of configured.filter(field => field.constructorFieldId && field.constructorNodeId && field.id in previous)) {
    const source = data.fields.find(source => source.id === field.constructorFieldId)
    next[`constructor-value-${field.constructorFieldId}`] = source ? linked.get(field.constructorNodeId!)?.values[String(source.id)] ?? '' : ''
    let row = linked.get(field.constructorNodeId!)
    if (field.constructorTabId) {
      const reaches = (record: ConstructorSyncRecord, visited = new Set<number>()): boolean => {
        if (visited.has(record.id)) return false
        if ([...linked.values()].some(link => link.id === record.id)) return true
        visited.add(record.id)
        return Object.values(record.values).some(raw => {
          const id = parseRecordRef(raw)
          const target = id == null ? undefined : Object.values(data.records).flat().find(record => record.id === id)
          return target ? reaches(target, visited) : false
        })
      }
      const matches = (data.records[field.constructorNodeId!] ?? []).filter(record => record.tabId === field.constructorTabId && reaches(record))
      row = matches.length === 1 ? matches[0] : undefined
    }
    next['constructor-value-' + field.constructorFieldId] = source ? row?.values[String(source.id)] ?? '' : ''
    next[field.id] = !source || !row ? 'Связанная запись или поле удалены' : display(row.values[String(source.id)] ?? '')
  }
  const plant = data.nodes.find(node => /завод|заказчик/i.test(node.name_ru) && linked.has(node.id))
  const product = data.nodes.find(node => node.name_ru === 'Изделие / заготовка' && linked.has(node.id)) ?? data.nodes.find(node => /труб|изделие|заготовка/i.test(node.name_ru) && linked.has(node.id))
  const material = data.fields.find(field => linked.has(field.group) && /марка.*стал|материал/i.test(field.name_ru) && !field.relation_target_id && !field.demo_relation_target_id)
  next['constructor-origin-field'] = plant ? linked.get(plant.id)!.label : linked.size ? 'Трубное производство' : 'Связанная запись удалена'
  next['constructor-origin-well'] = product ? linked.get(product.id)!.label : linked.get(root.group)?.label ?? 'Связанная запись удалена'
  next['constructor-origin-formation'] = material ? display(linked.get(material.group)?.values[String(material.id)] ?? '') : ''
  next['constructor-origin-material'] = next['constructor-origin-formation']
  return next
}
