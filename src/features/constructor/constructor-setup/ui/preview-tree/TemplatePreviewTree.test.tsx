import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { ConstructorTemplatePreview } from '../../../../../entities/admin/model/constructor-template-preview'
import TemplatePreviewTree from './TemplatePreviewTree'
import { previewTreeNodes, templatePreviewRows } from './preview-model'
import { visibleCrossLinkSegments } from './tree-cross-links'

const nodes: ConstructorTemplatePreview['nodes'] = [
  { key: 'plant', parentKey: null, relatedKeys: [], name: 'Источник', links: [], fields: [], tabs: [] },
  { key: 'product', parentKey: 'plant', relatedKeys: ['plant', 'heat'], name: 'Изделие', links: ['Источник', 'Источник'], fields: [{ name: 'Номер', type: 'string' }], tabs: [
    { key: 'result', name: 'Растяжение', links: ['Испытания → МиП'], fields: [{ name: 'Прочность', type: 'decimal' }] },
  ] },
  { key: 'heat', parentKey: null, relatedKeys: [], name: 'Источник', links: [], fields: [], tabs: [] },
]

describe('template preview lines from the original demo', () => {
  it('joins extra links by keys even when two nodes have the same name', () => {
    const mapped = previewTreeNodes(nodes)
    const rows = templatePreviewRows(mapped)
    const segments = visibleCrossLinkSegments(rows.map(({ node, depth }) => ({ id: node.id, depth })), rows.map(({ node }) => ({ id: node.id, parent: node.parentId, related_groups: node.relatedNodeIds })))
    const product = mapped[1], heat = mapped[2]
    expect(segments.get(product.id)).toHaveLength(1)
    expect(segments.get(product.id)?.[0]).toMatchObject({ sourceId: product.id, targetId: heat.id, begins: true })
    expect(segments.get(heat.id)?.[0].ends).toBe(true)
    const tab = rows.find(({ node }) => node.kind === 'tab')!
    expect(segments.get(tab.node.id)?.[0]).toMatchObject({ begins: false, ends: false })
  })

  it('renders hierarchy, extra-link lines and endpoint dots instead of textual node links', () => {
    const html = renderToStaticMarkup(<TemplatePreviewTree nodes={previewTreeNodes(nodes)} />)
    expect(html).toContain('tree-hierarchy-line')
    expect(html).toContain('tree-link-line')
    expect(html).toContain('tree-link-dot')
    expect(html).not.toContain('Связи:')
    expect(html).toContain('data-template-kind="tab"')
    expect(html).toContain('Испытания → МиП')
    expect(html).toContain('Прочность')
    expect(templatePreviewRows(previewTreeNodes(nodes)).map(row => row.depth)).toEqual([0, 1, 2, 0])
  })
})
