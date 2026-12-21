import type { AdminPanelNode, AdminPanelNodeTab } from '../../../../entities/admin/model/types'
import { reportPathOptions } from './report-paths'

/** Match tabs by configured links. An unlinked tab belongs to the node itself,
 * so it cannot be combined with an explicitly selected upstream tab. */
export function reportTabAvailable(tab: AdminPanelNodeTab, node: AdminPanelNode, nodes: AdminPanelNode[], selectedNodes: AdminPanelNode[], selectedTabs: AdminPanelNodeTab[]): boolean {
  if (!selectedNodes.some(item => item.id === node.id)) return false
  const linkedIds = tab.related_structure_elements ?? []
  const selectedIds = new Set(selectedTabs.map(item => item.id))
  if (linkedIds.length) return linkedIds.some(id => selectedIds.has(id))
  const parentIds = new Set(reportPathOptions(node, nodes).map(parent => parent.id))
  return !selectedTabs.some(item => parentIds.has(item.parent_node ?? item.group))
}

/** Remove invalid dependent selections, including transitive dependencies. */
export function validReportTabs(nodes: AdminPanelNode[], selectedNodes: AdminPanelNode[], selectedTabs: AdminPanelNodeTab[]): AdminPanelNodeTab[] {
  let remaining = selectedTabs
  for (;;) {
    const next = remaining.filter(tab => {
      const node = nodes.find(item => item.id === (tab.parent_node ?? tab.group))
      return !!node && reportTabAvailable(tab, node, nodes, selectedNodes, remaining)
    })
    if (next.length === remaining.length) return remaining
    remaining = next
  }
}

