import { constructorFillConflictsWithRegistration, constructorReadKey, describeConstructorRead, resolveSampleConstructorRoot, sampleConstructorReadRoots, type ConstructorReadSchema } from '../../../entities/sample'
import { listFields, listNodes } from '../constructor/service'
import { readDirectory } from '../personnel/directories'
import { directoryBelongsToSection } from '../../../entities/personnel/model/directory-sections'
import { sampleFieldType } from '../../../entities/sample/model/catalog-fields'
import { synchronizeSampleCatalog } from '../../../entities/sample/model/catalog-sync'
import type { MockState } from '../db/types'
import { enter, done, problem } from '../personnel/gate'
import { compatibleSampleRegistryConfig, customSampleSections, defaultSampleRegistryConfig, registrationSteps, type SampleRegistryConfig } from '../../../entities/sample/model/registry-config'
import { applySampleStructureOperation, sampleFieldHasStoredData, validateSampleRegistryWrite, type SampleStructureIssue } from '../../../entities/sample/model/registry-structure'
import { convertSampleFieldValue, sampleFieldStoredValue, sampleFieldStoredValues } from '../../../entities/sample/model/field-type-change'
import type { Sample } from '../../../entities/sample/model/types'
import { bindSampleTypeConfig, ensureSampleTypeDirectories } from './sample-type-directory'
import { bindSampleListConfig, ensureSampleListDirectories } from './sample-list-directories'
import { directoryRecordRef, parseDirectoryRecordRef } from '../../../entities/sample/model/catalog'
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
  const bound = bindSampleListConfig(bindSampleTypeConfig(next, organizationId), organizationId)
  if (stored && JSON.stringify({ fields: stored.fields, registrationSteps: stored.registrationSteps, stages: stored.stages }) === JSON.stringify({ fields: bound.fields, registrationSteps: bound.registrationSteps, stages: bound.stages })) {
    return state
  }
  return {
    ...state,
    sampleRegistrySettings: {
      ...state.sampleRegistrySettings,
      [organizationId]: { ...bound, revision: stored?.revision ?? 0, constructorEnabled: steelWorkspace(state, organizationId) },
    },
  }
}

export function ensureSampleRegistrySchemas(state: MockState): MockState {
  return ensureSampleListDirectories(ensureSampleTypeDirectories(state.organizations.reduce((next, organization) => ensureSampleRegistrySchema(next, organization.id), state)))
}

export function registryConfig(state: MockState, organizationId: number): SampleRegistryConfig {
  const stored = storedRegistryConfig(state, organizationId)
  const compatible = compatibleSampleRegistryConfig(stored)
  return bindSampleListConfig(bindSampleTypeConfig(synchronizeSampleCatalog({
    ...compatible,
    fields: stored && Array.isArray(stored.fields) ? stored.fields : compatible.fields,
    registrationSteps: stored && Array.isArray(stored.registrationSteps) && stored.registrationSteps.length ? registrationSteps(stored) : compatible.registrationSteps,
    customSections: stored ? customSampleSections(stored) : compatible.customSections,
    revision: stored?.revision ?? 0,
    constructorEnabled: steelWorkspace(state, organizationId),
  }, state.directoryDefinitions.filter(dir => dir.organizationId === organizationId)), organizationId), organizationId)
}

function constructorReadSchema(state: MockState, token: string | null, organizationId: number): ConstructorReadSchema | undefined {
  const nodes = listNodes(state, token, organizationId)
  const fields = listFields(state, token, organizationId, {})
  return nodes.status === 200 && fields.status === 200
    ? { nodes: nodes.body as ConstructorReadSchema['nodes'], fields: fields.body as ConstructorReadSchema['fields'] }
    : undefined
}

