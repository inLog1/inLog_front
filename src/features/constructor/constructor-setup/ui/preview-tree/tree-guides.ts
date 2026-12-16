type Node = { id: number; parent: number | null }
export const TREE_ROW_CENTER = 20
export type GuideLane = { depth: number; extendsPastRow: boolean }

/** Structural hierarchy only; configured cross-links are presented separately. */
export function buildTreeGuideMap(nodes: Node[]): Map<number, GuideLane[]> {
  const byId = new Map(nodes.map(node => [node.id, node]))
  const previous = new Map<number | null, number>()
  const hasNext = new Set<number>()
  for (const node of nodes) {
    const last = previous.get(node.parent)
    if (last != null) hasNext.add(last)
    previous.set(node.parent, node.id)
  }
  const result = new Map<number, GuideLane[]>()
  for (const node of nodes) {
    const chain: Node[] = []
    const seen = new Set<number>()
    let current: Node | undefined = node
    while (current && !seen.has(current.id)) {
      seen.add(current.id)
      chain.unshift(current)
      current = current.parent == null ? undefined : byId.get(current.parent)
    }
    const lanes: GuideLane[] = []
    for (let depth = 0; depth < chain.length - 1; depth++) {
      const next = hasNext.has(chain[depth + 1].id)
      if (next || depth === chain.length - 2) lanes.push({ depth, extendsPastRow: next })
    }
    result.set(node.id, lanes)
  }
  return result
}
export function treeGuideLanes(nodeId: number, nodes: Node[]): GuideLane[] {
  return buildTreeGuideMap(nodes).get(nodeId) ?? []
}

