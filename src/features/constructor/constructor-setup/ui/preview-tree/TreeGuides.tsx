import { treeGuideLanes, type GuideLane } from './tree-guides'
import './tree-lines.css'

export default function TreeGuides({ nodeId, nodes, depth, expanded, hasChildren, rowCenter, prepared, checkbox = false, hasOpenDetails = false, controlHalfHeight = 8 }: {
  nodeId: number; nodes: { id: number; parent: number | null }[]; depth: number; expanded: boolean; hasChildren: boolean; rowCenter: number; prepared?: GuideLane[]; checkbox?: boolean; hasOpenDetails?: boolean; controlHalfHeight?: number
}) {
  const lanes = prepared ?? treeGuideLanes(nodeId, nodes)
  const step = 12, firstLane = checkbox ? 20 : 16
  const branchWidth = checkbox ? 4 : 8
  return <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0">
    {lanes.map(lane => <span key={lane.depth} className="tree-hierarchy-line absolute top-0 w-px" style={{ left: firstLane + lane.depth * step, height: lane.extendsPastRow ? '100%' : rowCenter }} />)}
    {depth > 0 && lanes.length > 0 && <span className="tree-hierarchy-line absolute h-px" style={{ left: firstLane + (depth - 1) * step, top: rowCenter, width: branchWidth }} />}
    {(hasChildren && expanded || hasOpenDetails) && <span className="tree-hierarchy-line absolute bottom-0 w-px" style={{ left: firstLane + depth * step, top: rowCenter + (checkbox ? controlHalfHeight : 0) }} />}
  </div>
}
