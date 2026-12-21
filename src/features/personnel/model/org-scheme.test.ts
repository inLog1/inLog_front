import { describe, expect, it } from 'vitest'
import type { OrgStructureConfig } from '../../../entities/personnel/model/org-structure'
import type { OrgStructureSnapshot } from '../../../entities/personnel/model/personnelApi'
import {
  SCHEME_GAP_X,
  SCHEME_NODE_HEIGHT,
  SCHEME_NODE_WIDTH,
  autoLayout,
  buildSchemeItems,
  defaultCollapsed,
  expandAncestors,
  peopleAtWorkplace,
  peopleInDepartment,
  resolveSchemePositions,
  schemeAddParentId,
  schemeEdges,
  searchScheme,
  visibleSchemeItems,
  type SchemeEmployee,
  type SchemeItem,
} from './org-scheme'

const config = {
  nodeTypes: [
    { id: 'lab', label: 'Лаборатория' },
    { id: 'dep', label: 'Отдел' },
  ],
} as OrgStructureConfig

function department(id: string, name: string, parentId: string | null, extra: Partial<OrgStructureSnapshot['nodes'][number]> = {}): OrgStructureSnapshot['nodes'][number] {
  return {
    id,
    name,
    code: id.toUpperCase(),
    kindId: parentId ? 'dep' : 'lab',
    parentId,
    revision: 1,
    archived: false,
    staffCount: null,
    attributes: {},
    directActual: 0,
    aggregatedActual: 0,
    aggregatedStaff: null,
    occupancy: null,
    childDepartments: 0,
    workplaceCount: 0,
    employeeCount: 0,
    ...extra,
  }
}

function seat(id: string, name: string, departmentId: string | null): OrgStructureSnapshot['workplaces'][number] {
  return { id, name, departmentId, revision: 1, archived: false }
}

function person(id: string, name: string, departmentIds: string[], workplaceIds: string[] = [], position = ''): SchemeEmployee {
  const [lastName = '', firstName = ''] = name.split(' ')
  return { id, name, lastName, firstName, position, photo: null, departmentIds, workplaceIds }
}

function tree(): SchemeItem[] {
  return buildSchemeItems(config, [
    department('root', 'Центр', null),
    department('left', 'Исследования', 'root'),
    department('right', 'Фонды', 'root'),
    department('deep', 'Группа', 'left'),
  ], [seat('seat-a', 'Стол 1', 'left')], 'Рабочее место')
}

