import { parseRecordRef } from '../../../entities/admin/model/constructor-refs'
import {
  constructorFillConflictsWithRegistration,
  constructorFillDraftIds,
  constructorFillFields,
  constructorFillRootNodeId,
  constructorFillRootProblem,
  constructorFillSlots,
  describeConstructorRead,
  type ConstructorReadSchema,
} from '../../../entities/sample'
import type { RegisterSampleInput, Sample } from '../../../entities/sample'
import type { FlowResult } from '../auth/flow'
import { listFields, listNodes, listRecordOptions } from '../constructor/service'
import type { MockConstructorRecord, MockState } from '../db/types'
import { constructorFillRequired, validateConstructorFillOrigin } from './constructor-fill'
import { registryConfig } from './registry-settings'

const originRef = (value: string) => {
  const match = /^@record:(-?[1-9]\d*)$/.exec(value)
  return match && Number.isSafeInteger(Number(match[1])) ? Number(match[1]) : parseRecordRef(value)
}

function fail(state: MockState, status: number, code: string, extra?: Record<string, unknown>): FlowResult {
  return { state, status, body: { code, ...extra } }
}

function schemaOf(state: MockState, token: string | null, organizationId: number): ConstructorReadSchema | undefined {
  const nodes = listNodes(state, token, organizationId)
  const fields = listFields(state, token, organizationId, {})
  return nodes.status === 200 && fields.status === 200
    ? { nodes: nodes.body as ConstructorReadSchema['nodes'], fields: fields.body as ConstructorReadSchema['fields'] }
    : undefined
}

function identifierFieldIds(state: MockState, organizationId: number, nodeId: number): Set<number> {
  return new Set(state.constructorFields
    .filter(field => field.organizationId === organizationId && field.nodeId === nodeId && field.tabId == null && field.nameEn.toLowerCase() === 'identifier')
    .map(field => field.id))
}

function copiedRootValues(state: MockState, organizationId: number, record: MockConstructorRecord, overlay?: Record<string, string>): Record<string, string> {
  const skip = identifierFieldIds(state, organizationId, record.nodeId)
  const values = Object.fromEntries(record.values.filter(value => !skip.has(value.fieldId) && value.value).map(value => [String(value.fieldId), value.value]))
  if (!overlay) return values
  for (const [key, value] of Object.entries(overlay)) {
    if (skip.has(Number(key))) continue
    if (typeof value === 'string') values[key] = value
  }
  return values
}

function productionIds(origin: NonNullable<RegisterSampleInput['constructorOrigin']>): number[] {
  const ids = new Set<number>()
  if (origin.recordId > 0) ids.add(origin.recordId)
  for (const value of Object.values(origin.values ?? {})) {
    const id = originRef(value)
    if (id != null && id > 0) ids.add(id)
  }
  for (const draft of origin.draftRecords ?? []) {
    for (const value of Object.values(draft.values)) {
      const id = originRef(value)
      if (id != null && id > 0) ids.add(id)
    }
  }
  for (const id of Object.values(origin.fillSelection ?? {})) {
    if (id > 0) ids.add(id)
  }
  return [...ids]
}

