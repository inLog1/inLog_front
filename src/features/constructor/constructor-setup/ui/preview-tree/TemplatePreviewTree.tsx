import { FolderTree, Layers, Link2 } from 'lucide-react'
import TreeGuides from './TreeGuides'
import CrossLinkGuides from './CrossLinkGuides'
import { templatePreviewRows, type PreviewTreeNode } from './preview-model'
import { buildTreeGuideMap } from './tree-guides'
import { visibleCrossLinkSegments } from './tree-cross-links'

function TabLinks({ links }: { links: string[] }) {
  if (!links.length) return null
  return <span className="inline-flex flex-wrap items-center gap-1 text-xs font-normal text-primary" aria-label={`Связана с вкладкой: ${links.join(', ')}`}><Link2 aria-hidden="true" className="h-3 w-3" />{links.join(' · ')}</span>
}

export default function TemplatePreviewTree({ nodes }: { nodes: PreviewTreeNode[] }) {
  const rows = templatePreviewRows(nodes)
  const treeNodes = rows.map(({ node }) => ({ id: node.id, parent: node.parentId, related_groups: node.relatedNodeIds }))
  const guides = buildTreeGuideMap(treeNodes)
  const crossLinks = visibleCrossLinkSegments(rows.map(({ node, depth }) => ({ id: node.id, depth })), treeNodes)
  return <div role="tree" aria-label="Структура шаблона" className="min-w-max">
    {rows.map(({ node, depth }) => <div key={node.id} role="treeitem" aria-level={depth + 1} data-template-kind={node.kind} className="relative">
      <TreeGuides nodeId={node.id} nodes={treeNodes} prepared={guides.get(node.id)} depth={depth} expanded hasChildren={treeNodes.some(item => item.parent === node.id)} rowCenter={16} checkbox controlHalfHeight={8} />
      <CrossLinkGuides segments={crossLinks.get(node.id) ?? []} rowCenter={16} controlHalfHeight={8} />
      <div className="relative" style={{ paddingLeft: `${12 + depth * 12}px` }}>
        <div className="flex min-h-8 items-center gap-1.5 text-sm">
          {node.kind === 'tab' ? <><Layers aria-hidden="true" className="h-4 w-4 shrink-0 bg-background text-primary" /><span className="inline-flex items-center gap-1.5 rounded-md bg-primary/10 px-2 py-1 text-xs font-semibold text-primary"><span className="text-[10px] font-medium uppercase opacity-75">Вкладка</span>{node.name}</span></> : <><FolderTree aria-hidden="true" className="h-4 w-4 shrink-0 bg-background text-muted-foreground" /><span className="font-medium">{node.name}</span></>}
          <TabLinks links={node.links} />
        </div>
        {node.fields.length > 0 && <p className="max-w-xl pb-1 pl-5 text-xs leading-5 text-muted-foreground">Поля: {node.fields.map(field => field.name).join(' · ')}</p>}
      </div>
    </div>)}
  </div>
}
