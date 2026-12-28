import { can } from '../../../entities/access/model/grants'
import {
  OIL_GAS_CORE_LAB_ID,
  OIL_GAS_CORE_LAB_TEMPLATE,
} from '../../../entities/admin/model/constructor-lab-template'
import {
  CORE_STORAGE_TEMPLATE,
  CORE_STORAGE_TEMPLATE_ID,
  type ConstructorTemplateDefinition,
  type ConstructorTemplateDirectory,
  type ConstructorTemplatePayload,
} from '../../../entities/admin/model/constructor-template'
import { directorySemanticKey } from '../../../entities/admin/model/constructor-rule-keys'
import { STEEL_PIPE_TEMPLATE, STEEL_PIPE_TEMPLATE_ID } from '../../../entities/admin/model/constructor-steel-template'
import { changedTabLinkError, type TabLinkNode, type TabLinkTab } from '../../../entities/admin/model/constructor-tab-links'
import { directoryFieldId, directoryId } from '../../../entities/personnel/model/template'
import { directoryBelongsToSection } from '../../../entities/personnel/model/directory-sections'
import type { DirectoryDefinition, DirectoryEntry } from '../../../entities/personnel/model/types'
import { principal, toSnapshot, type FlowResult } from '../auth/flow'
import type { MockConstructorField, MockConstructorNode, MockConstructorTab, MockConstructorTemplate, MockState } from '../db/types'

function done(state: MockState, status: number, body: unknown): FlowResult {
  return { state, status, body }
}

function problem(state: MockState, status: number, code: string, detail?: string): FlowResult {
  return done(state, status, detail ? { code, detail } : { code })
}

function allows(
  state: MockState,
  userId: number,
  organizationId: number,
  resource: string,
  action: 'read' | 'create' | 'update' | 'delete',
): boolean {
  const organization = state.organizations.find((item) => item.id === organizationId)
  if (!organization || organization.corporationId !== state.corporation.id) return false
  return can(toSnapshot(state), userId, resource, action, {
    type: 'organization',
    organizationId: organization.id,
    corporationId: organization.corporationId,
  })
}

function gate(state: MockState, token: string | null, organizationId: number, action: 'read' | 'create' | 'update' | 'delete') {
  const who = principal(state, token)
  if (!who.ok) return who
  const organization = state.organizations.find((item) => item.id === organizationId)
  if (!organization || organization.corporationId !== state.corporation.id) {
    return { ok: false as const, result: done(state, 404, { code: 'not_found' }) }
  }
  if (!allows(state, who.user.id, organizationId, 'constructor.schema', action)) {
    return { ok: false as const, result: done(state, 403, { code: 'forbidden' }) }
  }
  return { ok: true as const, user: who.user }
}

function text(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > max) return null
  return trimmed
}

function nextNumeric(ids: number[]): number {
  return ids.reduce((max, id) => Math.max(max, id), 0) + 1
}

function templatesOf(state: MockState): MockConstructorTemplate[] {
  return state.constructorTemplates ?? []
}

function structureExists(state: MockState, organizationId: number): boolean {
  return state.constructorNodes.some((node) => node.organizationId === organizationId)
    || state.constructorRecords.some((record) => record.organizationId === organizationId)
}

/** Directories created for a constructor schema. Catalogs used outside the constructor stay. */
function constructorSchemaDirectory(definition: { key: string; sections?: readonly string[] }): boolean {
  const sections = definition.sections ?? []
  if (sections.length === 0 || sections.some((section) => section !== 'constructor' && section !== 'samples')) return false
  return definition.key.startsWith('constructor-template-') || definition.key.startsWith('constructor-field-')
}

/**
 * Removes one organization's constructor schema before a confirmed replacement.
 * Saved templates and every other organization stay as they are.
 * Rows of this organization go with the schema: they point at the nodes and fields being deleted.
 */
