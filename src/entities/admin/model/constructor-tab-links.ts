export type TabLinkNode = {
  id: number
  parentId: number | null
  relatedIds: readonly number[]
  organizationId: number
}

export type TabLinkTab = {
  id: number
  nodeId: number
  relatedIds: readonly number[]
}

function isUnderNode(
  candidate: TabLinkNode,
  ancestorId: number,
  nodes: readonly TabLinkNode[],
  organizationId: number,
): boolean {
  let cursor: TabLinkNode | undefined = candidate
  const seen = new Set<number>()
  while (cursor && !seen.has(cursor.id)) {
    if (cursor.id === ancestorId) return true
    seen.add(cursor.id)
    if (cursor.parentId == null) return false
    const parentId: number = cursor.parentId
    cursor = nodes.find((node) => node.id === parentId && node.organizationId === organizationId)
  }
  return false
}

/**
 * Parent and structural links, without the node itself and without its descendants.
 * A descendant listed in the structural links is omitted: a tab link follows the node upward.
 */
export function linkedNodes(node: TabLinkNode, nodes: readonly TabLinkNode[]): TabLinkNode[] {
  const allowed = new Set<number>()
  if (node.parentId != null) allowed.add(node.parentId)
  for (const id of node.relatedIds) allowed.add(id)
  const matched = nodes.filter((item) => {
    if (item.organizationId !== node.organizationId || !allowed.has(item.id)) return false
    return !isUnderNode(item, node.id, nodes, node.organizationId)
  })
  if (node.parentId == null) return matched
  const parentId = node.parentId
  return [
    ...matched.filter((item) => item.id === parentId),
    ...matched.filter((item) => item.id !== parentId),
  ]
}

export function linkReaches(tabs: readonly TabLinkTab[], startId: number, targetId: number): boolean {
  const byId = new Map(tabs.map((tab) => [tab.id, tab]))
  const seen = new Set<number>()
  const stack = [startId]
  while (stack.length > 0) {
    const id = stack.pop()
    if (id == null) continue
    if (id === targetId) return true
    if (seen.has(id)) continue
    seen.add(id)
    for (const relatedId of byId.get(id)?.relatedIds ?? []) stack.push(relatedId)
  }
  return false
}

export function changedTabLinkError(
  nodes: readonly TabLinkNode[],
  previous: readonly TabLinkTab[],
  next: readonly TabLinkTab[],
): 'outside' | 'cycle' | null {
  const previousById = new Map(previous.map((tab) => [tab.id, tab]))
  const nextById = new Map(next.map((tab) => [tab.id, tab]))
  const nodesById = new Map(nodes.map((node) => [node.id, node]))
  for (const tab of next) {
    const before = new Set(previousById.get(tab.id)?.relatedIds ?? [])
    const owner = nodesById.get(tab.nodeId)
    const allowed = new Set(owner ? linkedNodes(owner, nodes).map((node) => node.id) : [])
    for (const relatedId of tab.relatedIds) {
      if (before.has(relatedId)) continue
      const target = nextById.get(relatedId) ?? previousById.get(relatedId)
      if (!target || !allowed.has(target.nodeId)) return 'outside'
      if (linkReaches(next, relatedId, tab.id)) return 'cycle'
    }
  }
  return null
}
