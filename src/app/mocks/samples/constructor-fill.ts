import { parseRecordRef } from '../../../entities/admin/model/constructor-refs'
import {
  constructorFillConflictsWithRegistration,
  constructorFillFields,
  constructorFillRootNodeId,
  constructorFillRootProblem,
  constructorFillSlots,
  describeConstructorRead,
  type ConstructorReadSchema,
} from '../../../entities/sample'
import type { RegisterSampleInput } from '../../../entities/sample'
import { listFields, listNodes, listRecordOptions } from '../constructor/service'
import type { MockState } from '../db/types'
import type { FlowResult } from '../auth/flow'
import { registryConfig } from './registry-settings'

const originRef = (value: string) => {
  const match = /^@record:(-?[1-9]\d*)$/.exec(value)
  return match && Number.isSafeInteger(Number(match[1])) ? Number(match[1]) : parseRecordRef(value)
}

function schemaOf(state: MockState, token: string | null, organizationId: number): ConstructorReadSchema | undefined {
  const nodes = listNodes(state, token, organizationId)
  const fields = listFields(state, token, organizationId, {})
  return nodes.status === 200 && fields.status === 200
    ? { nodes: nodes.body as ConstructorReadSchema['nodes'], fields: fields.body as ConstructorReadSchema['fields'] }
    : undefined
}

function fail(state: MockState, status: number, code: string, extra?: Record<string, unknown>): FlowResult {
  return { state, status, body: { code, ...extra } }
}

type Resolved = { id: number; nodeId: number; tabId: number | null; values: Record<string, string>; created: boolean }

export function constructorFillRequired(state: MockState, organizationId: number): boolean {
  return constructorFillFields(registryConfig(state, organizationId)).length > 0
}

