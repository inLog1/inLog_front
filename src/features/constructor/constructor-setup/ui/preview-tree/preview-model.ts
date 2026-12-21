import type { ConstructorTemplatePreview } from '../../../../../entities/admin/model/constructor-template-preview'

export type PreviewTreeNode = {
  id: number
  parentId: number | null
  name: string
  kind: 'node' | 'tab'
  relatedNodeIds: number[]
  links: string[]
  fields: Array<{ name: string; type: string }>
  tabs: ConstructorTemplatePreview['nodes'][number]['tabs']
}

/** Keep relation identity independent of display names and organization-specific IDs. */
export function previewTreeNodes(nodes: ConstructorTemplatePreview['nodes']): PreviewTreeNode[] {
  const ids = new Map(nodes.map((node, index) => [node.key, index + 1]))
  return nodes.map(node => ({
    id: ids.get(node.key)!,
    parentId: node.parentKey ? ids.get(node.parentKey) ?? null : null,
    name: node.name,
    kind: 'node',
    relatedNodeIds: node.relatedKeys.flatMap(key => ids.get(key) ?? []),
    links: [],
    fields: node.fields,
    tabs: node.tabs,
  }))
}

/** Put every tab on its own tree row, including tabs backed by subtype tables. */
export function templatePreviewRows(nodes: PreviewTreeNode[]): { node: PreviewTreeNode; depth: number }[] {
  const rows: { node: PreviewTreeNode; depth: number }[] = []
  const seen = new Set<number>()
  let syntheticId = Math.min(0, ...nodes.map(node => node.id)) - 1
  const visit = (node: PreviewTreeNode, depth: number) => {
    if (seen.has(node.id)) return
    seen.add(node.id); rows.push({ node, depth })
    for (const tab of node.tabs) {
      rows.push({ depth: depth + 1, node: { id: syntheticId--, parentId: node.id, name: tab.name, kind: 'tab', fields: tab.fields, tabs: [], relatedNodeIds: [], links: tab.links } })
    }
    nodes.filter(child => child.parentId === node.id).forEach(child => visit(child, depth + 1))
  }
  nodes.filter(node => node.parentId == null || !nodes.some(parent => parent.id === node.parentId)).forEach(node => visit(node, 0))
  return rows
}
