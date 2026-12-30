import { directoryRef, parseDirectoryRef } from '../../../entities/admin/model/constructor-refs'
import type { RegisterSampleInput, Sample } from '../../../entities/sample'
import type { MockConstructorField, MockState } from '../db/types'
import { createRecord } from '../constructor/service'

function storedDraftValue(state: MockState, organizationId: number, field: MockConstructorField, raw: string) {
  if (!field.directoryId || !raw || parseDirectoryRef(raw)) return raw
  const matches = state.directoryEntries.filter(entry => entry.directoryId === field.directoryId && entry.organizationId === organizationId && !entry.archived && Object.values(entry.values).includes(raw))
  return matches.length === 1 ? directoryRef(matches[0].id) : raw
}

/** Build a candidate state only. The caller commits it with the sample and files. */
export function materializeOrigin(state: MockState, token: string | null, organizationId: number, origin: NonNullable<RegisterSampleInput['constructorOrigin']>, sample?: Sample) {
  const fail = () => ({ state, status: 400, body: { code: 'invalid_parent', field: 'field', detail: 'Проверьте новые связанные записи и их связи.' } })
  const drafts = origin.draftRecords ?? []
  if (!Array.isArray(drafts) || drafts.length > 100 || drafts.some(draft => !draft || !Number.isSafeInteger(draft.id) || draft.id >= 0 || !draft.values || typeof draft.values !== 'object' || Object.values(draft.values).some(value => typeof value !== 'string')) || new Set(drafts.map(draft => draft.id)).size !== drafts.length) return { error: fail() }
  const byId = new Map(drafts.map(draft => [draft.id, draft]))
  const ref = (value: string) => /^@record:-[1-9]\d*$/.test(value) ? Number(value.slice(8)) : null
  const ownFields = (nodeId: number, tabId?: number) => state.constructorFields.filter(field => field.organizationId === organizationId && field.nodeId === nodeId && (field.tabId ?? 0) === (tabId ?? 0))
  const reachable = new Set<number>()
  if (origin.recordId < 0) reachable.add(origin.recordId)
  for (const value of Object.values(origin.values ?? {})) { const id = ref(value); if (id != null) reachable.add(id) }
  for (let pass = 0; pass <= drafts.length; pass++) {
    const size = reachable.size
    for (const id of reachable) {
      const draft = byId.get(id)
      if (!draft) return { error: fail() }
      for (const value of Object.values(draft.values)) { const next = ref(value); if (next != null) reachable.add(next) }
    }
    // Fill registration materializes only the verified graph. Extra drafts are rejected.
    if (!origin.fill) {
      // Include composition records pointing back to a selected draft batch.
      for (const draft of drafts) {
        const fields = ownFields(draft.nodeId, draft.tabId).filter(field => field.nameEn.toLowerCase() !== 'identifier')
        if ((origin.fromSchema || fields.length >= 2 && fields.every(field => field.relationTargetNodeId != null)) && fields.some(field => reachable.has(ref(draft.values[String(field.id)] ?? '') ?? 0))) reachable.add(draft.id)
      }
    }
    if (size === reachable.size) break
  }
  if (origin.fill && drafts.some(draft => !reachable.has(draft.id))) return { error: fail() }
  const ids: Record<string, number> = {}
  let candidate = state
  const pending = drafts.filter(draft => reachable.has(draft.id))
  while (pending.length) {
    const index = pending.findIndex(draft => Object.values(draft.values).every(value => { const id = ref(value); return id == null || ids[String(id)] != null }))
    if (index < 0) return { error: fail() }
    const [draft] = pending.splice(index, 1)
    const node = candidate.constructorNodes.find(node => node.id === draft.nodeId && node.organizationId === organizationId)
    if (!node || node.templateKey === 'steel-node-7' && !draft.tabId && (!origin.fromSchema || draft.id !== origin.recordId)) return { error: fail() }
    const data = Object.fromEntries(ownFields(draft.nodeId, draft.tabId).filter(field => field.nameEn.toLowerCase() !== 'identifier' && (draft.values[String(field.id)] ?? '') !== '').map(field => {
      const raw = storedDraftValue(candidate, organizationId, field, draft.values[String(field.id)] ?? '')
      const id = ref(raw)
      return [field.nameEn, { type: field.type, value: id == null ? raw : '@record:' + ids[String(id)] }]
    }))
    if (node.templateKey === 'steel-node-7' && !draft.tabId && node.behaviorProfile === 'steel') {
      for (const [name, label] of [['Тип пробы', 'Патрубок'], ['Вид пробы', 'Первичная']]) {
        const field = ownFields(node.id).find(field => field.nameEn === name)
        if (field && !data[field.nameEn]?.value) {
          const entry = candidate.directoryEntries.find(entry => entry.directoryId === field.directoryId && Object.values(entry.values).includes(label))
          if (entry) data[field.nameEn] = { type: field.type, value: '@directory:' + entry.id }
        }
      }
    }
    const created = createRecord(candidate, token, organizationId, { group: draft.nodeId, structure_element: draft.tabId, data })
    if (created.status !== 201) return { error: { ...created, state } }
    ids[String(draft.id)] = (created.body as { id: number }).id
    candidate = created.state
    if (sample && node.templateKey === 'steel-node-7' && !draft.tabId) {
      const identifier = ownFields(node.id).find(field => field.nameEn === 'Identifier')
      const createdId = ids[String(draft.id)]
      const created = candidate.constructorRecords.find(row => row.id === createdId)
      const assigned = created?.values.find(value => value.fieldId === identifier?.id)?.value
      const numericId = sample.parentId
        ? Number(assigned && /^\d+$/.test(assigned) ? assigned : createdId)
        : Number(sample.code.match(/(\d+)$/)?.[1])
      if (!identifier || !Number.isSafeInteger(numericId) || state.constructorRecords.some(row => row.nodeId === node.id && row.organizationId === organizationId && row.values.some(value => value.fieldId === identifier.id && Number(value.value) === numericId))) return { error: fail() }
      candidate = { ...candidate, constructorRecords: candidate.constructorRecords.map(row => row.id === createdId ? { ...row, values: row.values.map(value => value.fieldId === identifier.id ? { ...value, value: String(numericId) } : value) } : row) }
    }
  }
  return { state: candidate, ids, origin: { ...origin, recordId: ids[String(origin.recordId)] ?? origin.recordId, values: Object.fromEntries(Object.entries(origin.values).map(([key, raw]) => { const id = ref(raw); return [key, id == null ? raw : '@record:' + ids[String(id)]] })), draftRecords: undefined } }
}