export function readRegistryConfig(state: MockState, token: string | null, organizationId: number) {
  const gate = enter(state, token, organizationId, 'samples', 'read')
  if (!gate.ok) return gate.result
  const config = registryConfig(state, organizationId)
  if (!config.fields.some(field => field.constructorRead)) return done(state, 200, config)
  const schema = constructorReadSchema(state, token, organizationId)
  return done(state, 200, { ...config, fields: config.fields.map(field => {
    if (!field.constructorRead) return field
    const source = schema && describeConstructorRead(schema, field.constructorRead)
    if (!source || source.type !== field.type) return { ...field, sourceState: 'missing' as const }
    return { ...field, label: field.customLabel ? field.label : source.label, sourceName: source.label, sourceLabel: source.sourceLabel, sourceState: 'active' as const }
  }) })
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
  if (issue === 'incompatible-type') return problem(state, 409, 'sample_field_type_incompatible')
  return problem(state, 400, 'invalid_sample_registry')
}

export function saveRegistryConfig(state: MockState, token: string | null, organizationId: number, raw: unknown) {
  const read = readRegistryConfig(state, token, organizationId)
  if (read.status !== 200) return read
  const gate = enter(state, token, organizationId, 'constructor.schema', 'update')
  if (!gate.ok) return gate.result
  const config = raw as SampleRegistryConfig
  const current = read.body as SampleRegistryConfig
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
    return Boolean(definition) && !field.system
  })) return bad()
  if (config.fields.some(field => field.system && !defaults.some(item => item.id === field.id)) || config.fields.some(field => field.id === 'photo' && field.source !== 'card')) return bad()
  if (config.fields.some(field => field.constructorFieldId != null && !state.constructorFields.some(source => source.id === field.constructorFieldId && source.organizationId === organizationId && source.nodeId === field.constructorNodeId))) return bad()
  if (!current.constructorEnabled && (config.constructorRegistration || config.fields.some(field => field.constructorFieldId))) return bad()
  if (config.constructorRegistration && (!Array.isArray(config.constructorRegistration.nodeIds) || config.constructorRegistration.nodeIds.some(id => !state.constructorNodes.some(node => node.id === id && node.organizationId === organizationId)))) return bad()
  if (constructorFillConflictsWithRegistration(config) && !constructorFillConflictsWithRegistration(current)) return problem(state, 400, 'invalid_sample_registry', { detail: 'Старый режим регистрации конструктора и заполнение связанных записей нельзя включить вместе.' })
  if (config.constructorRootNodeId !== undefined && (typeof config.constructorRootNodeId !== 'number' || !Number.isSafeInteger(config.constructorRootNodeId) || config.constructorRootNodeId <= 0 || !state.constructorNodes.some(node => node.id === config.constructorRootNodeId && node.organizationId === organizationId))) return bad()
  const previousFields = new Map(current.fields.map((field) => [field.id, field]))
  const readSchema = config.fields.some(field => field.constructorRead !== undefined) ? constructorReadSchema(state, token, organizationId) : undefined
  const paths = new Set<string>()
  const readRoots = new Set(sampleConstructorReadRoots(config))
  const addsRead = config.fields.some(field => field.constructorRead && !previousFields.get(field.id)?.constructorRead)
  const sampleBindingNodeIds = (state.samples ?? []).flatMap(sample => sample.organizationId === organizationId && sample.constructorBinding ? [sample.constructorBinding.nodeId] : [])
  const signs = { nodes: readSchema?.nodes ?? state.constructorNodes.filter(node => node.organizationId === organizationId).map(node => ({ id: node.id, template_key: node.templateKey })), sampleBindingNodeIds }
  const resolvedRoot = resolveSampleConstructorRoot({ ...config, constructorRootNodeId: config.constructorRootNodeId ?? current.constructorRootNodeId }, signs)
  // Every projection in a registry shares one sample root inferred from saved paths.
  if (addsRead && readRoots.size !== 1) return bad()
  if (readRoots.size > 1) return bad()
  if (resolvedRoot && resolvedRoot.status !== 'ok' && (readRoots.size > 0 || config.constructorRootNodeId != null || current.constructorRootNodeId != null)) {
    return problem(state, 400, 'invalid_sample_registry', { detail: resolvedRoot.status === 'ambiguous' ? 'Поля конструктора используют разные корневые сущности.' : resolvedRoot.status === 'missing' ? 'Корневая сущность пробы недоступна в конструкторе БД.' : 'Корневая сущность пробы не совпадает с сохранёнными связями или сущностью пробы.' })
  }
  if (config.constructorRootNodeId != null && current.constructorRootNodeId != null && config.constructorRootNodeId !== current.constructorRootNodeId && current.fields.some(field => field.constructorRead)) return bad()
  if (config.constructorRootNodeId != null && [...readRoots].some(root => root !== config.constructorRootNodeId)) return bad()
  if (resolvedRoot?.status === 'ok' && [...readRoots].some(root => root !== resolvedRoot.nodeId)) return bad()
  for (const field of config.fields) {
    const previous = previousFields.get(field.id)
    if (previous?.constructorRead && !field.constructorRead) return bad()
    if (field.constructorRead === undefined) continue
    if (!field.constructorRead || field.system || field.source !== 'constructor' || !field.id.startsWith('custom-') ||
      field.constructorFieldId != null || field.constructorNodeId != null || field.constructorTabId != null ||
      field.constructorAutomatic || field.directoryId || field.attributeId || field.attributeDirectoryId || field.filterDirectoryId ||
      field.required || field.requiredOverride) return bad()
    if (field.constructorFill !== undefined && typeof field.constructorFill !== 'boolean') return bad()
    if (field.constructorFill && !field.constructorRead) return bad()
    const unchanged = previous?.constructorRead && JSON.stringify(previous.constructorRead) === JSON.stringify(field.constructorRead)
    if (previous && !unchanged) return bad()
    const source = readSchema && describeConstructorRead(readSchema, field.constructorRead)
    // Existing unavailable links may be kept, moved, archived or deleted; cannot add an invalid link.
    if ((!source || source.type !== field.type) && !unchanged) return bad()
    if (!source) continue
    const key = constructorReadKey(field.constructorRead)
    if (paths.has(key)) return bad()
    paths.add(key)
  }
  for (const field of config.fields) {
    const directoryId = field.attributeDirectoryId ?? field.directoryId
    if (!directoryId) {
      if (!field.system && !previousFields.has(field.id) && (field.source === 'attribute' || field.source === 'directory')) return bad()
      continue
    }
    const definition = state.directoryDefinitions.find(dir => dir.id === directoryId && dir.organizationId === organizationId && !dir.archived && (!field.attributeId || dir.fields.some(attr => attr.id === field.attributeId && !attr.archived)))
    if (!definition) return bad()
    const previous = previousFields.get(field.id)
    const previousDirectoryId = previous?.attributeDirectoryId ?? previous?.directoryId
    const bindingChanged = previousDirectoryId !== directoryId || previous?.attributeId !== field.attributeId
    if (bindingChanged && !directoryBelongsToSection(definition, 'samples')) return bad()
    if (bindingChanged && !field.constructorFieldId) {
      if (field.source === 'directory' && (field.attributeId || field.attributeDirectoryId || field.type !== 'select')) return bad()
      if (field.source === 'attribute') {
        const attribute = definition.fields.find(attr => attr.id === field.attributeId && !attr.archived)
        if (!attribute || field.attributeDirectoryId !== definition.id || field.directoryId || field.type !== sampleFieldType(attribute.type)) return bad()
        if (config.fields.some(other => other.id !== field.id && other.attributeId === field.attributeId)) return bad()
      }
      const access = readDirectory(state, token, organizationId, directoryId)
      if (access.status !== 200 || !(access.body as { permissions?: { read?: boolean } }).permissions?.read) return bad()
    }
  }
  const issue = validateSampleRegistryWrite(current, config, usageOf(state, organizationId))
  if (issue) return structureProblem(state, issue)
  const converted = convertStoredFieldTypes(state, organizationId, current, config)
  if ('error' in converted) return structureProblem(state, converted.error)
  const fields = converted.config.fields.map(field => {
    if (!field.constructorRead) return field
    const source = readSchema && describeConstructorRead(readSchema, field.constructorRead)
    if (!source || source.type !== field.type) return { ...field, sourceState: 'missing' as const }
    return { ...field, label: field.customLabel ? field.label : source.label, sourceName: source.label, sourceLabel: source.sourceLabel, sourceState: 'active' as const }
  })
  const constructorRootNodeId = readRoots.size === 0
    ? undefined
    : resolvedRoot?.status === 'ok'
      ? resolvedRoot.nodeId
      : (config.constructorRootNodeId ?? current.constructorRootNodeId)
  const next = {...converted.config, fields, customSections: config.customSections !== undefined ? customSampleSections(config) : customSampleSections(current), revision: (current.revision ?? 0) + 1, constructorEnabled: current.constructorEnabled, constructorRootNodeId}
  return done({...converted.state, sampleRegistrySettings: {...converted.state.sampleRegistrySettings, [organizationId]: next}}, 200, next)
}

