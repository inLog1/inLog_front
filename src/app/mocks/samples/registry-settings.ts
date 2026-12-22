import { directoryBelongsToSection } from '../../../entities/personnel/model/directory-sections'
import { synchronizeSampleCatalog } from '../../../entities/sample/model/catalog-sync'
import type { MockState } from '../db/types'
import { enter, done, problem } from '../personnel/gate'
import { defaultSampleRegistryConfig, type SampleRegistryConfig } from '../../../entities/sample/model/registry-config'
import { STEEL_PIPE_TEMPLATE_ID } from '../../../entities/admin/model/constructor-steel-template'

export function steelWorkspace(state: MockState, organizationId: number) {
  return state.organizations.some(org => org.id === organizationId && org.kind === 'laboratory')
    && state.constructorSetups?.some(setup => setup.organizationId === organizationId && setup.templateId === STEEL_PIPE_TEMPLATE_ID) === true
}

export function registryConfig(state: MockState, organizationId: number): SampleRegistryConfig {
  return synchronizeSampleCatalog({ ...defaultSampleRegistryConfig(), ...state.sampleRegistrySettings?.[organizationId], revision: state.sampleRegistrySettings?.[organizationId]?.revision ?? 0, constructorEnabled: steelWorkspace(state, organizationId) }, state.directoryDefinitions.filter(dir => dir.organizationId === organizationId))
}

export function readRegistryConfig(state: MockState, token: string | null, organizationId: number) {
  const gate = enter(state, token, organizationId, 'samples', 'read')
  return gate.ok ? done(state, 200, registryConfig(state, organizationId)) : gate.result
}

export function saveRegistryConfig(state: MockState, token: string | null, organizationId: number, raw: unknown) {
  const read = readRegistryConfig(state, token, organizationId)
  if (read.status !== 200) return read
  const gate = enter(state, token, organizationId, 'constructor.schema', 'update')
  if (!gate.ok) return gate.result
  const config = raw as SampleRegistryConfig
  const current = registryConfig(state, organizationId)
  const bad = () => problem(state, 400, 'invalid_sample_registry')
  if (!config || config.revision !== current.revision) return problem(state, 409, 'revision_conflict')
  if (!Array.isArray(config.fields) || config.fields.length > 200 || !Array.isArray(config.stages)) return bad()
  if (config.registrationSteps !== undefined && (!Array.isArray(config.registrationSteps) || config.registrationSteps.length > 60 || config.registrationSteps.some(step => !step || typeof step.id !== 'string' || !/^sample-[a-z0-9_-]+$/.test(step.id) || typeof step.label !== 'string' || !step.label.trim()))) return bad()
  if (config.columnOrder !== undefined && (!Array.isArray(config.columnOrder) || config.columnOrder.some(id => typeof id !== 'string'))) return bad()
  const defaults = defaultSampleRegistryConfig().fields
  if (config.fields.some(field => !field || typeof field.id !== 'string' || !/^[\w:-]{1,200}$/.test(field.id) || typeof field.label !== 'string' || !field.label.trim() || typeof field.section !== 'string' || !['text','date','number','select','document','constructor','checkbox','phone','email'].includes(field.type) || !['card','attribute','directory','constructor'].includes(field.source))) return bad()
  if (new Set(config.fields.map(field => field.id)).size !== config.fields.length || defaults.some(field => !config.fields.some(item => item.id === field.id && item.system && (item.type === field.type || item.source === 'constructor' && item.constructorFieldId != null && item.id !== 'photo')))) return bad()
  if (config.fields.some(field => field.system && !defaults.some(item => item.id === field.id)) || config.fields.some(field => field.id === 'photo' && field.source !== 'card')) return bad()
  if (config.fields.some(field => field.constructorFieldId != null && !state.constructorFields.some(source => source.id === field.constructorFieldId && source.organizationId === organizationId && source.nodeId === field.constructorNodeId))) return bad()
  if (!current.constructorEnabled && (config.constructorRegistration || config.fields.some(field => field.constructorFieldId))) return bad()
  if (config.constructorRegistration && (!Array.isArray(config.constructorRegistration.nodeIds) || config.constructorRegistration.nodeIds.some(id => !state.constructorNodes.some(node => node.id === id && node.organizationId === organizationId)))) return bad()
  const previousFields = new Map(current.fields.map((field) => [field.id, field]))
  for (const field of config.fields) {
    const directoryId = field.attributeDirectoryId ?? field.directoryId
    if (!directoryId) continue
    const definition = state.directoryDefinitions.find(dir => dir.id === directoryId && dir.organizationId === organizationId && !dir.archived && (!field.attributeId || dir.fields.some(attr => attr.id === field.attributeId && !attr.archived)))
    if (!definition) return bad()
    const previous = previousFields.get(field.id)
    const previousDirectoryId = previous?.attributeDirectoryId ?? previous?.directoryId
    const bindingChanged = previousDirectoryId !== directoryId || previous?.attributeId !== field.attributeId
    if (bindingChanged && !directoryBelongsToSection(definition, 'samples')) return bad()
  }
  const next = {...config, revision: (current.revision ?? 0) + 1, constructorEnabled: current.constructorEnabled}
  return done({...state, sampleRegistrySettings: {...state.sampleRegistrySettings, [organizationId]: next}}, 200, next)
}
