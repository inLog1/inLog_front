import type { AdminPanelNode } from '../../../../entities/admin/model/types'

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
  return !node.parent || reportPathOptions(node, nodes).some(parent => selected.has(parent.id))
}

/** Retain descendants that still have an independently selected valid route. */
export function removeReportNode(nodes: AdminPanelNode[], selectedNodes: AdminPanelNode[], removedId: number): Set<number> {
  const allowed = selectedNodes.filter(node => node.id !== removedId)
  const selected = new Set(allowed.filter(node => !node.parent).map(node => node.id))
  let changed = true
  while (changed) {
    changed = false
    for (const node of allowed) if (!selected.has(node.id) && reportNodeAvailable(node, nodes, selected)) {
      selected.add(node.id)
      changed = true
    }
  }
  return selected
}