function withoutOrganizationStructure(state: MockState, organizationId: number): MockState {
  const removedDirectoryIds = new Set(
    state.directoryDefinitions
      .filter((item) => item.organizationId === organizationId && constructorSchemaDirectory(item))
      .map((item) => item.id),
  )
  return {
    ...state,
    constructorNodes: state.constructorNodes.filter((item) => item.organizationId !== organizationId),
    constructorTabs: state.constructorTabs.filter((item) => item.organizationId !== organizationId),
    constructorFields: state.constructorFields.filter((item) => item.organizationId !== organizationId),
    constructorRecords: state.constructorRecords.filter((item) => item.organizationId !== organizationId),
    constructorSetups: (state.constructorSetups ?? []).filter((item) => item.organizationId !== organizationId),
    directoryDefinitions: state.directoryDefinitions.filter((item) => !removedDirectoryIds.has(item.id)),
    directoryEntries: state.directoryEntries.filter((item) => !removedDirectoryIds.has(item.directoryId)),
  }
}

const SYSTEM_TEMPLATES = new Map<string, ConstructorTemplateDefinition>([
  [CORE_STORAGE_TEMPLATE_ID, CORE_STORAGE_TEMPLATE],
  [OIL_GAS_CORE_LAB_ID, OIL_GAS_CORE_LAB_TEMPLATE],
  [STEEL_PIPE_TEMPLATE_ID, STEEL_PIPE_TEMPLATE],
])

/** Demonstration laboratories keep one system template. Other organizations keep the full catalogue. */
const ORGANIZATION_TEMPLATE_IDS = new Map<number, string>([
  [401, OIL_GAS_CORE_LAB_ID],
  [402, STEEL_PIPE_TEMPLATE_ID],
])

function organizationTemplateId(organizationId: number): string | null {
  return ORGANIZATION_TEMPLATE_IDS.get(organizationId) ?? null
}

function templateAllowed(organizationId: number, templateId: string): boolean {
  const allowed = organizationTemplateId(organizationId)
  return allowed == null || allowed === templateId
}

export type ConstructorTemplateScope = 'system' | 'corporate' | 'local'

function summary(
  template: { id: string; system: boolean; title: string; industry: string; description: string; payload: ConstructorTemplatePayload },
  scope: ConstructorTemplateScope,
) {
  return {
    id: template.id,
    system: template.system,
    scope,
    title: template.title,
    industry: template.industry,
    description: template.description,
    nodes: template.payload.nodes.length,
    directories: template.payload.directories.length,
    directoryTitles: template.payload.directories.map((item) => item.title),
    records: 0,
  }
}

function sameCorporation(state: MockState, organizationId: number): boolean {
  const organization = state.organizations.find((item) => item.id === organizationId)
  return organization != null && organization.corporationId === state.corporation.id
}

function parentOrder(payload: ConstructorTemplatePayload): ConstructorTemplatePayload['nodes'] | null {
  const pending = [...payload.nodes]
  const ordered: ConstructorTemplatePayload['nodes'] = []
  const ready = new Set<string>()
  while (pending.length > 0) {
    const nextIndex = pending.findIndex((node) => node.parentKey == null || ready.has(node.parentKey))
    if (nextIndex < 0) return null
    const [node] = pending.splice(nextIndex, 1)
    if (node.relatedKeys.includes(node.key) || node.parentKey === node.key) return null
    ordered.push(node)
    ready.add(node.key)
  }
  return ordered
}

function uniqueDirectoryKey(state: MockState, organizationId: number, preferred: string): string {
  let key = preferred
  let suffix = 2
  while ((state.directoryDefinitions ?? []).some((item) => item.organizationId === organizationId && item.key === key)) {
    key = `${preferred}-${suffix}`
    suffix += 1
  }
  return key
}

export function listConstructorTemplates(state: MockState, token: string | null, organizationId: number): FlowResult {
  const access = gate(state, token, organizationId, 'read')
  if (!access.ok) return access.result
  const stored = templatesOf(state)
  const local = stored.filter((item) => item.visibility !== 'corporate' && item.organizationId === organizationId)
  const corporate = stored.filter((item) => item.visibility === 'corporate' && sameCorporation(state, item.organizationId))
  const catalogue = [
    summary(OIL_GAS_CORE_LAB_TEMPLATE, 'system'),
    summary(STEEL_PIPE_TEMPLATE, 'system'),
    ...corporate.map((item) => summary(item, 'corporate')),
    ...local.map((item) => summary(item, 'local')),
  ]
  const allowed = organizationTemplateId(organizationId)
  return done(state, 200, {
    initialized: (state.constructorSetups ?? []).some((item) => item.organizationId === organizationId && item.initialized)
      || structureExists(state, organizationId),
    hasStructure: structureExists(state, organizationId),
    templates: allowed ? catalogue.filter((item) => item.id === allowed) : catalogue,
  })
}

