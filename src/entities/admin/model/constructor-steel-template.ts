import source from './steel-template.json'
import type { ConstructorTemplateDefinition, ConstructorTemplateField, ConstructorTemplateFieldType } from './constructor-template'

export const STEEL_PIPE_TEMPLATE_ID = 'steel-pipe-production'

// The standalone demo uses numeric identifiers. Template keys remain stable while
// materialization assigns fresh IDs for each organization.
const nodeKey = (id: number) => `steel-node-${id}`
const tabKey = (id: number) => `steel-tab-${id}`
const fieldKey = (id: number) => `steel-field-${id}`
const directoryKey = (id: number) => `steel-values-${id}`
const raw = source.contents

function fieldsFor(node: typeof raw.nodes[number]): ConstructorTemplateField[] {
  const fields: ConstructorTemplateField[] = raw.fields.filter(field => field.group === node.id).map(field => {
    const targetTab = 'demo_relation_target_tab_id' in field && typeof field.demo_relation_target_tab_id === 'number'
      ? field.demo_relation_target_tab_id : null
    return {
      key: fieldKey(field.id),
      tabKey: field.structure_element ? tabKey(field.structure_element) : null,
      nameEn: field.name_en,
      nameRu: field.name_ru,
      type: field.type as ConstructorTemplateFieldType,
      directoryKey: field.type === 'dropdown' ? directoryKey(field.id) : null,
      relationNodeKey: field.demo_relation_target_id ? nodeKey(field.demo_relation_target_id) : null,
      relationTabKey: targetTab ? tabKey(targetTab) : null,
      systemRelation: false,
      matchSourceFieldKey: null,
      matchTargetFieldKey: null,
    }
  })
  for (const tab of [null, ...node.tabs.map(item => tabKey(item.id))]) {
    if (fields.some(field => field.tabKey === tab && field.nameEn === 'Identifier')) continue
    fields.unshift({ key: `steel-identifier-${node.id}-${tab ?? 'main'}`, tabKey: tab, nameEn: 'Identifier', nameRu: 'ID', type: 'integer', directoryKey: null, relationNodeKey: null, relationTabKey: null, systemRelation: false, matchSourceFieldKey: null, matchTargetFieldKey: null })
  }
  return fields
}

const directories = raw.fields
  .filter(field => field.type === 'dropdown')
  .map(field => ({
    key: directoryKey(field.id),
    title: field.name_ru,
    description: `Значения поля «${field.name_ru}» конструктора БД.`,
    values: [...field.dropdown_choices],
  }))

export const STEEL_PIPE_TEMPLATE: ConstructorTemplateDefinition = {
  id: STEEL_PIPE_TEMPLATE_ID,
  system: true,
  version: 1,
  industry: 'Металлургическая отрасль',
  title: 'Трубное производство',
  description: 'Заводы, плавки, заготовки, партии труб, пробы и результаты испытаний.',
  payload: {
    directories,
    nodes: raw.nodes.map(node => ({
      key: nodeKey(node.id),
      parentKey: node.parent ? nodeKey(node.parent) : null,
      nameEn: node.name_en,
      nameRu: node.name_ru,
      relatedKeys: node.related_groups.map(nodeKey),
      behaviorProfile: 'steel' as const,
      reportMode: node.demo_report_tab_mode === 'paths' ? 'paths' : 'columns',
      tabs: node.tabs.map(tab => ({
        key: tabKey(tab.id),
        nameEn: tab.name_en,
        nameRu: tab.name_ru,
        relatedTabKeys: tab.related_structure_elements.map(tabKey),
        reportTabMode: node.demo_report_tab_mode === 'paths' ? 'paths' : 'columns',
      })),
      fields: fieldsFor(node),
    })),
  },
}
