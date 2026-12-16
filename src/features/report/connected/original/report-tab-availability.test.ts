import { describe, expect, it } from 'vitest'
import type { AdminPanelNode, AdminPanelNodeTab } from '../../../../entities/admin/model/types'
import { reportTabAvailable, validReportTabs } from './report-tab-availability'

const tab = (id: number, group: number, links: number[] = []): AdminPanelNodeTab => ({ id, group, name_en: String(id), name_ru: String(id), related_structure_elements: links })
const core = tab(11, 1), fluid = tab(12, 1)
const standard = tab(21, 2, [11]), mechanical = tab(22, 2), thermal = tab(23, 2), chemical = tab(24, 2), fluids = tab(25, 2, [12])
const porosity = tab(31, 3, [21]), fluidDensity = tab(32, 3, [25])
const nodes = [
  { id: 1, parent: 0, name_en: 'Sample', name_ru: 'Проба', pre_made_structure_elements: [core, fluid] },
  { id: 2, parent: 1, related_groups: [1], name_en: 'Studies', name_ru: 'Исследования', pre_made_structure_elements: [standard, mechanical, thermal, chemical, fluids] },
  { id: 3, parent: 2, related_groups: [2], name_en: 'Study results', name_ru: 'Параметры', pre_made_structure_elements: [porosity, fluidDensity] },
] as AdminPanelNode[]

describe('report tab connections', () => {
  it('enables only tabs linked to the selected core, then its linked parameters', () => {
    const selected = [core, standard]
    expect(reportTabAvailable(standard, nodes[1], nodes, nodes, selected)).toBe(true)
    for (const item of [mechanical, thermal, chemical, fluids]) expect(reportTabAvailable(item, nodes[1], nodes, nodes, selected)).toBe(false)
    expect(reportTabAvailable(porosity, nodes[2], nodes, nodes, selected)).toBe(true)
    expect(reportTabAvailable(fluidDensity, nodes[2], nodes, nodes, selected)).toBe(false)
  })
  it('enables the fluid path and supports several selected parent tabs', () => {
    expect(reportTabAvailable(fluids, nodes[1], nodes, nodes, [fluid])).toBe(true)
    expect(reportTabAvailable(standard, nodes[1], nodes, nodes, [fluid])).toBe(false)
    expect(reportTabAvailable(standard, nodes[1], nodes, nodes, [core, fluid])).toBe(true)
    expect(reportTabAvailable(fluids, nodes[1], nodes, nodes, [core, fluid])).toBe(true)
  })
  it('cleans dependent selections transitively when changing or clearing a parent', () => {
    expect(validReportTabs(nodes, nodes, [fluid, standard, porosity]).map(item => item.id)).toEqual([12])
    expect(validReportTabs(nodes, nodes, [core, standard, porosity]).map(item => item.id)).toEqual([11, 21, 31])
    expect(validReportTabs(nodes, nodes, [standard, porosity])).toEqual([])
  })
  it('allows unlinked tabs with no upstream tab and enforces links for arbitrary custom tabs', () => {
    expect(reportTabAvailable(mechanical, nodes[1], nodes, nodes, [])).toBe(true)
    expect(reportTabAvailable(mechanical, nodes[1], nodes, nodes, [core])).toBe(false)
    const custom = tab(26, 2, [11, 12])
    expect(reportTabAvailable(custom, nodes[1], nodes, nodes, [fluid])).toBe(true)
    expect(reportTabAvailable(custom, nodes[1], nodes, nodes, [])).toBe(false)
    expect(reportTabAvailable(custom, nodes[1], nodes, [nodes[0]], [core])).toBe(false)
  })
  it('selects all compatible tabs without selecting disconnected tabs', () => {
    expect(validReportTabs(nodes, nodes, [core, fluid, standard, mechanical, thermal, chemical, fluids, porosity, fluidDensity]).map(item => item.id)).toEqual([11, 12, 21, 25, 31, 32])
  })
})

