import type { AdminPanelNode } from '../../../../entities/admin/model/types'
import { createReportLinkResolver } from './report-link-path'

/** The configured related nodes are alternative entry points to a report node. */
export function reportPathOptions(node: AdminPanelNode, nodes: AdminPanelNode[]): AdminPanelNode[] {
  if (!node.parent) return []
  const ids = node.related_groups?.length ? node.related_groups : [node.parent]
  const byId = new Map(nodes.map(item => [item.id, item]))
  return [...new Set(ids)].flatMap(id => {
    const target = byId.get(id), visited = new Set<number>()
    let current = target
    while (current && !visited.has(current.id)) {
      if (current.id === node.id) return []
      visited.add(current.id)
      current = byId.get(current.parent)
    }
    return target ? [target] : []
  })
}

export function reportNodeAvailable(node: AdminPanelNode, nodes: AdminPanelNode[], selected: ReadonlySet<number>): boolean {
  return !node.parent || hasSelectedRoute(node, nodes, selected) ||
    (!selected.size && !!node.structure_element_fields?.length)
}

function hasSelectedRoute(node: AdminPanelNode, nodes: AdminPanelNode[], selected: ReadonlySet<number>): boolean {
  if (reportPathOptions(node, nodes).some(parent => selected.has(parent.id))) return true
  if (!selected.size) return false
  const linkPath = createReportLinkResolver(nodes)
  return [...selected].some(id => !!linkPath(node.id, id) || !!linkPath(id, node.id))
}

/** Retain descendants that still have an independently selected valid route. */
export function removeReportNode(nodes: AdminPanelNode[], selectedNodes: AdminPanelNode[], removedId: number): Set<number> {
  const allowed = selectedNodes.filter(node => node.id !== removedId)
  const selected = new Set(allowed.filter(node => !node.parent).map(node => node.id))
  // A report can now start at a standalone entity, without selecting its tree
  // ancestors. Preserve a sole remaining explicit entity in that case.
  if (!selected.size && allowed.length === 1 && allowed[0].structure_element_fields?.length) return new Set([allowed[0].id])
  if (!selected.size && !selectedNodes.some(node => !node.parent) && allowed.every(node => node.structure_element_fields?.length)) return new Set(allowed.map(node => node.id))
  let changed = true
  while (changed) {
    changed = false
    for (const node of allowed) if (!selected.has(node.id) && hasSelectedRoute(node, nodes, selected)) {
      selected.add(node.id)
      changed = true
    }
  }
  return selected
}