/** Read only the same templates visible in this organization's catalogue. */
export function previewConstructorTemplate(state: MockState, token: string | null, organizationId: number, templateId: string): FlowResult {
  const access = gate(state, token, organizationId, 'read')
  if (!access.ok) return access.result
  if (!templateAllowed(organizationId, templateId)) return done(state, 404, { code: 'not_found' })
  const system = SYSTEM_TEMPLATES.get(templateId)
  const saved = system ? null : templatesOf(state).find(item => item.id === templateId && (
    item.visibility === 'corporate' ? sameCorporation(state, item.organizationId) : item.organizationId === organizationId
  ))
  const template = system ?? saved
  if (!template) return done(state, 404, { code: 'not_found' })
  const payload = template.payload
  const tabs = payload.nodes.flatMap(node => node.tabs.map(tab => ({ ...tab, owner: node })))
  const nameOfTab = (key: string) => {
    const tab = tabs.find(item => item.key === key)
    return tab ? `${tab.owner.nameRu || tab.owner.nameEn} → ${tab.nameRu || tab.nameEn}` : key
  }
  const fields = (node: ConstructorTemplatePayload['nodes'][number], tabKey: string | null) => node.fields
    .filter(field => field.tabKey === tabKey)
    .map(field => ({ name: field.nameRu || field.nameEn, type: field.type }))
  return done(state, 200, {
    title: template.title, industry: template.industry, description: template.description,
    nodes: payload.nodes.map(node => ({
      key: node.key, parentKey: node.parentKey, name: node.nameRu || node.nameEn,
      relatedKeys: node.relatedKeys,
      links: node.relatedKeys.map(key => { const target = payload.nodes.find(item => item.key === key); return target ? target.nameRu || target.nameEn : key }),
      fields: fields(node, null),
      tabs: node.tabs.map(tab => ({ key: tab.key, name: tab.nameRu || tab.nameEn, links: tab.relatedTabKeys.map(nameOfTab), fields: fields(node, tab.key) })),
    })),
    directories: payload.directories.map(directory => ({ title: directory.title, values: allows(state, access.user.id, organizationId, 'directories', 'read') ? directory.values : null })),
  })
}

export function initializeEmptyConstructor(state: MockState, token: string | null, organizationId: number): FlowResult {
  const access = gate(state, token, organizationId, 'create')
  if (!access.ok) return access.result
  if (structureExists(state, organizationId)) {
    return problem(state, 409, 'structure_exists', 'The constructor already has a structure. The empty setup was not applied.')
  }
  const setups = state.constructorSetups ?? []
  if (setups.some((item) => item.organizationId === organizationId && item.initialized)) {
    return done(state, 200, { initialized: true, templateId: null })
  }
  return done({
    ...state,
    constructorSetups: [...setups, { organizationId, initialized: true, templateId: null }],
  }, 201, { initialized: true, templateId: null })
}