function convertStoredFieldTypes(
  state: MockState,
  organizationId: number,
  current: SampleRegistryConfig,
  next: SampleRegistryConfig,
): { state: MockState; config: SampleRegistryConfig } | { error: SampleStructureIssue } {
  let samples = [...(state.samples ?? [])]
  const previous = new Map(current.fields.map(field => [field.id, field]))
  for (const field of next.fields) {
    const before = previous.get(field.id)
    if (!before || before.type === field.type) continue
    const values = sampleFieldStoredValues(field.id, samples.filter(sample => sample.organizationId === organizationId))
    if (field.type === 'select') {
      const directoryId = field.directoryId
      if (!directoryId) return { error: 'invalid' }
      const records = (state.directoryEntries ?? []).filter(entry => entry.directoryId === directoryId && entry.organizationId === organizationId)
      const labels = new Map(records.map(entry => {
        const titleField = state.directoryDefinitions.find(dir => dir.id === directoryId)?.fields.find(item => item.key === 'title')
        return [((titleField ? entry.values[titleField.id] : Object.values(entry.values)[0]) ?? '').toLocaleLowerCase('ru'), entry]
      }))
      for (const value of values) {
        const ref = parseDirectoryRecordRef(value)
        if (ref && records.some(entry => entry.id === ref)) continue
        if (labels.has(value.toLocaleLowerCase('ru'))) continue
        return { error: 'incompatible-type' }
      }
      samples = samples.map(sample => {
        if (sample.organizationId !== organizationId) return sample
        const raw = sampleFieldStoredValue(field.id, sample)
        if (!raw) return sample
        const ref = parseDirectoryRecordRef(raw)
        if (ref) return sample
        const match = labels.get(raw.toLocaleLowerCase('ru'))
        if (!match) return sample
        return writeSampleFieldValue(sample, field, directoryRecordRef(match.id))
      })
      continue
    }
    const directoryId = before.directoryId
    const labels = Object.fromEntries(((state.directoryEntries ?? []).filter(entry => entry.directoryId === directoryId && entry.organizationId === organizationId)).map(entry => {
      const titleField = state.directoryDefinitions.find(dir => dir.id === directoryId)?.fields.find(item => item.key === 'title')
      return [entry.id, (titleField ? entry.values[titleField.id] : Object.values(entry.values)[0]) ?? '']
    }))
    samples = samples.map(sample => {
      if (sample.organizationId !== organizationId) return sample
      const raw = sampleFieldStoredValue(field.id, sample)
      if (!raw) return sample
      return writeSampleFieldValue(sample, field, convertSampleFieldValue(raw, before.type, field.type, labels))
    })
  }
  return { state: { ...state, samples }, config: next }
}

function writeSampleFieldValue(sample: Sample, field: SampleRegistryConfig['fields'][number], value: string): Sample {
  if (field.system && field.id in sample) return { ...sample, [field.id]: value }
  return { ...sample, customValues: { ...sample.customValues, [field.id]: value } }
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
