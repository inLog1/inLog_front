/** Return nodes in the same parent-first order used by the visible constructor tree. */
export function nodesInTreeOrder<T extends { id: number; parent: number | null }>(nodes: T[]): T[] {
  const byId = new Map(nodes.map(node => [node.id, node]))
  const roots: T[] = []
  const children = new Map<number, T[]>()
  for (const node of nodes) {
    if (node.parent == null || !byId.has(node.parent)) {
      roots.push(node)
      continue
    }
    const siblings = children.get(node.parent) ?? []
    siblings.push(node)
    children.set(node.parent, siblings)
  }

  const ordered: T[] = []
  const seen = new Set<number>()
  const visit = (node: T) => {
    if (seen.has(node.id)) return
    seen.add(node.id)
    ordered.push(node)
    for (const child of children.get(node.id) ?? []) visit(child)
  }
  for (const root of roots) visit(root)
  // Keep malformed cycles visible at the end rather than dropping their nodes.
  for (const node of nodes) visit(node)
  return ordered
}

