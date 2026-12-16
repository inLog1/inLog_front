type Node = { id: number; parent?: number | null; related_groups?: number[] }
type Row = { id: number; depth: number }
export type CrossLinkSegment = { key: string; lane: number; anchor: number; begins: boolean; ends: boolean; endpoint: boolean; sourceId: number; targetId: number }

/** Keep extra links in straight, separate lanes to the left of the hierarchy. */
export function visibleCrossLinkSegments(rows: Row[], nodes: Node[], depthStep = 12): Map<number, CrossLinkSegment[]> {
  const visible = new Map(rows.map((row, index) => [row.id, { ...row, index }]))
  const byId = new Map(nodes.map(node => [node.id, node]))
  const edges: { key: string; start: number; end: number; lane: number; sourceId: number; targetId: number }[] = []
  const pairs = new Set<string>()
  for (const row of rows) {
    const node = byId.get(row.id)
    if (!node) continue
    for (const id of new Set(node.related_groups ?? [])) {
      if (id === node.id || id === node.parent || byId.get(id)?.parent === node.id) continue
      const target = visible.get(id), source = visible.get(node.id)
      if (!target || !source) continue
      const pair = [node.id, id].sort((a, b) => a - b).join(':')
      if (pairs.has(pair)) continue
      pairs.add(pair)
      const start = Math.min(source.index, target.index), end = Math.max(source.index, target.index)
      const used = new Set(edges.filter(edge => edge.start <= end && start <= edge.end).map(edge => edge.lane))
      let lane = 4
      while (used.has(lane)) lane += 3
      edges.push({ key: pair, start, end, lane, sourceId: node.id, targetId: id })
    }
  }
  const result = new Map<number, CrossLinkSegment[]>()
  for (const edge of edges) {
    for (let index = edge.start; index <= edge.end; index++) {
      const row = rows[index]
      const begins = index === edge.start, ends = index === edge.end
      const segment: CrossLinkSegment = { key: edge.key, lane: edge.lane, anchor: 12 + row.depth * depthStep, begins, ends, endpoint: begins || ends, sourceId: edge.sourceId, targetId: edge.targetId }
      result.set(row.id, [...(result.get(row.id) ?? []), segment])
    }
  }
  return result
}
