import { OIL_GAS_CORE_LAB_ID } from '../../../entities/admin/model/constructor-lab-template'
import { directoryRef, recordRef } from '../../../entities/admin/model/constructor-refs'
import { personnelFieldId } from '../../../entities/personnel/model/template'
import type { Sample } from '../../../entities/sample'
import { loginWithPassword } from '../auth/flow'
import { applyConstructorTemplate } from '../constructor/templates'
import { createRecord } from '../constructor/service'
import { organizationAdministratorGrantIds } from '../organizations/organization-admin-role'
import { ensureOrganizationWorkspace } from '../personnel/workspace'
import { registerSample } from '../samples/service'
import { MOCK_PROVIDER_ID, PUBLIC_FIXTURE_PASSWORD } from './constants'
import type { MockState } from './types'

export const NTC_TMK_ORGANIZATION_ID = 402
export const NTC_TMK_PROJECT_ID = 1302
export const NTC_TMK_ADMIN_USER_ID = 12
export const NTC_TMK_LAB_USER_ID = 13
export const NTC_TMK_ROLE_ID = 'role-ntc-tmk-lab'

const CONSTRUCTOR_GRANT_IDS = new Set([
  'g-constructor-schema-read',
  'g-constructor-schema-create',
  'g-constructor-schema-update',
  'g-constructor-schema-delete',
  'g-constructor-records-read',
  'g-constructor-records-create',
  'g-constructor-records-update',
  'g-constructor-records-delete',
])

/** Laboratory grants without constructor schema or records. The display name is not a permission. */
export function ntcTmkGrantIds(): string[] {
  return organizationAdministratorGrantIds('laboratory').filter((id) => !CONSTRUCTOR_GRANT_IDS.has(id))
}

function fail(step: string, detail: unknown): never {
  throw new Error(`NTC TMK seed failed at ${step}: ${JSON.stringify(detail)}`)
}

function ownerSession(state: MockState): { state: MockState; token: string } {
  const login = loginWithPassword(state, 'owner@example.test', PUBLIC_FIXTURE_PASSWORD)
  if (login.status !== 200) fail('owner-login', login.body)
  return { state: login.state, token: (login.body as { access_token: string }).access_token }
}

function nodeId(state: MockState, nameRu: string): number {
  const node = state.constructorNodes.find((item) => item.organizationId === NTC_TMK_ORGANIZATION_ID && item.nameRu === nameRu)
  if (!node) fail('node', nameRu)
  return node.id
}

function field(state: MockState, nodeName: string, label: string) {
  const node = nodeId(state, nodeName)
  const found = state.constructorFields.find((item) => item.nodeId === node && !item.tabId && (item.nameRu === label || item.nameEn === label))
  if (!found) fail('field', `${nodeName}.${label}`)
  return found
}

function directoryValue(state: MockState, nodeName: string, label: string, choice: string): string {
  const source = field(state, nodeName, label)
  const entry = state.directoryEntries.find((item) => item.directoryId === source.directoryId && Object.values(item.values).includes(choice))
  if (!entry) fail('directory', `${label}:${choice}`)
  return directoryRef(entry.id)
}

function addRecord(
  state: MockState,
  token: string,
  nodeName: string,
  data: Record<string, { type: string; value: string }>,
): { state: MockState; id: number } {
  const created = createRecord(state, token, NTC_TMK_ORGANIZATION_ID, { group: nodeId(state, nodeName), data })
  if (created.status !== 201) fail(`record:${nodeName}`, created.body)
  return { state: created.state, id: (created.body as { id: number }).id }
}

function addSample(
  state: MockState,
  token: string,
  sampleType: 'Керн' | 'Нефть',
  well: string,
): { state: MockState; sample: Sample } {
  const created = registerSample(state, token, {
    organizationId: NTC_TMK_ORGANIZATION_ID,
    sampleType,
    field: 'Восточное',
    well,
    location: 'Кернохранилище НТЦ ТМК',
    receivedAt: '2026-12-15',
  })
  if (created.status !== 201) fail(`sample:${well}`, created.body)
  return { state: created.state, sample: (created.body as { sample: Sample }).sample }
}

