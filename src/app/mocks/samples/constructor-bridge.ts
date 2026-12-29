import { materializeOrigin } from './origin-drafts'
import { validateConstructorFillOrigin } from './constructor-fill'
import { createRecord } from '../constructor/service'
import type { MockState } from '../db/types'
import type { RegisterSampleInput, Sample } from '../../../entities/sample'
import type { FlowResult } from '../auth/flow'

function steelSampleRoot(state: MockState, organizationId: number, nodeId: number) {
  return state.constructorNodes.some(node => node.id === nodeId && node.organizationId === organizationId && node.templateKey === 'steel-node-7')
}

function constructorBindingNumericId(state: MockState, sample: Sample, record: { id: number; nodeId: number; values: Array<{ fieldId: number; value: string }> }): number {
  // Arbitrary constructor records are identified by recordId. Sample codes and Identifier
  // sequences are independent and collide when mixed across parents and subsamples.
  if (!steelSampleRoot(state, sample.organizationId, record.nodeId)) return record.id
  if (!sample.parentId) return Number(sample.code.match(/(\d+)$/)?.[1])
  const identifier = state.constructorFields.find(field => field.organizationId === sample.organizationId && field.nodeId === record.nodeId && field.tabId == null && field.nameEn === 'Identifier')
  const assigned = identifier ? record.values.find(value => value.fieldId === identifier.id)?.value : undefined
  if (assigned && /^\d+$/.test(assigned) && Number.isSafeInteger(Number(assigned))) return Number(assigned)
  return record.id
}

