import { describe, expect, it } from 'vitest'
import { changedTabLinkError, linkedNodes, tabTargetAllowed, type TabLinkNode, type TabLinkTab } from './constructor-tab-links'

function graphNode(
  id: number,
  parentId: number | null,
  relatedIds: number[] = [],
  organizationId = 101,
): TabLinkNode {
  return { id, parentId, relatedIds, organizationId }
}

describe('constructor tab links', () => {
  const field = graphNode(1, null)
  const pad = graphNode(2, 1, [1])
  const well = graphNode(3, 2, [1, 2])
  const nodes = [field, pad, well]

  it('offers the parent once and keeps a structural link that is not a descendant', () => {
    expect(linkedNodes(pad, nodes).map((node) => node.id)).toEqual([1])
    expect(linkedNodes(well, nodes).map((node) => node.id)).toEqual([2, 1])
    expect(linkedNodes(field, nodes)).toEqual([])
  })

  it('drops a descendant that was also stored as a structural link', () => {
    const padWithChild = graphNode(2, 1, [1, 3])
    expect(linkedNodes(padWithChild, [field, padWithChild, well]).map((node) => node.id)).toEqual([1])
  })

  it('ignores a node from another organization', () => {
    const foreign = graphNode(9, null, [], 102)
    const current = graphNode(2, 1, [9])
    expect(linkedNodes(current, [field, current, foreign]).map((node) => node.id)).toEqual([1])
  })

  it('rejects a new link outside the parent and related nodes, and a cycle', () => {
    const left = graphNode(4, null, [5])
    const right = graphNode(5, null, [4])
    const peerNodes = [left, right]
    const leftTab: TabLinkTab = { id: 10, nodeId: 4, relatedIds: [] }
    const rightTab: TabLinkTab = { id: 11, nodeId: 5, relatedIds: [] }
    expect(changedTabLinkError(peerNodes, [leftTab, rightTab], [
      { ...leftTab, relatedIds: [11] },
      rightTab,
    ])).toBeNull()
    expect(changedTabLinkError(peerNodes, [leftTab, rightTab], [
      leftTab,
      { ...rightTab, relatedIds: [99] },
    ])).toBe('outside')
    expect(changedTabLinkError(nodes, [], [
      { id: 7, nodeId: 2, relatedIds: [8] },
      { id: 8, nodeId: 3, relatedIds: [] },
    ])).toBe('outside')
    const forward = changedTabLinkError(peerNodes, [leftTab, rightTab], [
      { ...leftTab, relatedIds: [11] },
      rightTab,
    ])
    expect(forward).toBeNull()
    expect(changedTabLinkError(peerNodes, [
      { ...leftTab, relatedIds: [11] },
      rightTab,
    ], [
      { ...leftTab, relatedIds: [11] },
      { ...rightTab, relatedIds: [10] },
    ])).toBe('cycle')
  })

  it('allows another tab of the same node and rejects a self link or a descendant', () => {
    const heat = graphNode(3, null)
    const control: TabLinkTab = { id: 1, nodeId: 3, relatedIds: [] }
    const chemistry: TabLinkTab = { id: 12, nodeId: 3, relatedIds: [] }
    expect(tabTargetAllowed(heat, heat.id, [heat])).toBe(true)
    expect(changedTabLinkError([heat], [control, chemistry], [
      control,
      { ...chemistry, relatedIds: [1] },
    ])).toBeNull()
    expect(changedTabLinkError([heat], [control, chemistry], [
      { ...control, relatedIds: [1] },
      chemistry,
    ])).toBe('outside')
    expect(changedTabLinkError([heat], [control, chemistry], [
      { ...control, relatedIds: [12] },
      { ...chemistry, relatedIds: [1] },
    ])).toBe('cycle')
    const child = graphNode(4, 3)
    const childTab: TabLinkTab = { id: 20, nodeId: 4, relatedIds: [] }
    expect(changedTabLinkError([heat, child], [control, childTab], [
      { ...control, relatedIds: [20] },
      childTab,
    ])).toBe('outside')
  })

  it('keeps an already saved link when the same list is sent again', () => {
    const saved: TabLinkTab = { id: 10, nodeId: 4, relatedIds: [11] }
    const other: TabLinkTab = { id: 11, nodeId: 8, relatedIds: [] }
    expect(changedTabLinkError(
      [graphNode(4, null), graphNode(8, null)],
      [saved, other],
      [saved, other],
    )).toBeNull()
  })
})
