import type { AdminPanelGroup, AdminPanelNode } from '../../../../entities/admin/model/types'
import { defaultSampleRegistryConfig, type SampleRegistryConfig, type SampleRegistryField } from './registry-config'
import { relationTarget, type OriginDraftRecord } from './origin-record'

export function constructorEntryConfig(config: SampleRegistryConfig, nodes: AdminPanelNode[], fields: AdminPanelGroup[], selected: number[]): SampleRegistryConfig {
  const chosen = fields.filter(field => selected.includes(field.id))
  const aliases: Record<string, string> = { 'Проба:ID': 'code', 'Завод-заказчик:Название': 'field', 'Изделие / заготовка:Наименование / обозначение': 'well', 'Изделие / заготовка:Марка стали': 'formation', 'Проба:Размеры, мм': 'interval' }
  const bindings: SampleRegistryField[] = chosen.map(source => {
    const owner = nodes.find(node => node.id === source.group)!
    const current = config.fields.find(field => field.constructorFieldId === source.id)
    const tab = source.structure_element ? owner.pre_made_structure_elements?.find(tab => tab.id === source.structure_element) : undefined
    const prefix = owner.name_ru + (tab ? ' · ' + tab.name_ru : '')
    const stableAliases: Record<string,string> = {'steel-field-13':'code','steel-identifier-7-main':'code','steel-field-29':'field','steel-field-34':'well','steel-field-98':'formation','steel-field-55':'interval'}
    const id = (source.template_key ? stableAliases[source.template_key] : aliases[owner.name_ru + ':' + source.name_ru]) ?? current?.id ?? 'custom-constructor-' + source.id
    const original = config.fields.find(field => field.id === id)
    const directoryId = source.directory_id ?? source.demo_directory_id ?? undefined
    return { ...original, ...current, id, label: current?.customLabel ? current.label : original?.customLabel ? original.label : prefix + ' · ' + source.name_ru, type: source.name_en === 'Identifier' || relationTarget(source) ? 'constructor' : directoryId || source.type === 'dropdown' ? 'select' : source.type === 'integer' || source.type === 'decimal' ? 'number' : source.type === 'date' ? 'date' : 'text', section: current?.section ?? 'origin', required: owner.name_ru === 'Проба' && ['Тип пробы', 'Вид пробы'].includes(source.name_ru) ? true : original?.required ?? current?.required, source: 'constructor', sourceLabel: owner.name_ru + ' → ' + source.name_ru, constructorFieldId: source.id, constructorNodeId: source.group, constructorTabId: source.structure_element || undefined, constructorAutomatic: source.name_en === 'Identifier' || !!relationTarget(source), directoryId, visible: true, filterable: true, sortable: true, filterDirectoryId: directoryId, filterOptions: source.dropdown_choices }
  })
  const boundIds = new Set(bindings.map(field => field.id))
  const retained = config.fields.filter(field => !boundIds.has(field.id) && !field.constructorFieldId)
  const defaults = defaultSampleRegistryConfig().fields.filter(field => !boundIds.has(field.id) && !retained.some(item => item.id === field.id))
  return { ...config, constructorRegistration: { nodeIds: [...new Set(chosen.map(field => field.group))] }, fields: [...retained, ...defaults, ...bindings] }
}

/** One newly entered row per configured entity; schema references supply the links. */
export function buildConstructorEntry(config: SampleRegistryConfig, nodes: AdminPanelNode[], fields: AdminPanelGroup[], values: Record<string, string>) {
  const sample = nodes.find(node => node.template_key ? node.template_key === 'steel-node-7' : node.name_ru === 'Проба')
  const product = nodes.find(node => node.template_key ? node.template_key === 'steel-node-6' : node.name_ru === 'Изделие / заготовка')
  if (!sample || !product) throw new Error('Не найдены сущности пробы и изделия в настройках БД.')
  const selectedNodes = config.constructorRegistration?.selection?.nodeIds ?? config.constructorRegistration?.nodeIds ?? []
  const active = new Set(selectedNodes.filter(nodeId => config.fields.some(field => field.constructorNodeId === nodeId && !field.constructorAutomatic && (values[field.id] ?? '').trim())))
  // Registration always includes the selected sample ancestry, even when only IDs were chosen.
  let cursor: AdminPanelNode | undefined = sample
  const visited = new Set<number>()
  while (cursor && !visited.has(cursor.id)) { visited.add(cursor.id); active.add(cursor.id); cursor = nodes.find(node => node.id === cursor!.parent) }
  const tabs = config.fields.filter(field => field.constructorTabId && (values[field.id] ?? '').trim())
  for (const field of tabs) if (field.constructorNodeId) active.add(field.constructorNodeId)
  const scopes = [...active].map(nodeId => ({ nodeId, tabId: undefined as number | undefined }))
  for (const field of tabs) if (!scopes.some(scope => scope.nodeId === field.constructorNodeId && scope.tabId === field.constructorTabId)) scopes.push({ nodeId: field.constructorNodeId!, tabId: field.constructorTabId })
  // Junctions selected in the tree connect active roots in both directions.
  for (const node of nodes.filter(node => selectedNodes.includes(node.id))) {
    const own = fields.filter(field => field.group === node.id && !field.structure_element && field.name_en !== 'Identifier')
    if (own.length >= 2 && own.every(field => relationTarget(field) && active.has(relationTarget(field)!)) && !active.has(node.id)) { active.add(node.id); scopes.push({ nodeId: node.id, tabId: undefined }) }
  }
  const key = (nodeId: number, tabId?: number) => nodeId + ':' + (tabId || 0)
  const ids = new Map(scopes.map((scope, index) => [key(scope.nodeId, scope.tabId), -index - 1]))
  const draftRecords: OriginDraftRecord[] = scopes.map(scope => {
    const raw = Object.fromEntries(config.fields.filter(field => field.constructorNodeId === scope.nodeId && (field.constructorTabId || 0) === (scope.tabId || 0) && field.constructorFieldId && !field.constructorAutomatic).map(field => [field.constructorFieldId!, values[field.id] ?? '']))
    for (const field of fields.filter(field => field.group === scope.nodeId && (field.structure_element || 0) === (scope.tabId || 0))) {
      const target = relationTarget(field)
      const targetTab = field.relation_target_tab_id ?? field.demo_relation_target_tab_id ?? undefined
      const id = target ? ids.get(key(target, targetTab)) : undefined
      if (id != null && !(target === scope.nodeId && (targetTab || 0) === (scope.tabId || 0))) raw[field.id] = '@record:' + id
    }
    return { id: ids.get(key(scope.nodeId, scope.tabId))!, nodeId: scope.nodeId, tabId: scope.tabId, values: raw }
  })
  const sampleValues = draftRecords.find(draft => draft.nodeId === sample.id && !draft.tabId)!.values
  return { nodeId: sample.id, recordId: ids.get(key(sample.id))!, values: sampleValues, draftRecords, fromSchema: true }
}
