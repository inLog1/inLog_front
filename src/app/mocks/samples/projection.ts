import type { MockState } from '../db/types'
import type { Sample } from '../../../entities/sample/model/types'
import type { AdminPanelGroup, AdminPanelNode } from '../../../entities/admin/model/types'
import { listNodes, listFields, listRecordOptions } from '../constructor/service'
import { synchronizeConstructorValues, type ConstructorSyncRecord } from '../../../entities/sample/model/constructor-sync'
import { registryConfig } from './registry-settings'
export function sampleProjection(state: MockState, token: string | null, organizationId: number, samples: Sample[]): Sample[] {
  if (!samples.some(sample => sample.constructorBinding)) return samples
  const nodes = listNodes(state, token, organizationId)
  const fields = listFields(state, token, organizationId, {})
  if (nodes.status !== 200 || fields.status !== 200) return samples
  const nodeRows = nodes.body as AdminPanelNode[]
  const recordRows: Record<number, ConstructorSyncRecord[]> = {}
  for (const node of nodeRows) {
    const result = listRecordOptions(state, token, organizationId, node.id, null)
    if (result.status !== 200) return samples
    recordRows[node.id] = result.body as ConstructorSyncRecord[]
  }
  const directories = Object.fromEntries(state.directoryEntries.filter(entry => entry.organizationId === organizationId && !entry.archived).map(entry => [entry.id, Object.values(entry.values).filter(Boolean).join(' · ')]))
  const config = registryConfig(state, organizationId)
  return samples.map(sample => {
    const binding = sample.constructorBinding
    if (!binding) return sample
    const initial = {...sample.customValues, ...Object.fromEntries(config.fields.filter(f => f.constructorFieldId).map(f => [f.id, ''])), 'constructor-root-node': String(binding.nodeId), 'constructor-root-record': String(binding.recordId), ['constructor-record-'+binding.nodeId]: String(binding.recordId)}
    const values = synchronizeConstructorValues(initial, config.fields, {nodes:nodeRows,fields:fields.body as AdminPanelGroup[],records:recordRows,directories})
    const patch = Object.fromEntries(['field','well','formation','material'].flatMap(key => values['constructor-origin-'+key] !== undefined ? [[key, values['constructor-origin-'+key]]] : []))
    return {...sample, ...patch, customValues:values}
  })
}
