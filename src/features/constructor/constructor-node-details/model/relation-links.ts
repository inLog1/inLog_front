import type { AdminPanelNode, AdminPanelNodeTab } from '../../../../entities/admin/model/types'

export type ConstructorRelationKind = 'parent' | 'child' | 'structural' | 'tab'

export type ConstructorRelationLink = {
  kind: ConstructorRelationKind
  nodeId: number
  tabId?: number
  label: string
}

function labelOf(node: AdminPanelNode, language: 'ru' | 'en'): string {
  return language === 'ru' ? node.name_ru || node.name_en : node.name_en || node.name_ru
}

/**
 * Links that already exist on the node. Navigation uses this list and does not add relations.
 */
export function nodeRelationLinks(
  node: AdminPanelNode,
  nodes: readonly AdminPanelNode[],
  language: 'ru' | 'en',
): ConstructorRelationLink[] {
  const byId = new Map(nodes.map((item) => [item.id, item]))
  const links: ConstructorRelationLink[] = []
  const parent = node.parent ? byId.get(node.parent) : undefined
  if (parent && parent.id !== node.id) {
    links.push({ kind: 'parent', nodeId: parent.id, label: labelOf(parent, language) })
  }
  const childIds = new Set<number>()
  for (const item of nodes) {
    if (item.parent !== node.id || item.id === node.id) continue
    childIds.add(item.id)
    links.push({ kind: 'child', nodeId: item.id, label: labelOf(item, language) })
  }
  for (const id of node.related_groups ?? []) {
    if (id === node.id || id === node.parent || childIds.has(id)) continue
    const related = byId.get(id)
    if (!related) continue
    links.push({ kind: 'structural', nodeId: related.id, label: labelOf(related, language) })
  }
  return links
}

export function tabRelationLinks(
  tab: AdminPanelNodeTab,
  nodes: readonly AdminPanelNode[],
  language: 'ru' | 'en',
): ConstructorRelationLink[] {
  const wanted = new Set(tab.related_structure_elements ?? [])
  if (wanted.size === 0) return []
  const links: ConstructorRelationLink[] = []
  for (const node of nodes) {
    for (const item of node.pre_made_structure_elements ?? []) {
      if (item.id == null || !wanted.has(item.id) || item.id === tab.id) continue
      const tabLabel = language === 'ru' ? item.name_ru || item.name_en : item.name_en || item.name_ru
      links.push({
        kind: 'tab',
        nodeId: node.id,
        tabId: item.id,
        label: `${labelOf(node, language)} / ${tabLabel}`,
      })
    }
  }
  return links
}