/** Rebuilds the fill graph from the current registry and constructor. Client IDs and paths are not trusted. */
export function validateConstructorFillOrigin(
  state: MockState,
  token: string | null,
  organizationId: number,
  origin: NonNullable<RegisterSampleInput['constructorOrigin']> | undefined,
  options?: { deferRootAttributes?: boolean },
): FlowResult | undefined {
  const config = registryConfig(state, organizationId)
  const fillFields = constructorFillFields(config)
  if (!fillFields.length) return origin?.fill ? fail(state, 400, 'invalid_parent', { field: 'field', detail: 'Заполнение связанных записей не настроено.' }) : undefined
  if (constructorFillConflictsWithRegistration(config)) {
    return fail(state, 400, 'invalid_parent', { field: 'field', detail: 'Старый режим регистрации конструктора и заполнение связанных записей нельзя использовать вместе.' })
  }
  if (!origin) return fail(state, 400, 'invalid_parent', { field: 'field', detail: 'Заполните связанные записи конструктора БД.' })
  if (!origin.fill) return fail(state, 400, 'invalid_parent', { field: 'field', detail: 'Заполните связанные записи конструктора БД.' })
  const schema = schemaOf(state, token, organizationId)
  if (!schema) return fail(state, 403, 'forbidden', { detail: 'Недостаточно прав для чтения конструктора БД.' })
  const sampleBindingNodeIds = (state.samples ?? []).flatMap(sample => sample.organizationId === organizationId && sample.constructorBinding ? [sample.constructorBinding.nodeId] : [])
  const rootProblem = constructorFillRootProblem(config, schema, sampleBindingNodeIds)
  if (rootProblem === 'ambiguous') {
    return fail(state, 400, 'invalid_parent', { field: 'field', detail: 'Поля конструктора используют разные корневые сущности.' })
  }
  if (rootProblem === 'mismatch') {
    return fail(state, 400, 'invalid_parent', { field: 'field', detail: 'Корневая сущность пробы не совпадает с сохранёнными связями или сущностью пробы.' })
  }
  if (rootProblem === 'missing') {
    return fail(state, 400, 'invalid_parent', { field: 'field', detail: 'Корневая сущность пробы недоступна в конструкторе БД.' })
  }
  const configuredRoot = constructorFillRootNodeId(config, schema, sampleBindingNodeIds)
  if (!configuredRoot) {
    return fail(state, 400, 'invalid_parent', { field: 'field', detail: 'Не удалось определить корневую сущность пробы по сохранённым связям конструктора.' })
  }
  const slots = constructorFillSlots(schema, config)
  const root = slots.find(slot => slot.depth === 0)
  if (!root || origin.nodeId !== root.nodeId || origin.nodeId !== configuredRoot || origin.recordId >= 0) {
    return fail(state, 400, 'invalid_parent', { field: 'field', detail: 'Корневая сущность пробы не совпадает с настройками реестра.' })
  }
  for (const field of fillFields) {
    if (!describeConstructorRead(schema, field.constructorRead!)) {
      return fail(state, 400, 'invalid_parent', { field: 'field', detail: 'Путь связанного поля больше недействителен.' })
    }
  }
  const drafts = origin.draftRecords ?? []
  if (drafts.some(draft => !state.constructorNodes.some(node => node.id === draft.nodeId && node.organizationId === organizationId))) {
    return fail(state, 400, 'invalid_parent', { field: 'field', detail: 'Связанная сущность недоступна в текущей организации.' })
  }
  const recordsByNode = new Map<number, Array<{ id: number; tabId: number | null; values: Record<string, string> }>>()
  const loadRecords = (nodeId: number, tabId: number | null) => {
    if (!recordsByNode.has(nodeId)) {
      const listed = listRecordOptions(state, token, organizationId, nodeId, tabId)
      if (listed.status !== 200) return listed
      recordsByNode.set(nodeId, listed.body as Array<{ id: number; tabId: number | null; values: Record<string, string> }>)
    }
    return undefined
  }
  const resolved = new Map<string, Resolved>()
  const resolveSlot = (slotKey: string, recordId: number): FlowResult | Resolved => {
    const slot = slots.find(item => item.key === slotKey)
    if (!slot) return fail(state, 400, 'invalid_parent', { field: 'field' })
    if (recordId < 0) {
      const draft = drafts.find(item => item.id === recordId)
      if (!draft || draft.nodeId !== slot.nodeId || (draft.tabId ?? null) !== slot.tabId) {
        return fail(state, 400, 'invalid_parent', { field: 'field', detail: 'Черновик связанной записи не соответствует пути.' })
      }
      const deferRoot = Boolean(options?.deferRootAttributes && slot.depth === 0)
      const needed = deferRoot ? [] : [...slot.attributes.map(item => item.fieldId), ...slot.extraFieldIds]
      if (needed.some(id => !(draft.values[String(id)] ?? '').trim())) {
        return fail(state, 400, 'invalid_sample', { field: 'field', detail: 'Заполните обязательные атрибуты новой связанной записи.' })
      }
      return { id: draft.id, nodeId: slot.nodeId, tabId: slot.tabId, values: draft.values, created: true }
    }
    const listed = loadRecords(slot.nodeId, slot.tabId)
    if (listed) return fail(state, listed.status, (listed.body as { code?: string }).code ?? 'forbidden', { detail: 'Недостаточно прав для чтения записей конструктора БД.' })
    const row = (recordsByNode.get(slot.nodeId) ?? []).find(item => item.id === recordId && item.tabId === slot.tabId)
    const stored = state.constructorRecords.find(record => record.id === recordId && record.organizationId === organizationId && record.nodeId === slot.nodeId && (record.tabId ?? null) === slot.tabId)
    if (!row || !stored) return fail(state, 400, 'invalid_parent', { field: 'field', detail: 'Связанная запись недоступна в текущей организации.' })
    return { id: row.id, nodeId: slot.nodeId, tabId: slot.tabId, values: row.values, created: false }
  }

  const rootResolved = resolveSlot(root.key, origin.recordId)
  if ('status' in rootResolved) return rootResolved
  resolved.set(root.key, rootResolved)
  const queue = [root]
  while (queue.length) {
    const slot = queue.shift()!
    const current = resolved.get(slot.key)!
    if (slot.depth === 0 && !current.created) return fail(state, 400, 'invalid_parent', { field: 'field' })
    for (const link of slot.links) {
      const targetId = originRef(current.values[String(link.fieldId)] ?? '')
      if (targetId == null) return fail(state, 400, 'invalid_parent', { field: 'field', detail: 'Заполните связи выбранной цепочки.' })
      const target = resolveSlot(link.targetKey, targetId)
      if ('status' in target) return target
      const previous = resolved.get(link.targetKey)
      if (previous && previous.id !== target.id) {
        return fail(state, 400, 'invalid_parent', { field: 'field', detail: 'Поля одного пути должны использовать одну связанную запись.' })
      }
      resolved.set(link.targetKey, target)
      const next = slots.find(item => item.key === link.targetKey)
      if (next && !queue.includes(next)) queue.push(next)
    }
    if (!current.created) {
      for (const link of slot.links) {
        const storedParent = originRef(current.values[String(link.fieldId)] ?? '')
        if (storedParent !== resolved.get(link.targetKey)?.id) {
          return fail(state, 400, 'invalid_parent', { field: 'field', detail: 'Выбраны несвязанные записи.' })
        }
      }
    }
  }
  if (slots.some(slot => !resolved.has(slot.key))) {
    return fail(state, 400, 'invalid_parent', { field: 'field', detail: 'Цепочка связанных записей заполнена не полностью.' })
  }
  const usedDraftIds = new Set([...resolved.values()].filter(item => item.created).map(item => item.id))
  if (drafts.some(draft => !usedDraftIds.has(draft.id)) || usedDraftIds.size !== drafts.length) {
    return fail(state, 400, 'invalid_parent', { field: 'field', detail: 'Лишние черновики связанных записей отклонены.' })
  }
  if (origin.fillSelection) {
    if (typeof origin.fillSelection !== 'object' || Array.isArray(origin.fillSelection)) return fail(state, 400, 'invalid_parent', { field: 'field' })
    for (const [key, id] of Object.entries(origin.fillSelection)) {
      if (!Number.isSafeInteger(id) || id <= 0 || resolved.get(key)?.id !== id) {
        return fail(state, 400, 'invalid_parent', { field: 'field', detail: 'Выбраны несвязанные записи.' })
      }
    }
  }
  return undefined
}
