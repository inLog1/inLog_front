import { describe, expect, it } from 'vitest'
import type { AdminPanelNode } from '../../../../entities/admin/model/types'
import { removeReportNode, reportNodeAvailable, reportPathOptions } from './report-paths'
import { reportSelectionNodes } from './report-selection'

const node = (id: number, parent: number, name_en: string, name_ru: string, related_groups: number[]): AdminPanelNode => ({ id, parent, name_en, name_ru, organization: 101, related_groups })
const nodes = [node(1, 0, 'Field', 'Месторождение', []), node(2, 1, 'Well pad', 'Куст', [1]), node(3, 2, 'Well', 'Скважина', [2]), node(4, 3, 'Wellbore', 'Ствол', [3]), node(5, 4, 'Sample', 'Проба', [3, 4]), node(6, 5, 'Studies', 'Исследования', [5]), node(7, 6, 'Study results', 'Параметры', [6])]

describe('report selection paths', () => {
  it('accepts any configured selected parent and still rejects absent routes', () => {
    expect(reportPathOptions(nodes[4], nodes).map(item => item.name_ru)).toEqual(['Скважина', 'Ствол'])
    expect(reportNodeAvailable(nodes[4], nodes, new Set([3]))).toBe(true)
    expect(reportNodeAvailable(nodes[4], nodes, new Set([4]))).toBe(true)
    expect(reportNodeAvailable(nodes[4], nodes, new Set([1, 2]))).toBe(false)
    expect(reportNodeAvailable({ ...nodes[4], related_groups: [4] }, nodes, new Set([3]))).toBe(false)
  })
  it('retains downstream selections when another valid route survives', () => {
    expect([...removeReportNode(nodes, nodes, 4)]).toEqual([1, 2, 3, 5, 6, 7])
    expect([...removeReportNode(nodes, nodes, 3)]).toEqual([1, 2])
    const onlyBorehole = nodes.map(item => item.id === 5 ? { ...item, related_groups: [4] } : item)
    expect([...removeReportNode(onlyBorehole, onlyBorehole, 4)]).toEqual([1, 2, 3])
  })
  it('adds an unselected borehole only as an internal join when needed', () => {
    const selected = reportSelectionNodes(nodes, [nodes[0], nodes[1], nodes[2], nodes[4]], [])
    expect(selected.find(item => item.id === 4)?.demo_implicit_link).toBe(true)
    const explicit = reportSelectionNodes(nodes, [nodes[0], nodes[1], nodes[2], nodes[3], nodes[4]], [])
    expect(explicit.find(item => item.id === 4)?.demo_implicit_link).toBeUndefined()
    const directOnly = nodes.map(item => item.id === 5 ? { ...item, related_groups: [3] } : item)
    expect(reportSelectionNodes(directOnly, [directOnly[0], directOnly[1], directOnly[2], directOnly[4]], []).some(item => item.id === 4)).toBe(false)
  })
  it('applies the same route handling to a well connected directly to a field', () => {
    const withDirectField = nodes.map(item => item.id === 3 ? { ...item, related_groups: [1, 2] } : item)
    expect(reportNodeAvailable(withDirectField[2], withDirectField, new Set([1]))).toBe(true)
    expect([...removeReportNode(withDirectField, withDirectField, 2)]).toEqual([1, 3, 4, 5, 6, 7])
    const selected = reportSelectionNodes(withDirectField, [withDirectField[0], withDirectField[2], withDirectField[4]], [])
    expect(selected.find(item => item.id === 2)?.demo_implicit_link).toBe(true)
    expect(selected.find(item => item.id === 4)?.demo_implicit_link).toBe(true)
  })
  it('does not keep a circular pair after its only root is removed', () => {
    const cyclic = [node(1, 0, 'Root', 'Корень', []), node(2, 1, 'A', 'A', [1, 3]), node(3, 1, 'B', 'B', [1, 2])]
    expect([...removeReportNode(cyclic, cyclic, 1)]).toEqual([])
  })
})

