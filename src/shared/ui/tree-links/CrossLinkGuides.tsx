import type { CrossLinkSegment } from './tree-cross-links'
import './tree-lines.css'

/** Decorative extra links with endpoint dots; link names remain available on the nodes. */
export default function CrossLinkGuides({ segments, rowCenter, activeNodeId, rowGap = 0, overlay = false }: { segments: CrossLinkSegment[]; rowCenter: number; controlHalfHeight?: number; activeNodeId?: number | null; rowGap?: number; overlay?: boolean }) {
  if (!segments.length) return null
  return <div aria-hidden="true" className={`pointer-events-none absolute inset-0 ${overlay ? 'z-[2]' : 'z-0'}`}>
    {segments.map(({ key, lane, anchor, begins, ends, sourceId, targetId }) => <span key={key} data-tree-link={key}>
      <span className={`tree-link-line absolute w-px ${activeNodeId == null ? '' : activeNodeId === sourceId || activeNodeId === targetId ? 'tree-link-active' : 'tree-link-muted'}`} style={{ left: lane, top: begins ? rowCenter : 0, bottom: ends ? `calc(100% - ${rowCenter}px)` : -rowGap }} />
      {(begins || ends) && <>
        <span className={`tree-link-line absolute h-px ${activeNodeId == null ? '' : activeNodeId === sourceId || activeNodeId === targetId ? 'tree-link-active' : 'tree-link-muted'}`} style={{ left: lane, top: rowCenter, width: Math.max(0, anchor - lane - 2) }} />
        <span className={`tree-link-dot absolute h-[5px] w-[5px] rounded-full ${activeNodeId == null ? '' : activeNodeId === sourceId || activeNodeId === targetId ? 'tree-link-active' : 'tree-link-muted'}`} style={{ left: anchor - 4, top: rowCenter - 2 }} />
      </>}
    </span>)}
  </div>
}