function inheritedFillOrigin(
  state: MockState,
  token: string | null,
  organizationId: number,
  parent: Sample,
  parentRecord: MockConstructorRecord,
  clientOrigin: RegisterSampleInput['constructorOrigin'],
): { origin: NonNullable<RegisterSampleInput['constructorOrigin']> } | { error: FlowResult } {
  const config = registryConfig(state, organizationId)
  if (constructorFillConflictsWithRegistration(config)) {
    return { error: fail(state, 400, 'invalid_parent', { field: 'field', detail: 'Старый режим регистрации конструктора и заполнение связанных записей нельзя использовать вместе.' }) }
  }
  const schema = schemaOf(state, token, organizationId)
  if (!schema) return { error: fail(state, 403, 'forbidden', { detail: 'Недостаточно прав для чтения конструктора БД.' }) }
  const sampleBindingNodeIds = (state.samples ?? []).flatMap(sample => sample.organizationId === organizationId && sample.constructorBinding ? [sample.constructorBinding.nodeId] : [])
  const rootProblem = constructorFillRootProblem(config, schema, sampleBindingNodeIds)
  if (rootProblem === 'ambiguous') return { error: fail(state, 400, 'invalid_parent', { field: 'field', detail: 'Поля конструктора используют разные корневые сущности.' }) }
  if (rootProblem === 'mismatch') return { error: fail(state, 400, 'invalid_parent', { field: 'field', detail: 'Корневая сущность пробы не совпадает с сохранёнными связями или сущностью пробы.' }) }
  if (rootProblem === 'missing') return { error: fail(state, 400, 'invalid_parent', { field: 'field', detail: 'Корневая сущность пробы недоступна в конструкторе БД.' }) }
  const configuredRoot = constructorFillRootNodeId(config, schema, sampleBindingNodeIds)
  if (!configuredRoot || configuredRoot !== parent.constructorBinding!.nodeId) {
    return { error: fail(state, 400, 'invalid_parent', { field: 'field', detail: 'Корневая сущность пробы не совпадает с настройками реестра.' }) }
  }
  for (const field of constructorFillFields(config)) {
    if (!describeConstructorRead(schema, field.constructorRead!)) {
      return { error: fail(state, 400, 'invalid_parent', { field: 'field', detail: 'Путь связанного поля больше недействителен.' }) }
    }
  }
  const slots = constructorFillSlots(schema, config)
  const root = slots.find(slot => slot.depth === 0)
  if (!root) return { error: fail(state, 400, 'invalid_parent', { field: 'field', detail: 'Не удалось определить корневую сущность пробы по сохранённым связям конструктора.' }) }
  const recordsByNode = new Map<number, MockConstructorRecord[]>()
  const load = (nodeId: number) => {
    if (!recordsByNode.has(nodeId)) {
      const listed = listRecordOptions(state, token, organizationId, nodeId, null)
      if (listed.status !== 200) return listed
      recordsByNode.set(nodeId, state.constructorRecords.filter(record => record.organizationId === organizationId && record.nodeId === nodeId))
    }
    return undefined
  }
  const rootLoad = load(root.nodeId)
  if (rootLoad) return { error: fail(state, rootLoad.status, (rootLoad.body as { code?: string }).code ?? 'forbidden', { detail: 'Недостаточно прав для чтения записей конструктора БД.' }) }
  const drafts = constructorFillDraftIds(slots)
  const ids = new Map<string, number>([[root.key, drafts[root.key]]])
  const fillSelection: Record<string, number> = {}
  for (const slot of slots) {
    if (slot.depth === 0) continue
    let current: MockConstructorRecord | undefined = parentRecord
    for (const step of slot.steps) {
      const listed = load(step.targetNodeId)
      if (listed) return { error: fail(state, listed.status, (listed.body as { code?: string }).code ?? 'forbidden', { detail: 'Недостаточно прав для чтения записей конструктора БД.' }) }
      const nextId = originRef(current?.values.find(value => value.fieldId === step.fieldId)?.value ?? '')
      current = nextId == null ? undefined : (recordsByNode.get(step.targetNodeId) ?? []).find(record => record.id === nextId && (record.tabId ?? null) === step.targetTabId)
    }
    if (!current) return { error: fail(state, 400, 'invalid_parent', { field: 'field', detail: 'Связанная запись родителя недоступна в текущей организации.' }) }
    ids.set(slot.key, current.id)
    fillSelection[slot.key] = current.id
  }
  const overlay = clientOrigin?.draftRecords?.find(draft => draft.nodeId === root.nodeId && !draft.tabId)?.values
    ?? (clientOrigin && clientOrigin.recordId < 0 ? clientOrigin.values : undefined)
  const rootValues = copiedRootValues(state, organizationId, parentRecord, overlay)
  for (const link of root.links) rootValues[String(link.fieldId)] = '@record:' + ids.get(link.targetKey)
  const origin = {
    nodeId: root.nodeId,
    recordId: drafts[root.key],
    values: rootValues,
    draftRecords: [{ id: drafts[root.key], nodeId: root.nodeId, values: rootValues }],
    fromSchema: true as const,
    fill: true as const,
    fillSelection,
  }
  if (clientOrigin) {
    if (clientOrigin.nodeId !== origin.nodeId || clientOrigin.recordId >= 0) {
      return { error: fail(state, 400, 'invalid_parent', { field: 'field', detail: 'Корневая сущность пробы не совпадает с настройками реестра.' }) }
    }
    const inherited = new Set(Object.values(fillSelection))
    if (productionIds(clientOrigin).some(id => !inherited.has(id) && id !== parent.constructorBinding!.recordId)) {
      return { error: fail(state, 400, 'invalid_parent', { field: 'field', detail: 'Выбраны несвязанные записи.' }) }
    }
    if (clientOrigin.fillSelection) {
      for (const [key, id] of Object.entries(clientOrigin.fillSelection)) {
        if (fillSelection[key] !== id) return { error: fail(state, 400, 'invalid_parent', { field: 'field', detail: 'Выбраны несвязанные записи.' }) }
      }
    }
    if ((clientOrigin.draftRecords ?? []).some(draft => draft.nodeId !== root.nodeId || draft.tabId)) {
      return { error: fail(state, 400, 'invalid_parent', { field: 'field', detail: 'Лишние черновики связанных записей отклонены.' }) }
    }
  }
  const fillError = validateConstructorFillOrigin(state, token, organizationId, origin)
  if (fillError) return { error: fillError }
  return { origin }
}