describe('org scheme graph', () => {
  it('builds department and workplace nodes from the working hierarchy', () => {
    const items = tree()
    expect(items.map((item) => item.key)).toEqual([
      'department:root',
      'department:left',
      'department:right',
      'department:deep',
      'workplace:seat-a',
    ])
    expect(items.find((item) => item.id === 'left')).toMatchObject({ parentKey: 'department:root', typeLabel: 'Отдел', hasChildren: true })
    expect(items.find((item) => item.id === 'seat-a')).toMatchObject({ parentKey: 'department:left', kind: 'workplace', typeLabel: 'Рабочее место' })
    expect(schemeAddParentId(items.find((item) => item.id === 'deep')!)).toBe('deep')
    expect(schemeAddParentId(items.find((item) => item.id === 'seat-a')!)).toBe('left')
    const visible = visibleSchemeItems(items, new Set())
    expect(schemeEdges(visible).map((edge) => `${edge.source}->${edge.target}`)).toEqual([
      'department:root->department:left',
      'department:root->department:right',
      'department:left->department:deep',
      'department:left->workplace:seat-a',
    ])
  })

  it('hides a collapsed branch together with its lines and keeps the records', () => {
    const items = tree()
    const visible = visibleSchemeItems(items, new Set(['department:left']))
    expect(visible.map((item) => item.id)).toEqual(['root', 'left', 'right'])
    expect(schemeEdges(visible).map((edge) => edge.target)).toEqual(['department:left', 'department:right'])
    expect(items.find((item) => item.id === 'deep')).toBeTruthy()
  })

  it('places children one card to the right and stacks siblings without overlap', () => {
    const items = tree()
    const positions = autoLayout(visibleSchemeItems(items, new Set()))
    const root = positions.get('department:root')
    const left = positions.get('department:left')
    const right = positions.get('department:right')
    const deep = positions.get('department:deep')
    const seatPosition = positions.get('workplace:seat-a')
    expect(left && root && left.x - root.x).toBe(SCHEME_NODE_WIDTH + SCHEME_GAP_X)
    expect(deep && left && deep.x - left.x).toBe(SCHEME_NODE_WIDTH + SCHEME_GAP_X)
    expect(right && left && right.y > left.y).toBe(true)
    const boxes = [...positions.values()]
    for (let index = 0; index < boxes.length; index += 1) {
      for (let other = index + 1; other < boxes.length; other += 1) {
        const overlap = boxes[index].x < boxes[other].x + SCHEME_NODE_WIDTH
          && boxes[other].x < boxes[index].x + SCHEME_NODE_WIDTH
          && boxes[index].y < boxes[other].y + SCHEME_NODE_HEIGHT
          && boxes[other].y < boxes[index].y + SCHEME_NODE_HEIGHT
        expect(overlap).toBe(false)
      }
    }
    expect(seatPosition).toBeTruthy()
  })

  it('keeps saved coordinates and places only a new node beside its parent', () => {
    const saved = [
      { kind: 'department' as const, id: 'root', x: 10, y: 20 },
      { kind: 'department' as const, id: 'left', x: 400, y: 80 },
      { kind: 'department' as const, id: 'right', x: 400, y: 280 },
      { kind: 'department' as const, id: 'deep', x: 760, y: 80 },
      { kind: 'workplace' as const, id: 'seat-a', x: 760, y: 260 },
    ]
    const withNew = buildSchemeItems(config, [
      department('root', 'Центр', null),
      department('left', 'Исследования', 'root'),
      department('right', 'Фонды', 'root'),
      department('deep', 'Группа', 'left'),
      department('fresh', 'Новый', 'left'),
    ], [seat('seat-a', 'Стол 1', 'left')], 'Рабочее место')
    const positions = resolveSchemePositions(withNew, saved)
    expect(positions.get('department:root')).toEqual({ x: 10, y: 20 })
    expect(positions.get('department:left')).toEqual({ x: 400, y: 80 })
    const fresh = positions.get('department:fresh')
    const left = positions.get('department:left')
    expect(fresh && left && fresh.x - left.x).toBe(SCHEME_NODE_WIDTH + SCHEME_GAP_X)
  })

  it('moves a new root off a saved card instead of covering it', () => {
    const items = buildSchemeItems(config, [
      department('a', 'Альфа', null),
      department('b', 'Бета', null),
    ], [], 'Рабочее место')
    const automatic = autoLayout(items)
    const occupied = automatic.get('department:b')
    const positions = resolveSchemePositions(items, occupied ? [{ kind: 'department', id: 'a', x: occupied.x, y: occupied.y }] : [])
    const alpha = positions.get('department:a')
    const beta = positions.get('department:b')
    expect(alpha).toEqual(occupied)
    expect(beta && alpha && (beta.x >= alpha.x + SCHEME_NODE_WIDTH || beta.y >= alpha.y + SCHEME_NODE_HEIGHT)).toBe(true)
  })

  it('lays out a hundred nodes and several roots', () => {
    const nodes = [department('r1', 'Корень 1', null), department('r2', 'Корень 2', null)]
    for (let index = 0; index < 98; index += 1) {
      const parent = index < 2 ? (index === 0 ? 'r1' : 'r2') : `n${index - 2}`
      nodes.push(department(`n${index}`, `Узел ${index}`, parent))
    }
    const items = buildSchemeItems(config, nodes, [], 'Рабочее место')
    const started = performance.now()
    const positions = autoLayout(items)
    expect(performance.now() - started).toBeLessThan(100)
    expect(positions.size).toBe(100)
    expect(positions.get('department:r2')!.y).toBeGreaterThan(positions.get('department:r1')!.y)
    const collapsed = defaultCollapsed(items)
    expect(collapsed.has('department:r1')).toBe(false)
    const visible = visibleSchemeItems(items, collapsed)
    expect(visible.length).toBeLessThan(items.length)
  })

  it('keeps a child of a second-level department visible', () => {
    const items = buildSchemeItems(config, [
      department('root', 'Центр', null),
      department('left', 'Исследования', 'root'),
      department('deep', 'Группа', 'left'),
      department('next', 'Смена', 'deep'),
    ], [], 'Рабочее место')
    expect(visibleSchemeItems(items, defaultCollapsed(items)).some((item) => item.id === 'next')).toBe(true)
  })

  it('searches departments, workplaces and every assignment of an employee', () => {
    const items = tree()
    const employees = [
      person('e1', 'Иванов Иван', ['left', 'right'], ['seat-a'], 'Инженер'),
      person('e2', 'Петрова Анна', ['deep'], [], 'Лаборант'),
    ]
    expect(searchScheme(items, employees, 'фонд').map((hit) => hit.id)).toEqual(['right'])
    expect(searchScheme(items, employees, 'left').map((hit) => hit.kind)).toContain('department')
    expect(searchScheme(items, employees, 'стол').map((hit) => hit.key)).toEqual(['workplace:seat-a'])
    const ivanov = searchScheme(items, employees, 'иван')
    expect(ivanov.map((hit) => hit.key)).toEqual(['department:left', 'department:right', 'workplace:seat-a'])
    expect(ivanov.every((hit) => hit.kind === 'employee' && hit.id === 'e1')).toBe(true)
    expect(searchScheme(items, employees, 'анн')[0]).toMatchObject({ key: 'department:deep', description: 'Лаборант · Группа' })
    const opened = expandAncestors(items, 'department:deep', defaultCollapsed(items))
    expect(opened.has('department:left')).toBe(false)
    expect(visibleSchemeItems(items, opened).some((item) => item.id === 'deep')).toBe(true)
  })

  it('lists subtree employees once and separates a workplace assignment', () => {
    const items = tree()
    const employees = [
      person('e1', 'Иванов Иван', ['root', 'left'], ['seat-a'], 'Инженер'),
      person('e2', 'Петрова Анна', ['deep'], [], 'Лаборант'),
      person('e3', 'Сидоров Пётр', ['right'], [], ''),
    ]
    const left = peopleInDepartment('left', items, employees)
    expect(left.map((item) => item.id)).toEqual(['e1', 'e2'])
    expect(left.find((item) => item.id === 'e1')?.direct).toBe(true)
    expect(left.find((item) => item.id === 'e2')).toMatchObject({ direct: false, departmentName: 'Группа' })
    expect(peopleInDepartment('root', items, employees).map((item) => item.id)).toEqual(['e1', 'e2', 'e3'])
    expect(peopleAtWorkplace('seat-a', employees).map((item) => item.id)).toEqual(['e1'])
    expect(peopleAtWorkplace('seat-a', employees.filter((item) => item.id !== 'e1'))).toEqual([])
  })
})