function templateReferenceError(payload: ConstructorTemplatePayload): 'dangling' | 'outside' | 'cycle' | null {
  const nodeKeys = new Set(payload.nodes.map((node) => node.key))
  const tabIds = new Map<string, number>()
  let nextTabId = 1
  for (const node of payload.nodes) {
    const seen = new Set<string>()
    for (const tab of node.tabs) {
      if (seen.has(tab.key)) return 'dangling'
      seen.add(tab.key)
      tabIds.set(`${node.key}:${tab.key}`, nextTabId++)
    }
  }
  const resolveTabId = (key: string): number | null => {
    const matches = [...tabIds.entries()].filter(([scoped]) => scoped.endsWith(`:${key}`))
    return matches.length === 1 ? matches[0][1] : null
  }
  for (const node of payload.nodes) {
    if (node.parentKey && !nodeKeys.has(node.parentKey)) return 'dangling'
    for (const key of node.relatedKeys) {
      if (key === node.key || !nodeKeys.has(key)) return 'dangling'
    }
    for (const field of node.fields) {
      if (field.tabKey && !node.tabs.some((tab) => tab.key === field.tabKey)) return 'dangling'
      if (field.relationNodeKey && !nodeKeys.has(field.relationNodeKey)) return 'dangling'
      if (field.relationTabKey) {
        const owner = payload.nodes.find((item) => item.key === field.relationNodeKey)
        const onOwner = owner?.tabs.some((tab) => tab.key === field.relationTabKey) ?? false
        if (!onOwner && resolveTabId(field.relationTabKey) == null) return 'dangling'
      }
      for (const key of [field.matchSourceFieldKey, field.matchTargetFieldKey, field.requiredWhenFieldKey, field.forbiddenWhenFieldKey, field.uniqueRootFieldKey]) {
        if (key && !payload.nodes.some((item) => item.fields.some((fieldItem) => fieldItem.key === key))) return 'dangling'
      }
    }
    for (const tab of node.tabs) {
      for (const key of tab.relatedTabKeys) {
        const sameNode = node.tabs.some((item) => item.key === key && item !== tab)
        if (!sameNode && resolveTabId(key) == null) return 'dangling'
        if (node.tabs.some((item) => item.key === key && item === tab) && resolveTabId(key) === tabIds.get(`${node.key}:${tab.key}`)) return 'dangling'
      }
    }
  }
  const nodeIndex = new Map(payload.nodes.map((node, index) => [node.key, index + 1]))
  const nodes: TabLinkNode[] = payload.nodes.map((node) => ({
    id: nodeIndex.get(node.key) ?? 0,
    parentId: node.parentKey ? nodeIndex.get(node.parentKey) ?? null : null,
    relatedIds: node.relatedKeys.flatMap((key) => {
      const id = nodeIndex.get(key)
      return id == null ? [] : [id]
    }),
    organizationId: 1,
  }))
  const tabs: TabLinkTab[] = payload.nodes.flatMap((node) => node.tabs.map((tab) => ({
    id: tabIds.get(`${node.key}:${tab.key}`) ?? 0,
    nodeId: nodeIndex.get(node.key) ?? 0,
    relatedIds: tab.relatedTabKeys.flatMap((key) => {
      const local = node.tabs.find((item) => item.key === key)
      const id = local && local !== tab ? tabIds.get(`${node.key}:${key}`) : resolveTabId(key)
      return id == null ? [] : [id]
    }),
  })))
  return changedTabLinkError(nodes, [], tabs)
}

