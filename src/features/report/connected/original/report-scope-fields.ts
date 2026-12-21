import type { AdminPanelGroup, AdminPanelNode } from '../../../../entities/admin/model/types'
import { identifyField } from './connected-report-model'
import { referenceField } from './graph-report-model'
import { ancestorWell } from './hierarchy'
import { legacyIndustryNode } from './domain-behavior'

/** Fields needed to join and label a scope, even when they are not displayed. */
export function requiredReportFields(node: AdminPanelNode, ownFields: AdminPanelGroup[], selectedNodes: AdminPanelNode[]): AdminPanelGroup[] {
  const treeParent = selectedNodes.find(item => item.id === node.parent)
  const legacy = legacyIndustryNode(node)
  const usesWell = legacy && (node.name_en === 'Sample' && treeParent?.name_en === 'Wellbore' || ['Studies', 'Study results'].includes(node.name_en) && ownFields.some(field => field.name_en === 'Well ID'))
  const parent = usesWell ? ancestorWell(selectedNodes, treeParent) : treeParent
  const required = [
    identifyField(ownFields, 'identifier', 'идентификатор'),
    identifyField(ownFields, 'description', 'описание') ?? ownFields.find(field => field.name_en === 'Name' || field.name_ru === 'Название'),
    referenceField(ownFields, parent, node),
    ownFields.find(field => field.name_en === 'Object ID' || field.name_ru === 'Объект исследования'),
    ownFields.find(field => field.name_en === 'Sample ID' || field.name_ru === 'ID пробы'),
    ownFields.find(field => field.name_en === 'Research ID' || field.name_ru === 'ID исследования'),
    legacy && node.name_en === 'Studies' ? ownFields.find(field => field.name_en === 'Category') : undefined,
    ownFields.find(field => field.name_en === 'Wellbore ID' || field.name_ru === 'ID ствола'),
    legacy && node.name_en === 'Well' ? ownFields.find(field => field.name_en === 'Field ID') : undefined,
    ...ownFields.filter(field => field.demo_relation_target_id),
  ]
  return required.filter((field): field is AdminPanelGroup => !!field)
}

