import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import CrossLinkGuides from './CrossLinkGuides'
import { visibleCrossLinkSegments } from './tree-cross-links'

const nodes = [
  { id: 1, parent: null, related_groups: [1, 2, 4, 4] },
  { id: 2, parent: 1, related_groups: [1, 3] },
  { id: 3, parent: null, related_groups: [2] },
  { id: 4, parent: null, related_groups: [1] },
]
const rows = nodes.map(node => ({ id: node.id, depth: node.parent ? 1 : 0 }))

describe('visible tree connections', () => {
  it('deduplicates links, excludes hierarchy and separates intersecting lanes', () => {
    const result = visibleCrossLinkSegments(rows, nodes, 24)
    expect([...new Set([...result.values()].flat().map(segment => segment.key))]).toEqual(['1:4', '2:3'])
    expect(result.get(2)?.map(segment => segment.lane)).toEqual([4, 7])
    expect(result.get(2)?.every(segment => segment.anchor === 36)).toBe(true)
    expect([...result.values()].flat().filter(segment => segment.endpoint)).toHaveLength(4)
  })

  it('removes connections to collapsed or filtered endpoints without dangling lines', () => {
    const result = visibleCrossLinkSegments(rows.filter(row => row.id !== 2), nodes, 24)
    expect(result.has(2)).toBe(false)
    expect([...result.values()].flat().every(segment => segment.key === '1:4')).toBe(true)
    expect(visibleCrossLinkSegments([], nodes).size).toBe(0)
  })

  it('spans expanded report details and the row gap, ending at the target header', () => {
    const result = visibleCrossLinkSegments(rows, nodes, 24)
    const middle = renderToStaticMarkup(<CrossLinkGuides segments={result.get(2)!} rowCenter={16} rowGap={2} activeNodeId={1} overlay />)
    expect(middle).toContain('bottom:-2px')
    expect(middle).toContain('tree-link-active')
    expect(middle).toContain('tree-link-muted')
    expect(middle).toContain('pointer-events-none')
    const end = renderToStaticMarkup(<CrossLinkGuides segments={result.get(4)!} rowCenter={16} rowGap={2} />)
    expect(end).toContain('bottom:calc(100% - 16px)')
  })
})