function materialize(
  state: MockState,
  organizationId: number,
  templateId: string,
  payload: ConstructorTemplatePayload,
  options?: { replace?: boolean },
): FlowResult {
  const referenceError = templateReferenceError(payload)
  if (referenceError) {
    const detail = referenceError === 'cycle'
      ? 'The template tab links form a cycle. Nothing was created.'
      : 'The template refers to a missing node, tab or field. Nothing was created.'
    return problem(state, 400, 'invalid_template', detail)
  }
  const ordered = parentOrder(payload)
  if (!ordered) return problem(state, 400, 'invalid_template', 'The template structure is cyclic. Nothing was created.')
  const source = options?.replace ? withoutOrganizationStructure(state, organizationId) : state
  if (structureExists(source, organizationId)) {
    return problem(state, 409, 'structure_exists', 'A template cannot be applied over an existing structure. Nothing was created.')
  }

  let definitions = [...source.directoryDefinitions]
  let entries = [...source.directoryEntries]
  const directoryIds = new Map<string, string>()
  const scratch: MockState = { ...source, directoryDefinitions: definitions }
  for (const directory of payload.directories) {
    const key = uniqueDirectoryKey(scratch, organizationId, `constructor-template-${directory.key}`)
    const titleId = directoryFieldId(organizationId, key, 'title')
    const definition: DirectoryDefinition = {
      id: directoryId(organizationId, key),
      organizationId,
      key,
      title: directory.title,
      description: directory.description,
      revision: 1,
      source: { type: 'manual' },
      sections: ['constructor'],
      archived: false,
      fields: [{
        id: titleId,
        key: 'title',
        label: 'Название',
        type: 'text',
        required: true,
        archived: false,
      }],
    }
    definitions = [...definitions, definition]
    scratch.directoryDefinitions = definitions
    directoryIds.set(directory.key, definition.id)
    const seen = new Set<string>()
    directory.values.forEach((raw, index) => {
      const label = raw.trim()
      if (!label || seen.has(label)) return
      seen.add(label)
      const row: DirectoryEntry = {
        id: `de:${organizationId}:${key}:${index + 1}`,
        organizationId,
        directoryId: definition.id,
        values: { [titleId]: label },
        revision: 1,
        archived: false,
        semanticKey: directory.valueKeys?.[index]?.trim() || directorySemanticKey(label),
      }
      entries = [...entries, row]
    })
  }

  const nodeIds = new Map<string, number>()
  const tabIds = new Map<string, number>()
  const fieldIds = new Map<string, number>()
  let nodes: MockConstructorNode[] = [...source.constructorNodes]
  let tabs: MockConstructorTab[] = [...source.constructorTabs]
  let fields: MockConstructorField[] = [...source.constructorFields]
  let nodeCounter = nextNumeric(state.constructorNodes.map((item) => item.id))
  let tabCounter = nextNumeric(state.constructorTabs.map((item) => item.id))
  let fieldCounter = nextNumeric(state.constructorFields.map((item) => item.id))

  for (const node of ordered) {
    const id = nodeCounter
    nodeCounter += 1
    nodeIds.set(node.key, id)
    nodes = [...nodes, {
      id,
      organizationId,
      parentId: node.parentKey ? nodeIds.get(node.parentKey) ?? null : null,
      nameEn: node.nameEn,
      nameRu: node.nameRu,
      relatedNodeIds: [],
      templateKey: node.key,
      behaviorProfile: node.behaviorProfile,
    }]
    for (const item of node.tabs) {
      const tabId = tabCounter
      tabCounter += 1
      tabIds.set(`${node.key}:${item.key}`, tabId)
      if (!tabIds.has(item.key)) tabIds.set(item.key, tabId)
      else tabIds.set(item.key, -1)
      tabs = [...tabs, {
        id: tabId,
        organizationId,
        nodeId: id,
        nameEn: item.nameEn,
        nameRu: item.nameRu,
        relatedTabIds: [],
        templateKey: item.key,
        reportTabMode: item.reportTabMode,
      }]
    }
    for (const field of node.fields) {
      const fieldId = fieldCounter
      fieldCounter += 1
      fieldIds.set(`${node.key}:${field.key}`, fieldId)
      fields = [...fields, {
        id: fieldId,
        organizationId,
        nodeId: id,
        tabId: field.tabKey ? tabIds.get(`${node.key}:${field.tabKey}`) ?? null : null,
        nameEn: field.nameEn,
        nameRu: field.nameRu,
        type: field.type,
        dropdownChoices: [],
        directoryId: field.directoryKey ? directoryIds.get(field.directoryKey) ?? null : null,
        relationTargetNodeId: null,
        relationTargetTabId: null,
        systemRelation: field.systemRelation,
        autoRelation: field.autoRelation === true,
        templateKey: field.key,
        relationMatchSourceFieldId: null,
        relationMatchTargetFieldId: null,
      }]
    }
    const current = nodes[nodes.length - 1]
    if (current && node.reportMode) nodes = [...nodes.slice(0, -1), { ...current, reportMode: node.reportMode }]
  }

  nodes = nodes.map((node) => {
    const source = ordered.find((item) => nodeIds.get(item.key) === node.id)
    if (!source) return node
    return {
      ...node,
      requiredRelationFieldIds: (source.requiredRelationFieldKeys ?? []).flatMap(key => {
        const id = fieldIds.get(`${source.key}:${key}`)
        return id == null ? [] : [id]
      }),
      relatedNodeIds: source.relatedKeys.flatMap((key) => {
        const id = nodeIds.get(key)
        return id == null || id === node.id ? [] : [id]
      }),
    }
  })
  const resolveTab = (key: string): number | null => {
    for (const owner of ordered) {
      const id = tabIds.get(`${owner.key}:${key}`)
      if (id != null) return id
    }
    const bare = tabIds.get(key)
    return bare != null && bare > 0 ? bare : null
  }
  tabs = tabs.map((tab) => {
    const sourceNode = ordered.find((node) => nodeIds.get(node.key) === tab.nodeId)
    const sourceTab = sourceNode?.tabs.find((item) => tabIds.get(`${sourceNode.key}:${item.key}`) === tab.id)
    if (!sourceNode || !sourceTab) return tab
    return {
      ...tab,
      relatedTabIds: sourceTab.relatedTabKeys.flatMap((key) => {
        const id = resolveTab(key)
        return id == null || id === tab.id ? [] : [id]
      }),
    }
  })
  fields = fields.map((field) => {
    const sourceNode = ordered.find((node) => nodeIds.get(node.key) === field.nodeId)
    const source = sourceNode?.fields.find((item) => fieldIds.get(`${sourceNode.key}:${item.key}`) === field.id)
    if (!sourceNode || !source) return field
    const targetKeys = [source.relationNodeKey, ...(source.relationNodeKeys ?? [])].filter((key): key is string => Boolean(key))
    const targetNodeIds = [...new Set(targetKeys.flatMap((key) => {
      const id = nodeIds.get(key)
      return id == null ? [] : [id]
    }))]
    const matchTargetIds = [...new Set([
      ...(source.matchTargetFieldKey && source.relationNodeKey
        ? [fieldIds.get(`${source.relationNodeKey}:${source.matchTargetFieldKey}`) ?? null]
        : []),
      ...(source.matchTargetFieldKeys ?? []).flatMap((fieldKey) => targetKeys.map((nodeKey) => fieldIds.get(`${nodeKey}:${fieldKey}`) ?? null)),
    ].filter((id): id is number => id != null))]
    const sameNodeField = (key: string | null | undefined) => key ? fieldIds.get(`${sourceNode.key}:${key}`) ?? null : null
    return {
      ...field,
      relationTargetNodeId: targetNodeIds[0] ?? null,
      relationTargetNodeIds: targetNodeIds,
      relationTargetTabId: source.relationNodeKey && source.relationTabKey
        ? tabIds.get(`${source.relationNodeKey}:${source.relationTabKey}`)
          ?? (tabIds.get(source.relationTabKey) != null && (tabIds.get(source.relationTabKey) ?? 0) > 0
            ? tabIds.get(source.relationTabKey) ?? null
            : null)
        : null,
      relationMatchSourceFieldId: sameNodeField(source.matchSourceFieldKey),
      relationMatchTargetFieldId: matchTargetIds[0] ?? null,
      relationMatchTargetFieldIds: matchTargetIds,
      exclusiveGroup: source.exclusiveGroup ?? null,
      requiredWhenFieldId: sameNodeField(source.requiredWhenFieldKey),
      requiredWhenLabels: source.requiredWhenLabels ?? [],
      forbiddenWhenFieldId: sameNodeField(source.forbiddenWhenFieldKey),
      forbiddenWhenLabels: source.forbiddenWhenLabels ?? [],
      targetLinkMustBeEmpty: source.targetLinkMustBeEmpty === true,
      uniqueRootFieldId: sameNodeField(source.uniqueRootFieldKey),
      uniqueRootLabels: source.uniqueRootLabels ?? [],
    }
  })

  const setups = (source.constructorSetups ?? []).filter((item) => item.organizationId !== organizationId)
  return done({
    ...source,
    directoryDefinitions: definitions,
    directoryEntries: entries,
    constructorNodes: nodes,
    constructorTabs: tabs,
    constructorFields: fields,
    constructorRecords: source.constructorRecords,
    constructorSetups: [...setups, { organizationId, initialized: true, templateId }],
  }, 201, { templateId, nodes: ordered.length, records: 0 })
}

