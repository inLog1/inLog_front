import type { AdminPanelGroup, AdminPanelNode, AdminPanelRowRequest } from '../../../../entities/admin/model/types'

export const relationTarget = (field: AdminPanelGroup) => field.relation_target_id ?? field.demo_relation_target_id
export const editableOriginFields = (fields: AdminPanelGroup[], nodeId: number) => fields.filter(field => field.group === nodeId && !field.structure_element && field.name_en.toLowerCase() !== 'identifier')
export function originRecordData(fields: AdminPanelGroup[], nodeId: number, values: Record<string, string>): AdminPanelRowRequest['data'] {
  return Object.fromEntries(editableOriginFields(fields, nodeId).map(field => [field.name_en, { type: field.type, value: values[String(field.id)] ?? '' }]))
}

/** A batch/billet junction is discovered from schema links, not record labels. */
export function batchBilletJunction(nodes: AdminPanelNode[], fields: AdminPanelGroup[], batchId: number) {
  const billet = nodes.find(node => /^заготовка или слиток$/i.test(node.name_ru))
  if (!billet) return null
  for (const node of nodes) {
    const own = editableOriginFields(fields, node.id)
    const batchLink = own.find(field => relationTarget(field) === batchId)
    const billetLink = own.find(field => relationTarget(field) === billet.id)
    if (batchLink && billetLink && own.every(field => relationTarget(field) != null)) return { node, billet, batchLink, billetLink }
  }
  return null
}

export type OriginDraftRecord = { id: number; nodeId: number; tabId?: number; values: Record<string, string> }
export function parseOriginRecordRef(raw: string): number | null {
  const match = /^@record:(-?[1-9]\d*)$/.exec(raw)
  return match && Number.isSafeInteger(Number(match[1])) ? Number(match[1]) : null
}
export function remapOriginValues(values: Record<string, string>, ids: Record<string, number>): Record<string, string> {
  return Object.fromEntries(Object.entries(values).map(([key, value]) => {
    if (key.startsWith('constructor-record-') || key === 'constructor-root-record') return [key, String(ids[value] ?? value)]
    const ref = key.startsWith('constructor-value-') ? parseOriginRecordRef(value) : null
    return [key, ref != null && ids[String(ref)] ? '@record:' + ids[String(ref)] : value]
  }))
}

/** Only negative draft identities are mutable. Stored records are never included. */
export function removeOriginDraft(drafts: OriginDraftRecord[], id: number, fields: AdminPanelGroup[]): OriginDraftRecord[] {
  if (id >= 0 || !drafts.some(draft => draft.id === id)) return drafts
  const removed = new Set([id])
  for (const draft of drafts) {
    const own = editableOriginFields(fields, draft.nodeId)
    if (own.length >= 2 && own.every(field => relationTarget(field) != null) && Object.values(draft.values).some(value => parseOriginRecordRef(value) === id)) removed.add(draft.id)
  }
  return drafts.filter(draft => !removed.has(draft.id)).map(draft => ({ ...draft, values: Object.fromEntries(Object.entries(draft.values).map(([key, value]) => [key, removed.has(parseOriginRecordRef(value) ?? 0) ? '' : value])) }))
}