function withDirectoryData(state: MockState): MockState {
  const organizationId = NTC_TMK_ORGANIZATION_ID
  const departments = [
    { id: 'dept-ntc-tmk-lab', name: 'Испытательная лаборатория', code: 'ИЛ' },
    { id: 'dept-ntc-tmk-core', name: 'Кернохранилище', code: 'КХ' },
    { id: 'dept-ntc-tmk-fluid', name: 'Исследование флюидов', code: 'ИФ' },
  ]
  const workplaces = [
    { id: 'wp-ntc-tmk-porosity', name: 'Порозиметр', departmentId: 'dept-ntc-tmk-core' },
    { id: 'wp-ntc-tmk-fluid', name: 'PVT-установка', departmentId: 'dept-ntc-tmk-fluid' },
  ]
  const positions = [
    { id: 'de:402:positions:head', title: 'Заведующий лабораторией' },
    { id: 'de:402:positions:engineer', title: 'Инженер-исследователь' },
    { id: 'de:402:positions:petrophysicist', title: 'Петрофизик' },
  ]
  const titleField = `df:${organizationId}:positions:title`
  return {
    ...state,
    departments: [
      ...(state.departments ?? []),
      ...departments.map((item) => ({
        id: item.id,
        organizationId,
        name: item.name,
        code: item.code,
        parentId: item.id === 'dept-ntc-tmk-lab' ? null : 'dept-ntc-tmk-lab',
        revision: 1,
        archived: false,
      })),
    ],
    workplaces: [
      ...(state.workplaces ?? []),
      ...workplaces.map((item) => ({
        id: item.id,
        organizationId,
        name: item.name,
        departmentId: item.departmentId,
        revision: 1,
        archived: false,
      })),
    ],
    directoryEntries: [
      ...(state.directoryEntries ?? []),
      ...positions.map((item) => ({
        id: item.id,
        organizationId,
        directoryId: `dir:${organizationId}:positions`,
        values: { [titleField]: item.title },
        revision: 1,
        archived: false,
      })),
    ],
    employees: [
      ...(state.employees ?? []),
      {
        id: 'emp-ntc-tmk-admin',
        organizationId,
        accountId: NTC_TMK_ADMIN_USER_ID,
        revision: 1,
        archived: false,
        source: 'manual' as const,
        sourceId: null,
        externalId: null,
        values: {
          [personnelFieldId(organizationId, 'last-name')]: 'Беляева',
          [personnelFieldId(organizationId, 'first-name')]: 'Анна',
          [personnelFieldId(organizationId, 'patronymic')]: 'Павловна',
          [personnelFieldId(organizationId, 'email')]: 'ntc.tmk.admin@example.test',
          [personnelFieldId(organizationId, 'department')]: 'dept-ntc-tmk-lab',
          [personnelFieldId(organizationId, 'position')]: 'de:402:positions:head',
          [personnelFieldId(organizationId, 'personnel-number')]: 'НТ-001',
        },
        rows: [],
      },
      {
        id: 'emp-ntc-tmk-lab',
        organizationId,
        accountId: NTC_TMK_LAB_USER_ID,
        revision: 1,
        archived: false,
        source: 'manual' as const,
        sourceId: null,
        externalId: null,
        values: {
          [personnelFieldId(organizationId, 'last-name')]: 'Данилов',
          [personnelFieldId(organizationId, 'first-name')]: 'Игорь',
          [personnelFieldId(organizationId, 'patronymic')]: 'Сергеевич',
          [personnelFieldId(organizationId, 'email')]: 'ntc.tmk.lab@example.test',
          [personnelFieldId(organizationId, 'department')]: 'dept-ntc-tmk-core',
          [personnelFieldId(organizationId, 'position')]: 'de:402:positions:engineer',
          [personnelFieldId(organizationId, 'personnel-number')]: 'НТ-014',
        },
        rows: [],
      },
      {
        id: 'emp-ntc-tmk-petrophysicist',
        organizationId,
        accountId: null,
        revision: 1,
        archived: false,
        source: 'manual' as const,
        sourceId: null,
        externalId: null,
        values: {
          [personnelFieldId(organizationId, 'last-name')]: 'Тихонова',
          [personnelFieldId(organizationId, 'first-name')]: 'Вера',
          [personnelFieldId(organizationId, 'patronymic')]: 'Ильинична',
          [personnelFieldId(organizationId, 'department')]: 'dept-ntc-tmk-fluid',
          [personnelFieldId(organizationId, 'position')]: 'de:402:positions:petrophysicist',
          [personnelFieldId(organizationId, 'personnel-number')]: 'НТ-022',
        },
        rows: [],
      },
    ],
  }
}