export function applyConstructorTemplate(
  state: MockState,
  token: string | null,
  organizationId: number,
  templateId: string,
  options?: { replace?: boolean },
): FlowResult {
  const access = gate(state, token, organizationId, 'create')
  if (!access.ok) return access.result
  if (!templateAllowed(organizationId, templateId)) return done(state, 404, { code: 'not_found' })
  const system = SYSTEM_TEMPLATES.get(templateId) ?? null
  const stored = system ? null : templatesOf(state).find((item) => {
    if (item.id !== templateId) return false
    if (item.visibility === 'corporate') return sameCorporation(state, item.organizationId) && sameCorporation(state, organizationId)
    return item.organizationId === organizationId
  })
  if (!system && !stored) return done(state, 404, { code: 'not_found' })
  const payload = system ? system.payload : stored!.payload
  const exists = structureExists(state, organizationId)
  if (exists && options?.replace !== true) {
    return problem(state, 409, 'structure_exists', 'A template cannot be applied over an existing structure. Nothing was created.')
  }
  if (exists && !allows(state, access.user.id, organizationId, 'constructor.schema', 'delete')) {
    return problem(state, 403, 'forbidden', 'Replacing the structure requires permission to delete it. Nothing was changed.')
  }
  if (payload.directories.length > 0 && !allows(state, access.user.id, organizationId, 'directories.structure', 'update')) {
    return problem(state, 403, 'forbidden', 'Creating the template directories requires directory structure permission. Nothing was created.')
  }
  if (payload.directories.some((item) => item.values.length > 0) && !allows(state, access.user.id, organizationId, 'directories', 'update')) {
    return problem(state, 403, 'forbidden', 'Creating starter directory values requires directory record permission. Nothing was created.')
  }
  return materialize(state, organizationId, templateId, payload, { replace: exists })
}