export function registerConstructorSample(state: MockState, token: string | null, sample: Sample, origin: RegisterSampleInput['constructorOrigin']): FlowResult {
  const fillError = validateConstructorFillOrigin(state, token, sample.organizationId, origin)
  if (fillError) return fillError
  if (!origin) return { state, status: 200, body: { sample } }
  const initialOrigin = origin
  const draftSample = origin.fromSchema && origin.draftRecords?.some(draft => draft.id === initialOrigin.recordId && draft.nodeId === initialOrigin.nodeId && !draft.tabId)
  const staged = materializeOrigin(state, token, sample.organizationId, origin, sample)
  if (staged.error) return staged.error
  state = staged.state!
  origin = staged.origin!
  if (initialOrigin.fill) {
    const source = state.constructorRecords.find(record => record.organizationId === sample.organizationId && record.id === origin.recordId && record.nodeId === origin.nodeId)
    if (!source || !origin.values || typeof origin.values !== 'object') return { state, status: 400, body: { code: 'invalid_parent', field: 'field' } }
    const numericId = constructorBindingNumericId(state, sample, source)
    const stored = state.samples?.find(item => item.id === sample.id && item.organizationId === sample.organizationId) ?? sample
    const bound = { ...stored, constructorBinding: { nodeId: source.nodeId, recordId: source.id, numericId } }
    const steel = state.constructorNodes.find(node => node.id === source.nodeId && node.organizationId === sample.organizationId && node.templateKey === 'steel-node-7')
    if (steel) {
      const identifier = state.constructorFields.find(field => field.nodeId === steel.id && field.tabId == null && field.nameEn === 'Identifier')
      if (!identifier || !Number.isSafeInteger(numericId)) return { state, status: 400, body: { code: 'invalid_sample' } }
      if (state.constructorRecords.some(record => record.id !== source.id && record.nodeId === steel.id && record.organizationId === sample.organizationId && record.values.some(value => value.fieldId === identifier.id && Number(value.value) === numericId))) {
        return { state, status: 409, body: { code: 'duplicate_sample' } }
      }
      return { status: 200, state: { ...state, constructorRecords: state.constructorRecords.map(record => record.id === source.id ? { ...record, values: record.values.map(value => value.fieldId === identifier.id ? { ...value, value: String(numericId) } : value) } : record), samples: state.samples?.map(item => item.id === sample.id ? bound : item) }, body: { sample: bound, constructorRecordIds: staged.ids } }
    }
    return { status: 200, state: { ...state, samples: state.samples?.map(item => item.id === sample.id ? bound : item) }, body: { sample: bound, constructorRecordIds: staged.ids } }
  }
  const node = state.constructorNodes.find(node => node.organizationId === sample.organizationId && node.templateKey === 'steel-node-7')
  const source = state.constructorRecords.find(record => record.organizationId === sample.organizationId && record.id === origin.recordId && record.nodeId === origin.nodeId)
  if (sample.parentId && draftSample && source && source.nodeId === initialOrigin.nodeId && origin.values && typeof origin.values === 'object') {
    const numericId = constructorBindingNumericId(state, sample, source)
    if (!Number.isSafeInteger(numericId)) return { state, status: 400, body: { code: 'invalid_sample' } }
    const stored = state.samples?.find(item => item.id === sample.id && item.organizationId === sample.organizationId) ?? sample
    const bound = { ...stored, constructorBinding: { nodeId: source.nodeId, recordId: source.id, numericId } }
    return { status: 200, state: { ...state, samples: state.samples?.map(item => item.id === sample.id ? bound : item) }, body: { sample: bound, constructorRecordIds: staged.ids } }
  }
  if (!node || !source || !origin.values || typeof origin.values !== 'object') return { state, status: 400, body: { code: 'invalid_parent', field: 'field' } }
  if (draftSample && source.nodeId === node.id) {
    const numericId = constructorBindingNumericId(state, sample, source)
    const stored = state.samples?.find(item => item.id === sample.id && item.organizationId === sample.organizationId) ?? sample
    const bound = { ...stored, constructorBinding: { nodeId: node.id, recordId: source.id, numericId } }
    return { status: 200, state: { ...state, samples: state.samples?.map(item => item.id === sample.id ? bound : item) }, body: { sample: bound, constructorRecordIds: staged.ids } }
  }
  const fields = state.constructorFields.filter(field => field.organizationId === sample.organizationId && field.nodeId === node.id && field.tabId == null)
  const data: Record<string, { type: string; value: string }> = {}
  for (const field of fields) {
    if (field.nameEn === 'Identifier') continue
    const value = origin.values[String(field.id)] ?? (source.nodeId === node.id ? source.values.find(value => value.fieldId === field.id)?.value : field.relationTargetNodeId === source.nodeId ? `@record:${source.id}` : undefined)
    if (typeof value === 'string') data[field.nameEn] = { type: field.type, value }
  }
  const created = createRecord(state, token, sample.organizationId, { group: node.id, data })
  if (created.status !== 201) return created
  const recordId = (created.body as { id: number }).id
  const createdRecord = created.state.constructorRecords.find(record => record.id === recordId)
  const numericId = createdRecord ? constructorBindingNumericId(created.state, sample, createdRecord) : Number(sample.code.match(/(\d+)$/)?.[1])
  const identifier = fields.find(field => field.nameEn === 'Identifier')
  if (!identifier || !Number.isSafeInteger(numericId)) return { state, status: 400, body: { code: 'invalid_sample' } }
  if (state.constructorRecords.some(record => record.nodeId === node.id && record.organizationId === sample.organizationId && record.values.some(value => value.fieldId === identifier.id && Number(value.value) === numericId))) return { state, status: 409, body: { code: 'duplicate_sample' } }
  const stored = created.state.samples?.find(item => item.id === sample.id && item.organizationId === sample.organizationId) ?? sample
  const bound = { ...stored, constructorBinding: { nodeId: node.id, recordId, numericId } }
  return { status: 200, state: { ...created.state, constructorRecords: created.state.constructorRecords.map(record => record.id === recordId ? { ...record, values: record.values.map(value => value.fieldId === identifier.id ? { ...value, value: String(numericId) } : value) } : record), samples: created.state.samples?.map(item => item.id === sample.id ? bound : item) }, body: { sample: bound, constructorRecordIds: staged.ids } }
}