function withTasks(state: MockState): MockState {
  return {
    ...state,
    taskStatuses: [
      ...state.taskStatuses,
      { id: 541, projectId: NTC_TMK_PROJECT_ID, nameEn: 'No status', nameRu: 'Без статуса', position: 1 },
      { id: 542, projectId: NTC_TMK_PROJECT_ID, nameEn: 'In progress', nameRu: 'В работе', position: 2 },
      { id: 543, projectId: NTC_TMK_PROJECT_ID, nameEn: 'Closed', nameRu: 'Закрыта', position: 3 },
    ],
    taskTags: [
      ...state.taskTags,
      { id: 841, projectId: NTC_TMK_PROJECT_ID, name: 'керн', isSystemic: false },
      { id: 842, projectId: NTC_TMK_PROJECT_ID, name: 'флюиды', isSystemic: false },
    ],
    tasks: [
      ...state.tasks,
      {
        id: 9401,
        projectId: NTC_TMK_PROJECT_ID,
        slug: 'core-porosity',
        name: 'Пористость керна скважины 18',
        description: 'Стандартные исследования полноразмерного керна месторождения Восточное.',
        creatorId: NTC_TMK_ADMIN_USER_ID,
        priority: 'important',
        statusId: 542,
        statusPosition: 1,
        dueDateStart: '2026-12-16',
        dueDateEnd: '2026-12-22',
        parentId: null,
        archived: false,
        isTemplate: false,
        tagIds: [841],
        doers: [{ id: 1, userId: NTC_TMK_LAB_USER_ID }],
        supervisor: { id: 1, userId: NTC_TMK_ADMIN_USER_ID },
        createdAt: '2026-12-16T08:00:00.000Z',
      },
      {
        id: 9402,
        projectId: NTC_TMK_PROJECT_ID,
        slug: 'oil-pvt',
        name: 'PVT пробы нефти скважины 18',
        description: 'Проверить плотность и состав поверхностной пробы нефти.',
        creatorId: NTC_TMK_LAB_USER_ID,
        priority: 'medium',
        statusId: 541,
        statusPosition: 1,
        dueDateStart: '2026-12-18',
        dueDateEnd: '2026-12-23',
        parentId: null,
        archived: false,
        isTemplate: false,
        tagIds: [842],
        doers: [{ id: 2, userId: NTC_TMK_LAB_USER_ID }],
        supervisor: { id: 2, userId: NTC_TMK_ADMIN_USER_ID },
        createdAt: '2026-12-18T09:00:00.000Z',
      },
    ],
  }
}

function withRequests(state: MockState): MockState {
  return {
    ...state,
    requests: [
      ...(state.requests ?? []),
      {
        id: 'req-ntc-tmk-draft',
        number: 'RQ-0005',
        customerOrganizationId: NTC_TMK_ORGANIZATION_ID,
        executorOrganizationId: NTC_TMK_ORGANIZATION_ID,
        filedByOrganizationId: NTC_TMK_ORGANIZATION_ID,
        authorId: NTC_TMK_ADMIN_USER_ID,
        status: 'draft',
        title: 'Черновик исследования керна',
        createdAt: '2026-12-16T09:00:00.000Z',
        updatedAt: '2026-12-16T09:00:00.000Z',
        revision: 1,
      },
      {
        id: 'req-ntc-tmk-sent',
        number: 'RQ-0006',
        customerOrganizationId: NTC_TMK_ORGANIZATION_ID,
        executorOrganizationId: NTC_TMK_ORGANIZATION_ID,
        filedByOrganizationId: NTC_TMK_ORGANIZATION_ID,
        authorId: NTC_TMK_LAB_USER_ID,
        status: 'sent',
        title: 'Исследование нефти скважины 18',
        createdAt: '2026-12-18T09:00:00.000Z',
        updatedAt: '2026-12-18T10:00:00.000Z',
        sentAt: '2026-12-18T10:00:00.000Z',
        sentByUserId: NTC_TMK_LAB_USER_ID,
        revision: 1,
      },
    ],
  }
}

