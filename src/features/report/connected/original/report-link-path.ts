import type { AdminPanelField, AdminPanelNode } from '../../../../entities/admin/model/types'

type RelationField = AdminPanelField & {
  demo_relation_target_id?: number | null
  relation_target_ids?: number[]
  relation_target_tab_id?: number | null
  demo_relation_target_tab_id?: number | null
}
type Edge = { fieldId: number; from: number; to: number }

/** Only real, scalar node-to-node references can be used for an implicit join.
 * A tree position, a name, a tab reference or a polymorphic reference is not a
 * proof of a record-level connection. Parallel fields remain separate edges. */
function relationEdges(nodes: AdminPanelNode[]): Map<number, Edge[]> {
  const byId = new Map(nodes.map(node => [node.id, node]))
  return new Map(nodes.map(node => [node.id, (node.structure_element_fields ?? []).flatMap((field: RelationField) => {
    const targetId = field.demo_relation_target_id ?? field.relation_target_id
    const target = targetId == null ? undefined : byId.get(targetId)
    if (!target || target.id === node.id || target.organization !== node.organization ||
      field.group !== node.id || field.structure_element ||
      field.relation_target_tab_id != null || field.demo_relation_target_tab_id != null ||
      (field.relation_target_ids?.length ?? 0) > 1) return []
    return [{ fieldId: field.id, from: node.id, to: target.id }]
  })]))
}

/** Find one route, then exclude each edge in turn to detect any alternative.
 * This is bounded by graph size, handles cycles and does not pick a shortest
 * path when another legitimate relation path exists. */
export function createReportLinkResolver(nodes: AdminPanelNode[]) {
  const edges = relationEdges(nodes)
  return (from: number, to: number): number[] | undefined => {
    if (from === to) return undefined
    const find = (excluded?: Edge): Edge[] | undefined => {
      const visited = new Set([from])
      const queue: { nodeId: number; path: Edge[] }[] = [{ nodeId: from, path: [] }]
      for (let index = 0; index < queue.length; index++) {
        const { nodeId, path } = queue[index]
        for (const edge of edges.get(nodeId) ?? []) {
          if (edge === excluded || visited.has(edge.to)) continue
          const next = [...path, edge]
          if (edge.to === to) return next
          visited.add(edge.to)
          queue.push({ nodeId: edge.to, path: next })
        }
      }
      return undefined
    }
    const path = find()
    if (!path || path.some(edge => find(edge))) return undefined
    return [from, ...path.map(edge => edge.to)]
  }
}