function inheritedBoundOrigin(
  state: MockState,
  token: string | null,
  organizationId: number,
  parentRecord: MockConstructorRecord,
  clientOrigin: RegisterSampleInput['constructorOrigin'],
): { origin: NonNullable<RegisterSampleInput['constructorOrigin']> } | { error: FlowResult } {
  const listed = listRecordOptions(state, token, organizationId, parentRecord.nodeId, parentRecord.tabId)
  if (listed.status !== 200) return { error: fail(state, listed.status, (listed.body as { code?: string }).code ?? 'forbidden', { detail: 'Недостаточно прав для чтения записей конструктора БД.' }) }
  const overlay = clientOrigin?.draftRecords?.find(draft => draft.nodeId === parentRecord.nodeId && !draft.tabId)?.values
    ?? (clientOrigin && clientOrigin.recordId < 0 ? clientOrigin.values : undefined)
  const values = copiedRootValues(state, organizationId, parentRecord, overlay)
  for (const value of parentRecord.values) {
    if (originRef(value.value) != null) values[String(value.fieldId)] = value.value
  }
  if (clientOrigin) {
    if (clientOrigin.nodeId !== parentRecord.nodeId || clientOrigin.recordId >= 0) {
      return { error: fail(state, 400, 'invalid_parent', { field: 'field', detail: 'Корневая сущность пробы не совпадает с настройками реестра.' }) }
    }
    const inherited = new Set(parentRecord.values.flatMap(value => {
      const id = originRef(value.value)
      return id != null && id > 0 ? [id] : []
    }))
    if (productionIds(clientOrigin).some(id => !inherited.has(id) && id !== parentRecord.id)) {
      return { error: fail(state, 400, 'invalid_parent', { field: 'field', detail: 'Выбраны несвязанные записи.' }) }
    }
  }
  return {
    origin: {
      nodeId: parentRecord.nodeId,
      recordId: -1,
      values,
      draftRecords: [{ id: -1, nodeId: parentRecord.nodeId, values }],
      fromSchema: true,
    },
  }
}

/** Builds a new root origin for a bound parent. Production records stay the parent IDs. */
export function resolveSubsampleConstructorOrigin(
  state: MockState,
  token: string | null,
  organizationId: number,
  parent: Sample,
  clientOrigin: RegisterSampleInput['constructorOrigin'],
): { origin?: NonNullable<RegisterSampleInput['constructorOrigin']>; error?: FlowResult } {
  if (!parent.constructorBinding) {
    if (clientOrigin) return { error: fail(state, 400, 'invalid_parent', { field: 'field', detail: 'Подпроба без связи родителя с конструктором БД не получает фиктивную привязку.' }) }
    return {}
  }
  const binding = parent.constructorBinding
  const parentRecord = state.constructorRecords.find(record => record.organizationId === organizationId && record.id === binding.recordId && record.nodeId === binding.nodeId && record.tabId == null)
  if (!parentRecord) return { error: fail(state, 400, 'invalid_parent', { field: 'field', detail: 'Корневая запись родительской пробы недоступна в конструкторе БД.' }) }
  if (constructorFillRequired(state, organizationId)) return inheritedFillOrigin(state, token, organizationId, parent, parentRecord, clientOrigin)
  return inheritedBoundOrigin(state, token, organizationId, parentRecord, clientOrigin)
}
