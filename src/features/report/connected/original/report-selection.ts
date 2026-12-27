import type { AdminPanelNode, AdminPanelNodeTab } from '../../../../entities/admin/model/types'
import { sampleTab } from './sample-tabs'
import { nodesInTreeOrder } from './tree-node-order'
import { legacyIndustryNode } from './domain-behavior'
import { createReportLinkResolver } from './report-link-path'

// Sample subtype tabs display stored subtype tables. Restore those underlying
// nodes only when their tabs are selected, so the report can join their rows.
export function reportSelectionNodes(allNodes: AdminPanelNode[], visibleSelection: AdminPanelNode[], tabs: AdminPanelNodeTab[]): AdminPanelNode[] {
  const originals = visibleSelection.map(node => allNodes.find(item => item.id === node.id) ?? node)
  const selected = new Set(originals.map(node => node.id))
  // When both a direct ancestor and a path through an unchecked parent are
  // configured, include the intermediate nodes only for resolving records.
  const explicit = new Set(selected)
  const byId = new Map(allNodes.map(node => [node.id, node]))
  for (const node of [...originals]) {
    const links = node.related_groups ?? []
    if (!links.includes(node.parent) || explicit.has(node.parent)) continue
    const chain: AdminPanelNode[] = []
    const visited = new Set<number>([node.id])
    let cursor = byId.get(node.parent)
    while (cursor && !explicit.has(cursor.id) && !visited.has(cursor.id)) {
      visited.add(cursor.id)
      chain.push(cursor)
      if (cursor.related_groups?.length && !cursor.related_groups.includes(cursor.parent)) { cursor = undefined; break }
      cursor = byId.get(cursor.parent)
    }
    if (!cursor || !explicit.has(cursor.id) || !links.includes(cursor.id)) continue
    for (const intermediate of chain) if (!selected.has(intermediate.id)) {
      originals.push({ ...intermediate, demo_implicit_link: true })
      selected.add(intermediate.id)
    }
  }
  // Join explicitly chosen endpoints over actual constructor reference fields.
  // Intermediates are internal scopes: never check them or add their columns.
  const linkPath = createReportLinkResolver(allNodes)
  if (selected.size < allNodes.length) for (const from of explicit) for (const to of explicit) {
    const path = linkPath(from, to)
    for (const id of path?.slice(1, -1) ?? []) {
      const intermediate = byId.get(id)
      if (!intermediate || selected.has(id)) continue
      originals.push({ ...intermediate, demo_implicit_link: true })
      selected.add(id)
    }
  }
  for (const tab of tabs) {
    const owner = allNodes.find(item => item.id === tab.group)
    const kind = legacyIndustryNode(owner) ? sampleTab(tab.name_en) : undefined
    const node = kind && allNodes.find(item => item.parent === tab.group && item.name_en === kind.entity)
    if (node && selected.has(tab.group) && !selected.has(node.id)) {
      originals.push(node)
      selected.add(node.id)
    }
  }
  const order = new Map(nodesInTreeOrder(allNodes).map((node, index) => [node.id, index]))
  return originals.sort((left, right) => (order.get(left.id) ?? Number.MAX_SAFE_INTEGER) - (order.get(right.id) ?? Number.MAX_SAFE_INTEGER))
}