function entryLabel(definition: DirectoryDefinition, entry: DirectoryEntry): string {
  const title = definition.fields.find((field) => field.key === 'title') ?? definition.fields[0]
  return title ? entry.values[title.id] ?? '' : ''
}

export function saveConstructorTemplate(
  state: MockState,
  token: string | null,
  organizationId: number,
  body: Record<string, unknown>,
): FlowResult {
  const access = gate(state, token, organizationId, 'create')
  if (!access.ok) return access.result
  const title = text(body.title, 200)
  const industry = text(body.industry, 120)
  const description = typeof body.description === 'string' ? body.description.trim().slice(0, 1000) : ''
  if (!title || !industry) return problem(state, 400, 'invalid_name', 'A template needs a title and an industry. Nothing was saved.')
  const nodes = state.constructorNodes.filter((node) => node.organizationId === organizationId)
  const nodeKeyOf = (id: number) => nodes.find((node) => node.id === id)?.templateKey || `node-${id}`
  const tabKeyOf = (id: number) => state.constructorTabs.find((tab) => tab.id === id && tab.organizationId === organizationId)?.templateKey || `tab-${id}`
  const fieldKeyOf = (id: number) => state.constructorFields.find((field) => field.id === id && field.organizationId === organizationId)?.templateKey || `field-${id}`
  if (nodes.length === 0) return problem(state, 400, 'empty_structure', 'There is no structure to save.')
  const omittedDirectories: string[] = []
  const directories: ConstructorTemplateDirectory[] = []
  const usedDirectoryIds = new Set<string>()
  for (const field of state.constructorFields) {
    if (field.organizationId !== organizationId || !field.directoryId || usedDirectoryIds.has(field.directoryId)) continue
    usedDirectoryIds.add(field.directoryId)
    const definition = state.directoryDefinitions.find((item) => item.id === field.directoryId && item.organizationId === organizationId)
    if (!definition || !directoryBelongsToSection(definition, 'constructor')) {
      omittedDirectories.push(field.directoryId)
      continue
    }
    const pairs: Array<{ label: string; key: string }> = []
    const seenKeys = new Set<string>()
    for (const entry of state.directoryEntries) {
      if (entry.directoryId !== definition.id || entry.organizationId !== organizationId || entry.archived) continue
      const label = entryLabel(definition, entry)
      if (!label) continue
      const key = entry.semanticKey || directorySemanticKey(label)
      if (!key || seenKeys.has(key)) continue
      seenKeys.add(key)
      pairs.push({ label, key })
    }
    directories.push({
      key: definition.key,
      title: definition.title,
      description: definition.description,
      values: pairs.map((item) => item.label),
      valueKeys: pairs.map((item) => item.key),
    })
  }
  const payload: ConstructorTemplatePayload = {
    directories,
      nodes: nodes.map((node) => ({
      key: nodeKeyOf(node.id),
      parentKey: node.parentId ? nodeKeyOf(node.parentId) : null,
      nameEn: node.nameEn,
      nameRu: node.nameRu,
      relatedKeys: node.relatedNodeIds.map((id) => nodeKeyOf(id)),
      requiredRelationFieldKeys: (node.requiredRelationFieldIds ?? []).map((id) => fieldKeyOf(id)),
      reportMode: node.reportMode,
      behaviorProfile: node.behaviorProfile ?? ((state.constructorSetups ?? []).some(setup => setup.organizationId === organizationId && setup.templateId === OIL_GAS_CORE_LAB_ID) ? 'oil' : undefined),
      tabs: state.constructorTabs
        .filter((tab) => tab.nodeId === node.id && tab.organizationId === organizationId)
        .map((tab) => ({
          key: tabKeyOf(tab.id),
          nameEn: tab.nameEn,
          nameRu: tab.nameRu,
          relatedTabKeys: tab.relatedTabIds.map((id) => tabKeyOf(id)),
          reportTabMode: tab.reportTabMode ?? 'paths',
        })),
      fields: state.constructorFields
        .filter((field) => field.nodeId === node.id && field.organizationId === organizationId)
        .map((field) => {
          const directory = field.directoryId
            ? state.directoryDefinitions.find((item) => item.id === field.directoryId)
            : null
          const copied = directory != null && directoryBelongsToSection(directory, 'constructor')
          return {
            key: fieldKeyOf(field.id),
            tabKey: field.tabId ? tabKeyOf(field.tabId) : null,
            nameEn: field.nameEn,
            nameRu: field.nameRu,
            type: field.type,
            directoryKey: copied && directory ? directory.key : null,
            relationNodeKey: field.relationTargetNodeId ? nodeKeyOf(field.relationTargetNodeId) : null,
            relationTabKey: field.relationTargetTabId ? tabKeyOf(field.relationTargetTabId) : null,
            systemRelation: field.systemRelation === true,
            autoRelation: field.autoRelation === true,
            matchSourceFieldKey: field.relationMatchSourceFieldId ? fieldKeyOf(field.relationMatchSourceFieldId) : null,
            matchTargetFieldKey: field.relationMatchTargetFieldId ? fieldKeyOf(field.relationMatchTargetFieldId) : null,
            relationNodeKeys: (field.relationTargetNodeIds ?? []).slice(1).map((id) => nodeKeyOf(id)),
            matchTargetFieldKeys: (field.relationMatchTargetFieldIds ?? []).slice(1).map((id) => fieldKeyOf(id)),
            exclusiveGroup: field.exclusiveGroup ?? null,
            requiredWhenFieldKey: field.requiredWhenFieldId ? fieldKeyOf(field.requiredWhenFieldId) : null,
            requiredWhenLabels: field.requiredWhenLabels ?? [],
            forbiddenWhenFieldKey: field.forbiddenWhenFieldId ? fieldKeyOf(field.forbiddenWhenFieldId) : null,
            forbiddenWhenLabels: field.forbiddenWhenLabels ?? [],
            targetLinkMustBeEmpty: field.targetLinkMustBeEmpty === true,
            uniqueRootFieldKey: field.uniqueRootFieldId ? fieldKeyOf(field.uniqueRootFieldId) : null,
            uniqueRootLabels: field.uniqueRootLabels ?? [],
          }
        }),
    })),
  }
  const template: MockConstructorTemplate = {
    id: `ctpl-${crypto.randomUUID()}`,
    organizationId,
    system: false,
    visibility: 'local',
    title,
    industry,
    description,
    payload,
    createdAt: new Date().toISOString(),
  }
  return done({
    ...state,
    constructorTemplates: [...templatesOf(state), template],
  }, 201, { ...summary(template, 'local'), omittedDirectories })
}

export function deleteConstructorTemplate(
  state: MockState,
  token: string | null,
  organizationId: number,
  templateId: string,
): FlowResult {
  const access = gate(state, token, organizationId, 'delete')
  if (!access.ok) return access.result
  if (SYSTEM_TEMPLATES.has(templateId)) {
    return problem(state, 409, 'system_template', 'The system template cannot be deleted.')
  }
  const current = templatesOf(state).find((item) => item.id === templateId && item.organizationId === organizationId)
  if (!current) return done(state, 404, { code: 'not_found' })
  return done({
    ...state,
    constructorTemplates: templatesOf(state).filter((item) => item.id !== current.id),
  }, 200, { id: current.id })
}