/** Fresh demonstration oil laboratory named НТЦ ТМК. Saved documents are not rewritten. */
export function withNtcTmkDemo(state: MockState): MockState {
  if (state.organizations.some((item) => item.id === NTC_TMK_ORGANIZATION_ID)) return state
  const grantIds = ntcTmkGrantIds()
  const withOrg: MockState = {
    ...state,
    users: [
      ...state.users,
      { id: NTC_TMK_ADMIN_USER_ID, email: 'ntc.tmk.admin@example.test', name: 'Анна', patronymic: 'Павловна', surname: 'Беляева', position: 'Заведующий лабораторией', legacyRole: 'member', status: 'active', fixturePassword: true },
      { id: NTC_TMK_LAB_USER_ID, email: 'ntc.tmk.lab@example.test', name: 'Игорь', patronymic: 'Сергеевич', surname: 'Данилов', position: 'Инженер-исследователь', legacyRole: 'member', status: 'active', fixturePassword: true },
    ],
    identities: [
      ...state.identities,
      { id: 'idn-ntc-tmk-admin', providerId: MOCK_PROVIDER_ID, externalSubject: 'sub-ntc-tmk-admin', email: 'ntc.tmk.admin@example.test', userId: NTC_TMK_ADMIN_USER_ID },
      { id: 'idn-ntc-tmk-lab', providerId: MOCK_PROVIDER_ID, externalSubject: 'sub-ntc-tmk-lab', email: 'ntc.tmk.lab@example.test', userId: NTC_TMK_LAB_USER_ID },
    ],
    organizations: [
      ...state.organizations,
      {
        id: NTC_TMK_ORGANIZATION_ID,
        corporationId: 1,
        kind: 'laboratory',
        fullName: 'НТЦ ТМК',
        shortName: 'НТЦ ТМК',
        address: 'Москва, Ленинский проспект, 32',
        inn: '7701000402',
        kpp: '770101402',
        revision: 1,
      },
    ],
    projects: [
      ...state.projects,
      { id: NTC_TMK_PROJECT_ID, organizationId: NTC_TMK_ORGANIZATION_ID, corporationId: 1, name: 'Керновые исследования', revision: 1 },
    ],
    memberships: [
      ...state.memberships,
      { id: 'mem-1-402', userId: 1, organizationId: NTC_TMK_ORGANIZATION_ID, kind: 'laboratory' },
      { id: 'mem-12-402', userId: NTC_TMK_ADMIN_USER_ID, organizationId: NTC_TMK_ORGANIZATION_ID, kind: 'laboratory' },
      { id: 'mem-13-402', userId: NTC_TMK_LAB_USER_ID, organizationId: NTC_TMK_ORGANIZATION_ID, kind: 'laboratory' },
    ],
    roles: [
      ...state.roles,
      {
        id: NTC_TMK_ROLE_ID,
        displayName: 'Сотрудник лаборатории НТЦ ТМК',
        grantIds,
        delegationGrantIds: [],
        ownerScope: { type: 'organization', organizationId: NTC_TMK_ORGANIZATION_ID, corporationId: 1 },
      },
    ],
    assignments: [
      ...state.assignments,
      { id: 'asg-ntc-tmk-admin', userId: NTC_TMK_ADMIN_USER_ID, roleId: NTC_TMK_ROLE_ID, scope: { type: 'organization', organizationId: NTC_TMK_ORGANIZATION_ID, corporationId: 1 } },
      { id: 'asg-ntc-tmk-lab', userId: NTC_TMK_LAB_USER_ID, roleId: NTC_TMK_ROLE_ID, scope: { type: 'organization', organizationId: NTC_TMK_ORGANIZATION_ID, corporationId: 1 } },
    ],
  }
  const workspace = ensureOrganizationWorkspace(withOrg, NTC_TMK_ORGANIZATION_ID)
  if (!workspace) fail('workspace', NTC_TMK_ORGANIZATION_ID)
  const staffed = withDirectoryData(workspace)
  const owner = ownerSession(staffed)
  const applied = applyConstructorTemplate(owner.state, owner.token, NTC_TMK_ORGANIZATION_ID, OIL_GAS_CORE_LAB_ID)
  if (applied.status !== 201) fail('oil-template', applied.body)
  const oilField = addRecord(applied.state, owner.token, 'Месторождение', {
    Description: { type: 'string', value: 'Восточное' },
  })
  const padField = field(oilField.state, 'Куст', 'ID месторождение')
  const pad = addRecord(oilField.state, owner.token, 'Куст', {
    Description: { type: 'string', value: 'Куст 4' },
    [padField.nameEn]: { type: padField.type, value: recordRef(oilField.id) },
  })
  const wellPad = field(pad.state, 'Скважина', 'ID куст')
  const wellField = field(pad.state, 'Скважина', 'ID месторождение')
  const well = addRecord(pad.state, owner.token, 'Скважина', {
    Description: { type: 'string', value: '18' },
    [wellPad.nameEn]: { type: wellPad.type, value: recordRef(pad.id) },
    [wellField.nameEn]: { type: wellField.type, value: recordRef(oilField.id) },
    'Bottomhole depth, m': { type: 'string', value: '2450' },
  })
  const wellboreWell = field(well.state, 'Ствол', 'ID скважина')
  const wellbore = addRecord(well.state, owner.token, 'Ствол', {
    Description: { type: 'string', value: 'Основной' },
    [wellboreWell.nameEn]: { type: wellboreWell.type, value: recordRef(well.id) },
    'Bottomhole depth, m': { type: 'string', value: '2450' },
  })
  const sampleWell = field(wellbore.state, 'Проба', 'ID скважина')
  const sampleWellbore = field(wellbore.state, 'Проба', 'ID ствол')
  const coreSample = addRecord(wellbore.state, owner.token, 'Проба', {
    Description: { type: 'string', value: 'Керн 2145–2152' },
    [sampleWell.nameEn]: { type: sampleWell.type, value: recordRef(well.id) },
    [sampleWellbore.nameEn]: { type: sampleWellbore.type, value: recordRef(wellbore.id) },
    'Sampling depth, m': { type: 'string', value: '2148' },
    'Sample kind': { type: 'dropdown', value: directoryValue(wellbore.state, 'Проба', 'Вид первичной пробы', 'Керн') },
  })
  const fluidSample = addRecord(coreSample.state, owner.token, 'Проба', {
    Description: { type: 'string', value: 'Нефть скв. 18' },
    [sampleWell.nameEn]: { type: sampleWell.type, value: recordRef(well.id) },
    [sampleWellbore.nameEn]: { type: sampleWellbore.type, value: recordRef(wellbore.id) },
    'Sampling depth, m': { type: 'string', value: '2160' },
    'Sample kind': { type: 'dropdown', value: directoryValue(coreSample.state, 'Проба', 'Вид первичной пробы', 'Флюид') },
  })
  const coreSampleLink = field(fluidSample.state, 'Керн', 'ID проба')
  const core = addRecord(fluidSample.state, owner.token, 'Керн', {
    Description: { type: 'string', value: 'Полноразмерный керн 2148' },
    [coreSampleLink.nameEn]: { type: coreSampleLink.type, value: recordRef(coreSample.id) },
    'Laboratory core number': { type: 'string', value: 'К-18-2148' },
    'Sample type': { type: 'dropdown', value: directoryValue(fluidSample.state, 'Керн', 'Тип образца', 'Полноразмерный керн') },
  })
  const fluidSampleLink = field(core.state, 'Флюид', 'ID проба')
  const fluid = addRecord(core.state, owner.token, 'Флюид', {
    Description: { type: 'string', value: 'Поверхностная нефть' },
    [fluidSampleLink.nameEn]: { type: fluidSampleLink.type, value: recordRef(fluidSample.id) },
    'Fluid type': { type: 'dropdown', value: directoryValue(core.state, 'Флюид', 'Тип флюида', 'Нефть') },
  })
  const firstSample = addSample(fluid.state, owner.token, 'Керн', '18')
  const secondSample = addSample(firstSample.state, owner.token, 'Нефть', '18-нефть')
  return {
    ...withTasks(withRequests(secondSample.state)),
    sessions: [],
  }
}
