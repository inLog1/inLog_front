import { describe, expect, it } from 'vitest'
import { defaultOrgConfig } from '../../../entities/personnel/model/org-structure'
import { departmentsForExport, headcountValue, tableColumns, visibleDepartmentIds } from './org-registry'

type SampleNode = {
  id: string
  name: string
  code: string
  kindId: string | null
  parentId: string | null
  attributes: Record<string, string>
  directActual: number
  aggregatedActual: number
}

const nodes: SampleNode[] = [
  { id: 'root', name: 'Центр', code: 'C', kindId: 'center', parentId: null, attributes: { note: 'керн' }, directActual: 0, aggregatedActual: 9 },
  { id: 'mid', name: 'Направление', code: 'N', kindId: 'direction', parentId: 'root', attributes: {}, directActual: 0, aggregatedActual: 4 },
  { id: 'lab', name: 'Лаборатория', code: 'L', kindId: 'laboratory', parentId: 'mid', attributes: {}, directActual: 1, aggregatedActual: 2 },
  { id: 'group', name: 'Группа', code: 'G', kindId: 'group', parentId: 'lab', attributes: {}, directActual: 1, aggregatedActual: 1 },
  { id: 'other', name: 'Служба', code: 'S', kindId: 'service', parentId: 'root', attributes: {}, directActual: 0, aggregatedActual: 0 },
]

describe('org registry view', () => {
  it('keeps the name column first and drops the old headcount columns', () => {
    const config = defaultOrgConfig(7)
    expect(tableColumns(config).map((column) => column.id)).toEqual(['name', 'code', 'type'])
  })

  it('searches attributes and keeps the parent path', () => {
    const keep = visibleDepartmentIds(nodes, 'керн', [])
    expect(keep ? [...keep] : []).toEqual(['root'])
  })

  it('keeps ancestors when a type filter matches a nested unit', () => {
    const keep = visibleDepartmentIds(nodes, '', [{ id: 'type', value: 'group' }])
    expect(keep ? [...keep].sort() : []).toEqual(['group', 'lab', 'mid', 'root'])
  })

  it('keeps a parent branch and the path above it', () => {
    const keep = visibleDepartmentIds(nodes, '', [{ id: 'parent', value: 'lab' }])
    expect(keep ? [...keep].sort() : []).toEqual(['group', 'lab', 'mid', 'root'])
  })

  it('sorts each export level by name and still includes a collapsed child', () => {
    const rows = departmentsForExport(nodes, new Set(['root', 'other', 'mid', 'lab']))
    expect(rows.map((node) => node.name)).toEqual(['Центр', 'Направление', 'Лаборатория', 'Служба'])
  })

  it('shows the direct count alone when headcount is limited to the unit', () => {
    expect(headcountValue('nested', 0, 9)).toEqual({ total: 9, direct: 0 })
    expect(headcountValue('direct', 0, 9)).toEqual({ total: 0, direct: null })
  })
})
