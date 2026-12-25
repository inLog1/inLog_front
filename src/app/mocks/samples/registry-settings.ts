import { directoryBelongsToSection } from '../../../entities/personnel/model/directory-sections'
import { synchronizeSampleCatalog } from '../../../entities/sample/model/catalog-sync'
import type { MockState } from '../db/types'
import { enter, done, problem } from '../personnel/gate'
import { compatibleSampleRegistryConfig, customSampleSections, defaultSampleRegistryConfig, registrationSteps, type SampleRegistryConfig } from '../../../entities/sample/model/registry-config'
import { applySampleStructureOperation, sampleFieldHasStoredData, validateSampleRegistryWrite, type SampleStructureIssue } from '../../../entities/sample/model/registry-structure'
import type { SampleStructureOperation } from '../../../entities/sample/model/section-schema'
import { STEEL_PIPE_TEMPLATE_ID } from '../../../entities/admin/model/constructor-steel-template'

export function steelWorkspace(state: MockState, organizationId: number) {
  return state.organizations.some(org => org.id === organizationId && org.kind === 'laboratory')
    && state.constructorSetups?.some(setup => setup.organizationId === organizationId && setup.templateId === STEEL_PIPE_TEMPLATE_ID) === true
}

function storedRegistryConfig(state: MockState, organizationId: number): SampleRegistryConfig | undefined {
  return state.sampleRegistrySettings?.[organizationId]
}

/** Persist the starter or a compatible merge. Reading a screen does not call this. */
export function ensureSampleRegistrySchema(state: MockState, organizationId: number): MockState {
  if (!state.organizations.some(org => org.id === organizationId)) return state
  const stored = storedRegistryConfig(state, organizationId)
  const next = compatibleSampleRegistryConfig(stored)
  if (stored && JSON.stringify({ fields: stored.fields, registrationSteps: stored.registrationSteps, stages: stored.stages }) === JSON.stringify({ fields: next.fields, registrationSteps: next.registrationSteps, stages: next.stages })) {
    return state
  }
  return {
    ...state,
    sampleRegistrySettings: {
      ...state.sampleRegistrySettings,
      [organizationId]: { ...next, revision: stored?.revision ?? 0, constructorEnabled: steelWorkspace(state, organizationId) },
    },
  }
}

export function ensureSampleRegistrySchemas(state: MockState): MockState {
  return state.organizations.reduce((next, organization) => ensureSampleRegistrySchema(next, organization.id), state)
}

export function registryConfig(state: MockState, organizationId: number): SampleRegistryConfig {
  const stored = storedRegistryConfig(state, organizationId)
  const compatible = compatibleSampleRegistryConfig(stored)
  return synchronizeSampleCatalog({
    ...compatible,
    fields: stored && Array.isArray(stored.fields) ? stored.fields : compatible.fields,
    registrationSteps: stored && Array.isArray(stored.registrationSteps) && stored.registrationSteps.length ? registrationSteps(stored) : compatible.registrationSteps,
    customSections: stored ? customSampleSections(stored) : compatible.customSections,
    revision: stored?.revision ?? 0,
    constructorEnabled: steelWorkspace(state, organizationId),
  }, state.directoryDefinitions.filter(dir => dir.organizationId === organizationId))
}

export function readRegistryConfig(state: MockState, token: string | null, organizationId: number) {
  const gate = enter(state, token, organizationId, 'samples', 'read')
  return gate.ok ? done(state, 200, registryConfig(state, organizationId)) : gate.result
}

function usageOf(state: MockState, organizationId: number) {
  return {
    samples: (state.samples ?? []).filter(sample => sample.organizationId === organizationId),
    attachments: (state.sampleAttachments ?? []).filter(file => file.organizationId === organizationId),
  }
}

function structureProblem(state: MockState, issue: SampleStructureIssue) {
  if (issue === 'in-use') return problem(state, 409, 'sample_field_in_use')
  if (issue === 'system-protected') return problem(state, 409, 'sample_field_protected')
  if (issue === 'group-not-empty') return problem(state, 409, 'sample_group_not_empty')
  if (issue === 'type-locked') return problem(state, 409, 'sample_field_type_locked')
  return problem(state, 400, 'invalid_sample_registry')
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
  if (config.customSections !== undefined) {
    if (!Array.isArray(config.customSections) || config.customSections.length > 40) return bad()
    const subsectionIds = new Set<string>()
    if (config.customSections.some(section => {
      if (!section || typeof section.id !== 'string' || !/^csec-[a-z0-9-]+$/.test(section.id) || typeof section.label !== 'string' || !section.label.trim() || !Array.isArray(section.subsections) || section.subsections.length > 60) return true
      return section.subsections.some(subsection => {
        if (!subsection || typeof subsection.id !== 'string' || !/^csub-[a-z0-9-]+$/.test(subsection.id) || typeof subsection.label !== 'string' || !subsection.label.trim() || subsectionIds.has(subsection.id)) return true
        subsectionIds.add(subsection.id)
        return false
      })
    }) || new Set(config.customSections.map(section => section.id)).size !== config.customSections.length) return bad()
  }
  const defaults = defaultSampleRegistryConfig().fields
  if (config.fields.some(field => !field || typeof field.id !== 'string' || !/^[\w:-]{1,200}$/.test(field.id) || typeof field.label !== 'string' || !field.label.trim() || typeof field.section !== 'string' || !['text','date','number','select','document','constructor','checkbox','phone','email'].includes(field.type) || !['card','attribute','directory','constructor'].includes(field.source))) return bad()
  if (new Set(config.fields.map(field => field.id)).size !== config.fields.length || config.fields.some(field => {
    const definition = defaults.find(item => item.id === field.id)
    return Boolean(definition) && (!field.system || !(field.type === definition!.type || definition!.source === 'constructor' && field.constructorFieldId != null && field.id !== 'photo'))
  })) return bad()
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
  const issue = validateSampleRegistryWrite(current, config, usageOf(state, organizationId))
  if (issue) return structureProblem(state, issue)
  const next = {...config, customSections: config.customSections !== undefined ? customSampleSections(config) : customSampleSections(current), revision: (current.revision ?? 0) + 1, constructorEnabled: current.constructorEnabled}
  return done({...state, sampleRegistrySettings: {...state.sampleRegistrySettings, [organizationId]: next}}, 200, next)
}

export function applyRegistryStructure(state: MockState, token: string | null, organizationId: number, raw: unknown) {
  const read = readRegistryConfig(state, token, organizationId)
  if (read.status !== 200) return read
  const gate = enter(state, token, organizationId, 'constructor.schema', 'update')
  if (!gate.ok) return gate.result
  const body = raw as { expectedRevision?: number; operation?: SampleStructureOperation }
  const current = registryConfig(state, organizationId)
  if (!body || body.expectedRevision !== current.revision) return problem(state, 409, 'revision_conflict')
  if (!body.operation || typeof body.operation !== 'object' || typeof body.operation.type !== 'string') return problem(state, 400, 'invalid_sample_registry')
  if (body.operation.type === 'delete-field') {
    const fieldId = body.operation.fieldId
    const field = current.fields.find(item => item.id === fieldId)
    if (field && sampleFieldHasStoredData(field.id, usageOf(state, organizationId).samples, usageOf(state, organizationId).attachments)) {
      return problem(state, 409, 'sample_field_in_use')
    }
  }
  const applied = applySampleStructureOperation(current, body.operation)
  if ('error' in applied) return structureProblem(state, applied.error)
  return saveRegistryConfig(state, token, organizationId, { ...applied.config, revision: current.revision })
}
