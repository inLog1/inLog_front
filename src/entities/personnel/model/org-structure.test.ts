import { describe, expect, it } from 'vitest'
import type { Department, Workplace } from './types'
import { prepareOrgImport } from './org-import'
import {
  configConflicts,
  defaultOrgConfig,
  departmentArchiveBlock,
  resolveOrgConfig,
  workplaceMoveConflicts,
  departmentPlacement,
  headcountFor,
  kindChangeIssue,
  orgTypeId,
  parseOrgConfig,
  workplaceArchiveBlock,
  workplacePlacement,
} from './org-structure'

function department(patch: Partial<Department> & Pick<Department, 'id' | 'name'>): Department {
  return {
    organizationId: 7,
    code: '',
    parentId: null,
    revision: 1,
    archived: false,
    ...patch,
  }
}

describe('org structure rules and headcount', () => {
  const config = defaultOrgConfig(7)
  const laboratory = orgTypeId(7, 'laboratory')
  const departmentType = orgTypeId(7, 'department')
  const group = orgTypeId(7, 'group')

  it('lets every starter type nest under any type, including itself, and stand at the root', () => {
    expect(config.nodeTypes.map((type) => type.label)).toEqual([
      'Не указан',
      'Центр',
      'Направление',
      'Лаборатория',
      'Отдел',
      'Группа',
      'Служба',
      'Дивизион',
    ])
    const nodes = [
      department({ id: 'lab', name: 'Центр', kindId: laboratory }),
      department({ id: 'dep', name: 'Химия', kindId: departmentType, parentId: 'lab' }),
    ]
    expect(departmentPlacement(config, nodes, 7, 'new', 'dep', group)).toBeNull()
    expect(departmentPlacement(config, nodes, 7, 'new', 'lab', group)).toBeNull()
    expect(departmentPlacement(config, nodes, 7, 'new', 'dep', departmentType)).toBeNull()
    expect(departmentPlacement(config, nodes, 7, 'new', null, departmentType)).toBeNull()
    expect(departmentPlacement(config, nodes, 7, 'new', 'dep', laboratory)).toBeNull()
    expect(departmentPlacement(config, nodes, 7, 'dep', 'dep', departmentType)).toBe('cycle')
    const strict = {
      ...config,
      nodeTypes: config.nodeTypes.map((type) => type.id === group ? { ...type, allowRoot: false, parentTypeIds: [departmentType] } : type),
    }
    expect(departmentPlacement(strict, nodes, 7, 'new', 'lab', group)).toBe('invalid_nesting')
    expect(departmentPlacement(strict, nodes, 7, 'new', null, group)).toBe('root_forbidden')
  })

  it('rejects a move into a descendant and a parent from another organization', () => {
    const nodes = [
      department({ id: 'lab', name: 'Центр', kindId: laboratory }),
      department({ id: 'dep', name: 'Химия', kindId: departmentType, parentId: 'lab' }),
      department({ id: 'other', name: 'Чужая', organizationId: 8, kindId: laboratory }),
    ]
    expect(departmentPlacement(config, nodes, 7, 'lab', 'dep', laboratory)).toBe('cycle')
    expect(departmentPlacement(config, nodes, 7, 'dep', 'other', departmentType)).toBe('invalid_parent')
  })

  it('keeps a saved configuration and adds the starter types it does not have', () => {
    const saved = defaultOrgConfig(7)
    const laboratoryType = saved.nodeTypes.find((type) => type.key === 'laboratory')
    const departmentNode = saved.nodeTypes.find((type) => type.key === 'department')
    const groupType = saved.nodeTypes.find((type) => type.key === 'group')
    if (!laboratoryType || !departmentNode || !groupType) throw new Error('starter')
    const trimmed = {
      ...saved,
      revision: 4,
      nodeTypes: [
        { ...laboratoryType, allowRoot: true, parentTypeIds: [] },
        { ...departmentNode, allowRoot: false, parentTypeIds: [laboratoryType.id] },
        { ...groupType, allowRoot: false, parentTypeIds: [departmentNode.id] },
      ],
      tabs: saved.tabs.filter((tab) => [laboratoryType.id, departmentNode.id, groupType.id].includes(tab.typeId)),
    }
    const resolved = resolveOrgConfig([trimmed], 7)
    expect(resolved.revision).toBe(4)
    expect(resolved.nodeTypes.map((type) => type.label)).toEqual([
      'Лаборатория',
      'Отдел',
      'Группа',
      'Не указан',
      'Центр',
      'Направление',
      'Служба',
      'Дивизион',
    ])
    expect(resolved.nodeTypes.find((type) => type.key === 'department')?.allowRoot).toBe(true)
    const division = resolved.nodeTypes.find((type) => type.key === 'division')
    expect(division?.parentTypeIds).toContain(groupType.id)
    expect(departmentPlacement(resolved, [department({ id: 'grp', name: 'Смена', kindId: groupType.id })], 7, 'new', 'grp', division?.id ?? '')).toBeNull()
    expect(departmentPlacement(resolved, [department({ id: 'grp', name: 'Смена', kindId: groupType.id })], 7, 'new', 'grp', departmentNode.id)).toBeNull()
  })

  it('lets a child department contain another department of the same type', () => {
    const saved = defaultOrgConfig(7)
    const laboratoryType = saved.nodeTypes.find((type) => type.key === 'laboratory')
    const departmentNode = saved.nodeTypes.find((type) => type.key === 'department')
    const groupType = saved.nodeTypes.find((type) => type.key === 'group')
    if (!laboratoryType || !departmentNode || !groupType) throw new Error('starter')
    const chain = {
      ...saved,
      revision: 3,
      nodeTypes: [
        { ...laboratoryType, allowRoot: true, parentTypeIds: [] },
        { ...departmentNode, allowRoot: false, parentTypeIds: [laboratoryType.id] },
        { ...groupType, allowRoot: false, parentTypeIds: [departmentNode.id] },
      ],
    }
    const resolved = resolveOrgConfig([chain], 7)
    const nodes = [
      department({ id: 'lab', name: 'Центр', kindId: laboratoryType.id }),
      department({ id: 'dep', name: 'Химия', kindId: departmentNode.id, parentId: 'lab' }),
    ]
    expect(departmentPlacement(resolved, nodes, 7, 'next', 'dep', departmentNode.id)).toBeNull()
    expect(departmentPlacement(resolved, [department({ id: 'grp', name: 'Смена', kindId: groupType.id })], 7, 'next', 'grp', departmentNode.id)).toBeNull()
  })

  it('opens a saved type that nothing was allowed to contain', () => {
    const saved = defaultOrgConfig(7)
    const groupType = saved.nodeTypes.find((type) => type.key === 'group')
    const departmentNode = saved.nodeTypes.find((type) => type.key === 'department')
    if (!groupType || !departmentNode) throw new Error('starter')
    const closed = {
      ...saved,
      revision: 2,
      nodeTypes: saved.nodeTypes.map((type) => ({
        ...type,
        parentTypeIds: type.parentTypeIds.filter((id) => id !== groupType.id),
      })),
    }
    const resolved = resolveOrgConfig([closed], 7)
    expect(resolved.nodeTypes.every((type) => type.parentTypeIds.includes(groupType.id))).toBe(true)
    expect(departmentPlacement(resolved, [department({ id: 'grp', name: 'Смена', kindId: groupType.id })], 7, 'new', 'grp', departmentNode.id)).toBeNull()
    expect(departmentPlacement(closed, [department({ id: 'grp', name: 'Смена', kindId: groupType.id })], 7, 'new', 'grp', departmentNode.id)).toBeNull()
  })

  it('rejects self-nesting only when the type omits itself', () => {
    const nodes = [department({ id: 'dep', name: 'Химия', kindId: departmentType })]
    expect(departmentPlacement(config, nodes, 7, 'child', 'dep', departmentType)).toBeNull()
    const strict = {
      ...config,
      nodeTypes: config.nodeTypes.map((type) => type.id === departmentType
        ? { ...type, parentTypeIds: type.parentTypeIds.filter((id) => id !== departmentType) }
        : type),
    }
    expect(departmentPlacement(strict, nodes, 7, 'child', 'dep', departmentType)).toBe('invalid_nesting')
  })

  it('counts a person once across a department assignment and a nested workplace', () => {
    const nodes = [
      department({ id: 'lab', name: 'Центр', kindId: laboratory, staffCount: 1 }),
      department({ id: 'dep', name: 'Химия', kindId: departmentType, parentId: 'lab', staffCount: 1 }),
    ]
    const seats: Workplace[] = [{ id: 'seat', organizationId: 7, name: 'Стол', departmentId: 'dep', revision: 1, archived: false }]
    const counts = headcountFor(nodes, seats, [{
      employeeId: 'emp-1',
      departmentIds: ['lab'],
      workplaceIds: ['seat'],
    }], 7)
    expect(counts.byId.get('dep')).toMatchObject({ directActual: 1, aggregatedActual: 1, aggregatedStaff: 1, occupancy: 100 })
    expect(counts.byId.get('lab')).toMatchObject({ directActual: 1, aggregatedActual: 1, aggregatedStaff: 2, occupancy: 50 })
    expect(counts.totals).toEqual({ staff: 2, actual: 1, occupancy: 50 })
  })

  it('leaves occupancy empty when the plan is missing or zero', () => {
    const missing = [department({ id: 'lab', name: 'Центр', kindId: laboratory, staffCount: null })]
    const zero = [department({ id: 'lab', name: 'Центр', kindId: laboratory, staffCount: 0 })]
    expect(headcountFor(missing, [], [], 7).byId.get('lab')?.occupancy).toBeNull()
    expect(headcountFor(zero, [], [{ employeeId: 'emp-1', departmentIds: ['lab'], workplaceIds: [] }], 7).byId.get('lab')).toMatchObject({
      aggregatedActual: 1,
      occupancy: null,
    })
    expect(headcountFor([], [], [], 7).totals.staff).toBeNull()
  })

  it('does not drop a used type or break an existing edge', () => {
    const nodes = [department({ id: 'lab', name: 'Центр', kindId: laboratory })]
    const removed = { ...config, nodeTypes: config.nodeTypes.filter((type) => type.id !== laboratory), tabs: config.tabs.filter((tab) => tab.typeId !== laboratory) }
    expect(configConflicts(removed, nodes, [], config)?.code).toBe('type_in_use')
    const tightened = {
      ...config,
      nodeTypes: config.nodeTypes.map((type) => type.id === laboratory ? { ...type, allowRoot: false } : type),
    }
    expect(configConflicts(tightened, nodes, [], config)?.code).toBe('rule_conflict')
    const seat: Workplace = { id: 'seat', organizationId: 7, name: 'Стол', departmentId: 'lab', revision: 1, archived: false }
    expect(workplacePlacement(config, nodes, 7, 'lab')).toBe('workplaces_forbidden')
    expect(configConflicts(config, nodes, [seat], config)?.code).toBe('rule_conflict')
  })

  it('keeps the name column and rejects a foreign type id', () => {
    const draft = defaultOrgConfig(7)
    const hidden = { ...draft, columns: draft.columns.map((column) => column.id === 'name' ? { ...column, visible: false } : column) }
    expect('config' in parseOrgConfig(7, draft, draft)).toBe(true)
    const hiddenResult = parseOrgConfig(7, hidden, draft)
    expect('code' in hiddenResult ? hiddenResult.code : '').toBe('invalid_value')
    const foreign = {
      ...draft,
      nodeTypes: draft.nodeTypes.map((type) => type.key === 'laboratory' ? { ...type, id: 'ont:8:laboratory' } : type),
    }
    const foreignResult = parseOrgConfig(7, foreign, draft)
    expect('code' in foreignResult ? foreignResult.code : '').toBe('invalid_value')
  })

  it('keeps one person in the total when two departments point at them and ignores an archived unit', () => {
    const nodes = [
      department({ id: 'lab', name: 'Центр', kindId: laboratory, staffCount: 1 }),
      department({ id: 'dep', name: 'Химия', kindId: departmentType, parentId: 'lab', staffCount: 1 }),
      department({ id: 'old', name: 'Архив', kindId: departmentType, archived: true, staffCount: 9 }),
    ]
    const counts = headcountFor(nodes, [], [{ employeeId: 'emp-1', departmentIds: ['lab', 'dep', 'old'], workplaceIds: [] }], 7)
    expect(counts.totals.actual).toBe(1)
    expect(counts.byId.get('lab')?.aggregatedActual).toBe(1)
    expect(counts.byId.has('old')).toBe(false)
  })

  it('blocks archive on active children and workplaces, and blocks a workplace only for an active assignment', () => {
    const nodes = [department({ id: 'lab', name: 'Центр', kindId: laboratory })]
    const seats: Workplace[] = [{ id: 'seat', organizationId: 7, name: 'Стол', departmentId: 'lab', revision: 1, archived: false }]
    expect(departmentArchiveBlock(nodes, seats, 7, 'lab')).toBe('active_children')
    expect(workplaceArchiveBlock([
      { organizationId: 7, archived: true, values: { seat: 'seat' } },
    ], 7, 'seat', 'seat')).toBeNull()
    expect(workplaceArchiveBlock([
      { organizationId: 7, archived: false, values: { seat: 'seat' } },
    ], 7, 'seat', 'seat')).toBe('in_use')
  })

  it('blocks a workplace move only when an active employee department would disagree', () => {
    const people = [
      { organizationId: 7, archived: false, values: { wp: 'seat', dep: 'a' } },
      { organizationId: 7, archived: true, values: { wp: 'seat', dep: 'a' } },
      { organizationId: 7, archived: false, values: { wp: 'seat', dep: '' } },
      { organizationId: 8, archived: false, values: { wp: 'seat', dep: 'a' } },
    ]
    expect(workplaceMoveConflicts(people, 7, 'wp', 'dep', 'seat', 'b').map((item) => item.values.dep)).toEqual(['a'])
    expect(workplaceMoveConflicts(people, 7, 'wp', 'dep', 'seat', 'a')).toHaveLength(0)
    expect(workplaceMoveConflicts(people, 7, 'wp', 'dep', 'seat', null)).toHaveLength(0)
    expect(workplaceMoveConflicts(people, 7, 'wp', 'dep', 'other', 'b')).toHaveLength(0)
  })

  it('assigns a type without renaming the department and rejects a type the children cannot use', () => {
    const nodes = [
      department({ id: 'top', name: 'Центр', kindId: laboratory }),
      department({ id: 'mid', name: 'Блок', parentId: 'top' }),
      department({ id: 'child', name: 'Смена', parentId: 'mid', kindId: group }),
    ]
    expect(kindChangeIssue(config, nodes, [], 7, 'mid', 'top', departmentType, null)).toBeNull()
    expect(kindChangeIssue(config, nodes, [], 7, 'mid', 'top', laboratory, null)).toBeNull()
    const strict = {
      ...config,
      nodeTypes: config.nodeTypes.map((type) => type.id === group ? { ...type, parentTypeIds: [departmentType] } : type),
    }
    expect(kindChangeIssue(strict, nodes, [], 7, 'mid', 'top', laboratory, null)?.code).toBe('invalid_nesting')
    expect(kindChangeIssue(config, nodes, [], 7, 'mid', 'top', null, departmentType)?.code).toBe('invalid_type')
    const top = nodes[0]
    const seats: Workplace[] = [{ id: 'seat', organizationId: 7, name: 'Стол', departmentId: 'top', revision: 1, archived: false }]
    expect(top && kindChangeIssue(config, [top], seats, 7, 'top', null, laboratory, null)?.code).toBe('workplaces_forbidden')
  })

  it('plans a csv import and refuses a cycle without returning rows', () => {
    const file = 'Идентификатор;Название;Родитель;Код;Вид\norg;Центр;;C;Лаборатория\nunit;Химия;org;H;Отдел\n'
    const plan = prepareOrgImport(config, 7, 'structure.csv', file)
    expect(plan.errors).toEqual([])
    expect(plan.rows.map((row) => row.name)).toEqual(['Центр', 'Химия'])
    const cycle = 'Идентификатор;Название;Родитель;Код;Вид\norg;Центр;;C;Лаборатория\na;А;b;;Отдел\nb;Б;a;;Отдел\n'
    expect(prepareOrgImport(config, 7, 'structure.csv', cycle).errors[0]?.code).toBe('cycle')
    expect(prepareOrgImport(config, 7, 'structure.csv', cycle).rows).toEqual([])
    const foreign = 'id,name,organization\norg,Центр,8\n'
    expect(prepareOrgImport(config, 7, 'structure.csv', foreign).errors.some((item) => item.code === 'foreign_organization')).toBe(true)
  })

  it('keeps a saved table when registry settings are absent and rejects a broken one', () => {
    const draft = defaultOrgConfig(7)
    const { registry: _registry, ...without } = draft
    const parsed = parseOrgConfig(7, without, draft)
    expect('config' in parsed && parsed.config.registry).toEqual(draft.registry)
    const broken = parseOrgConfig(7, { ...draft, registry: { ...draft.registry, headcount: 'both' } }, draft)
    expect('code' in broken ? broken.code : '').toBe('invalid_value')
  })

  it('accepts a card field as an extra registry column', () => {
    const fieldId = 'osf:7:note'
    const draft = defaultOrgConfig(7)
    const withField = {
      ...draft,
      fields: [{ id: fieldId, typeId: laboratory, key: 'note', label: 'Примечание', kind: 'text' as const, directoryKey: null, required: false, visible: true, editable: true, system: false as const, order: 1, archived: false }],
      columns: [...draft.columns, { id: fieldId, label: 'Примечание', visible: true, order: 7 }],
    }
    const parsed = parseOrgConfig(7, withField, draft)
    expect('config' in parsed && parsed.config.columns.some((column) => column.id === fieldId)).toBe(true)
  })
})
