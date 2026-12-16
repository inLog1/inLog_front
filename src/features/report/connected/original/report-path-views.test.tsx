import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { AdminPanelGroup, AdminPanelNode, AdminPanelNodeTab } from '../../../../entities/admin/model/types'
import { reportPathViews } from './report-path-views'
import ReportPathSwitcher from './ReportPathSwitcher'

const core = { id: 11, group: 1, name_en: 'Sample subtype: core', name_ru: 'Керн' }
const fluid = { id: 12, group: 1, name_en: 'Sample subtype: fluid', name_ru: 'Флюид' }
const coreStudy = { id: 21, group: 4, name_en: 'custom study', name_ru: 'Особые', related_structure_elements: [11] }
const fluidStudy = { id: 22, group: 4, name_en: 'other study', name_ru: 'Другие', related_structure_elements: [12] }
const commonResult = { id: 31, group: 5, name_en: 'custom result', name_ru: 'Результат', related_structure_elements: [21, 22] }
const tabs = [core, fluid, coreStudy, fluidStudy, commonResult] as AdminPanelNodeTab[]
const nodes = [
  { id: 1, parent: 0, name_en: 'Sample', name_ru: 'Проба' },
  { id: 2, parent: 1, name_en: 'Core', name_ru: 'Керн' },
  { id: 3, parent: 1, name_en: 'Fluids', name_ru: 'Флюид' },
  { id: 4, parent: 1, related_groups: [1], name_en: 'Studies', name_ru: 'Исследования' },
  { id: 5, parent: 4, related_groups: [4], name_en: 'Study results', name_ru: 'Параметры' },
] as AdminPanelNode[]
const columns = [
  { id: 1, group: 1, name_en: 'Name', name_ru: 'Название' },
  { id: 2, group: 2, parent_tab: 11, name_en: 'Core field', name_ru: 'Керн' },
  { id: 3, group: 3, parent_tab: 12, name_en: 'Fluid field', name_ru: 'Флюид' },
  { id: 4, group: 4, parent_tab: 21, name_en: 'Core study', name_ru: 'Особые' },
  { id: 5, group: 4, parent_tab: 22, name_en: 'Fluid study', name_ru: 'Другие' },
  { id: 6, group: 5, parent_tab: 31, name_en: 'Shared result', name_ru: 'Результат' },
] as AdminPanelGroup[]

describe('report specimen paths', () => {
  it('follows configured tab links, retaining shared fields and views linked to both paths', () => {
    const paths = reportPathViews(nodes, tabs, columns)
    expect(paths.map(path => path.name)).toEqual(['Керн → Особые', 'Флюид → Другие'])
    expect(paths[0].tabs.map(item => item.id)).toEqual([11, 21, 31])
    expect(paths[1].tabs.map(item => item.id)).toEqual([12, 22, 31])
    expect(paths[0].columns.map(item => item.id)).toEqual([1, 2, 4, 6])
    expect(paths[1].columns.map(item => item.id)).toEqual([1, 3, 5, 6])
    expect(paths[0].nodes.map(item => item.id)).not.toContain(3)
    expect(paths[1].nodes.map(item => item.id)).not.toContain(2)
    expect(reportPathViews(nodes, [core], columns).map(path => path.name)).toEqual(['Керн'])
  })
  it('renders a labelled switcher with counts and the selected state', () => {
    const paths = reportPathViews(nodes, tabs, columns).map(path => ({ ...path, count: 2 }))
    const html = renderToStaticMarkup(<ReportPathSwitcher paths={paths} selected={paths[1].id} onSelect={vi.fn()} />)
    expect(html).toContain('aria-label="Путь отчёта"')
    expect(html).toContain('aria-pressed="false"')
    expect(html).toContain('aria-pressed="true"')
    expect(html).toContain('Керн')
    expect(html).toContain('Флюид')
    expect(renderToStaticMarkup(<ReportPathSwitcher paths={[paths[0]]} selected={paths[0].id} onSelect={vi.fn()} />)).toBe('')
  })
  it('supports five linked branch levels and retains compatible column groups', () => {
    const extendedNodes = Array.from({ length: 5 }, (_, i) => ({ id: 100 + i, parent: i ? 99 + i : 0, name_en: `Level ${i}`, name_ru: `Уровень ${i}`, demo_report_tab_mode: 'paths' })) as AdminPanelNode[]
    const extendedTabs = extendedNodes.flatMap((node, i) => [0, 1].map(j => ({ id: 200 + i * 2 + j, group: node.id, name_en: `L${i}-${j}`, name_ru: `Выбор ${i}-${j}`, related_structure_elements: i ? [200 + (i - 1) * 2, 201 + (i - 1) * 2] : [] }))) as AdminPanelNodeTab[]
    const parameterNode = { id: 200, parent: 104, name_en: 'Measurements', name_ru: 'Показатели', demo_report_tab_mode: 'columns' } as AdminPanelNode
    const parameterTabs = [301, 302].map(id => ({ id, group: 200, name_en: String(id), name_ru: String(id), related_structure_elements: [208, 209] })) as AdminPanelNodeTab[]
    const all = reportPathViews([...extendedNodes, parameterNode], [...extendedTabs, ...parameterTabs], [])
    expect(all).toHaveLength(32)
    expect(all.every(path => path.segments.length === 5 && path.tabs.some(tab => tab.id === 301) && path.tabs.some(tab => tab.id === 302))).toBe(true)
    const chosen = all[0]
    const html = renderToStaticMarkup(<ReportPathSwitcher paths={all.map(path => ({ ...path, count: 0 }))} selected={chosen.id} onSelect={vi.fn()} />)
    for (let level = 0; level < 5; level++) expect(html).toContain(`Уровень ${level}`)
    const columnNodes = extendedNodes.map((node, index) => index === 3 ? { ...node, demo_report_tab_mode: 'columns' as const } : node)
    const grouped = reportPathViews([...columnNodes, parameterNode], [...extendedTabs, ...parameterTabs], [])
    expect(grouped).toHaveLength(16)
    expect(grouped.every(path => path.tabs.some(tab => tab.id === 206) && path.tabs.some(tab => tab.id === 207))).toBe(true)
  })
})

