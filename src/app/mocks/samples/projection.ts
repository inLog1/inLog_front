import type { MockState } from '../db/types'
import type { Sample } from '../../../entities/sample/model/types'
import type { AdminPanelGroup, AdminPanelNode } from '../../../entities/admin/model/types'
import { listNodes, listFields, listRecordOptions } from '../constructor/service'
import { synchronizeConstructorValues, type ConstructorSyncRecord } from '../../../entities/sample/model/constructor-sync'
import { resolveConstructorReadValues } from '../../../entities/sample'
import { readDirectory } from '../personnel/directories'
import type { DirectoryDetailResponse } from '../../../entities/personnel/model/personnelApi'
import { registryConfig } from './registry-settings'
import { projectSampleListLabels } from './sample-list-directories'

function steelSampleRoot(state: MockState, organizationId: number, nodeId: number) {
  return state.constructorNodes.some(node => node.id === nodeId && node.organizationId === organizationId && node.templateKey === 'steel-node-7')
}

function projectConstructorBinding(state: MockState, sample: Sample): Sample {
  const binding = sample.constructorBinding
  if (!binding || steelSampleRoot(state, sample.organizationId, binding.nodeId) || binding.numericId === binding.recordId) return sample
  return { ...sample, constructorBinding: { nodeId: binding.nodeId, recordId: binding.recordId, numericId: binding.recordId } }
}

export function sampleProjection(state: MockState, token: string | null, organizationId: number, samples: Sample[]): Sample[] {
  const boundSamples = samples.map(sample => projectConstructorBinding(state, sample))
  const config = registryConfig(state, organizationId)
  const readFields = config.fields.filter(field => field.constructorRead)
  const withoutReadValues = (sample: Sample): Sample => projectSampleListLabels(state, !readFields.length ? sample : ({
    ...sample,
    customValues: { ...sample.customValues, ...Object.fromEntries(readFields.map(field => [field.id, ''])) },
  }))
  if (!boundSamples.some(sample => sample.constructorBinding)) return boundSamples.map(withoutReadValues)
  const nodes = listNodes(state, token, organizationId)
  const fields = listFields(state, token, organizationId, {})
  if (nodes.status !== 200 || fields.status !== 200) return boundSamples.map(withoutReadValues)
  const nodeRows = nodes.body as AdminPanelNode[]
  const recordRows: Record<number, ConstructorSyncRecord[]> = {}
  for (const node of nodeRows) {
    const result = listRecordOptions(state, token, organizationId, node.id, null)
    if (result.status !== 200) return boundSamples.map(withoutReadValues)
    recordRows[node.id] = result.body as ConstructorSyncRecord[]
  }
  const directories = Object.fromEntries(state.directoryEntries.filter(entry => entry.organizationId === organizationId && !entry.archived).map(entry => [entry.id, Object.values(entry.values).filter(Boolean).join(' · ')]))
  const readDirectories = new Map<string, Map<string, string>>()
  function directoryLabel(directoryId: string, entryId: string) {
    if (!readDirectories.has(directoryId)) {
      const response = readDirectory(state, token, organizationId, directoryId)
      const records = response.status === 200 ? (response.body as DirectoryDetailResponse).records : []
      readDirectories.set(directoryId, new Map(records.map(row => [row.id, row.label])))
    }
    return readDirectories.get(directoryId)?.get(entryId)
  }
  return boundSamples.map(sample => {
    const binding = sample.constructorBinding
    if (!binding) return withoutReadValues(sample)
    const initial = {...sample.customValues, ...Object.fromEntries(config.fields.filter(f => f.constructorFieldId).map(f => [f.id, ''])), 'constructor-root-node': String(binding.nodeId), 'constructor-root-record': String(binding.recordId), ['constructor-record-'+binding.nodeId]: String(binding.recordId)}
    const values = synchronizeConstructorValues(initial, config.fields, {nodes:nodeRows,fields:fields.body as AdminPanelGroup[],records:recordRows,directories})
    const patch = Object.fromEntries(['field','well','formation','material'].flatMap(key => values['constructor-origin-'+key] !== undefined ? [[key, values['constructor-origin-'+key]]] : []))
    const readValues = resolveConstructorReadValues({ nodes: nodeRows, fields: fields.body as AdminPanelGroup[] }, recordRows, binding, readFields, directoryLabel)
    return projectSampleListLabels(state, {...sample, ...patch, customValues: { ...values, ...readValues }})
  })
}
