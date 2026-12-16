import type { AdminPanelGroup, AdminPanelNode } from '../../../../entities/admin/model/types'
import { orderHierarchyColumns } from './column-order'
import { ancestorWell } from './hierarchy'
import { legacyIndustryNode } from './domain-behavior'

/** The report tree uses the same visible fields and order as the constructor. */
export function reportNodeFields(columns: AdminPanelGroup[], node: AdminPanelNode, nodes: AdminPanelNode[]): AdminPanelGroup[] {
  const legacy = legacyIndustryNode(node)
  if (legacy && ['Studies', 'Study results'].includes(node.name_en)) return []
  const parent = nodes.find(item => item.id === node.parent)
  const well = legacy && node.name_en === 'Sample' ? ancestorWell(nodes, parent) : undefined
  const field = legacy && node.name_en === 'Well' ? nodes.find(item => item.id === parent?.parent && ['Field', 'Field (example)'].includes(item.name_en)) : undefined
  return orderHierarchyColumns(columns.filter(column => !column.structure_element)
    .filter(column => !(column as AdminPanelGroup & { demo_legacy_measurement?: boolean }).demo_legacy_measurement)
    .filter(column => !(legacy && node.name_en === 'Sample' && column.name_en === 'Sample kind'))
    .filter(column => !(legacy && node.name_en === 'Sample' && column.name_en === 'Well ID' && well && !(node.related_groups ?? []).includes(well.id)))
    .filter(column => !(legacy && node.name_en === 'Well' && column.name_en === 'Field ID' && field && !(node.related_groups ?? []).includes(field.id)))
    .map(column => column.name_en === 'Identifier' ? { ...column, name_ru: 'ID' } : column), node.name_en, node.demo_behavior_profile)
}

