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

export const SKOLTECH_ORGANIZATION_ID = 401
export const SKOLTECH_PROJECT_ID = 1301
export const SKOLTECH_ADMIN_USER_ID = 10
export const SKOLTECH_LAB_USER_ID = 11
export const SKOLTECH_ROLE_ID = 'role-skoltech-lab'

const CONSTRUCTOR_WRITE_GRANT_IDS = new Set([
  'g-constructor-schema-create',
  'g-constructor-schema-update',
  'g-constructor-schema-delete',
  'g-constructor-records-create',
  'g-constructor-records-update',
  'g-constructor-records-delete',
])

const CONSTRUCTOR_GRANT_IDS = new Set([
  'g-constructor-schema-read',
  'g-constructor-records-read',
  ...CONSTRUCTOR_WRITE_GRANT_IDS,
])

/** Laboratory grants with constructor read. Writes stay closed. The display name is not a permission. */
export function skoltechGrantIds(): string[] {
  return organizationAdministratorGrantIds('laboratory').filter((id) => !CONSTRUCTOR_WRITE_GRANT_IDS.has(id))
}

/** Previous demonstration grants, before constructor read was added. */
export function skoltechClosedConstructorGrantIds(): string[] {
  return organizationAdministratorGrantIds('laboratory').filter((id) => !CONSTRUCTOR_GRANT_IDS.has(id))
}

function fail(step: string, detail: unknown): never {
  throw new Error(`Skoltech seed failed at ${step}: ${JSON.stringify(detail)}`)
}

function ownerSession(state: MockState): { state: MockState; token: string } {
  const login = loginWithPassword(state, 'owner@example.test', PUBLIC_FIXTURE_PASSWORD)
  if (login.status !== 200) fail('owner-login', login.body)
  return { state: login.state, token: (login.body as { access_token: string }).access_token }
}

function nodeId(state: MockState, nameRu: string): number {
  const node = state.constructorNodes.find((item) => item.organizationId === SKOLTECH_ORGANIZATION_ID && item.nameRu === nameRu)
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
  const created = createRecord(state, token, SKOLTECH_ORGANIZATION_ID, { group: nodeId(state, nodeName), data })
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
    organizationId: SKOLTECH_ORGANIZATION_ID,
    sampleType,
    field: 'Восточное',
    well,
    location: 'Кернохранилище Сколтех',
    receivedAt: '2026-12-15',
  })
  if (created.status !== 201) fail(`sample:${well}`, created.body)
  return { state: created.state, sample: (created.body as { sample: Sample }).sample }
}

function withDirectoryData(state: MockState): MockState {
  const organizationId = SKOLTECH_ORGANIZATION_ID
  const departments = [
    { id: 'dept-skoltech-lab', name: 'Испытательная лаборатория', code: 'ИЛ' },
    { id: 'dept-skoltech-core', name: 'Кернохранилище', code: 'КХ' },
    { id: 'dept-skoltech-fluid', name: 'Исследование флюидов', code: 'ИФ' },
  ]
  const workplaces = [
    { id: 'wp-skoltech-porosity', name: 'Порозиметр', departmentId: 'dept-skoltech-core' },
    { id: 'wp-skoltech-fluid', name: 'PVT-установка', departmentId: 'dept-skoltech-fluid' },
  ]
  const positions = [
    { id: 'de:401:positions:head', title: 'Заведующий лабораторией' },
    { id: 'de:401:positions:engineer', title: 'Инженер-исследователь' },
    { id: 'de:401:positions:petrophysicist', title: 'Петрофизик' },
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
        parentId: item.id === 'dept-skoltech-lab' ? null : 'dept-skoltech-lab',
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
        id: 'emp-skoltech-admin',
        organizationId,
        accountId: SKOLTECH_ADMIN_USER_ID,
        revision: 1,
        archived: false,
        source: 'manual' as const,
        sourceId: null,
        externalId: null,
        values: {
          [personnelFieldId(organizationId, 'last-name')]: 'Гришин',
          [personnelFieldId(organizationId, 'first-name')]: 'Павел',
          [personnelFieldId(organizationId, 'patronymic')]: '',
          [personnelFieldId(organizationId, 'email')]: 'skoltech.admin@example.test',
          [personnelFieldId(organizationId, 'department')]: 'dept-skoltech-lab',
          [personnelFieldId(organizationId, 'position')]: 'de:401:positions:head',
          [personnelFieldId(organizationId, 'personnel-number')]: 'СТ-001',
        },
        rows: [],
      },
      {
        id: 'emp-skoltech-lab',
        organizationId,
        accountId: SKOLTECH_LAB_USER_ID,
        revision: 1,
        archived: false,
        source: 'manual' as const,
        sourceId: null,
        externalId: null,
        values: {
          [personnelFieldId(organizationId, 'last-name')]: 'Борисов',
          [personnelFieldId(organizationId, 'first-name')]: 'Александр',
          [personnelFieldId(organizationId, 'patronymic')]: '',
          [personnelFieldId(organizationId, 'email')]: 'skoltech.lab@example.test',
          [personnelFieldId(organizationId, 'department')]: 'dept-skoltech-core',
          [personnelFieldId(organizationId, 'position')]: 'de:401:positions:engineer',
          [personnelFieldId(organizationId, 'personnel-number')]: 'СТ-014',
        },
        rows: [],
      },
      {
        id: 'emp-skoltech-petrophysicist',
        organizationId,
        accountId: null,
        revision: 1,
        archived: false,
        source: 'manual' as const,
        sourceId: null,
        externalId: null,
        values: {
          [personnelFieldId(organizationId, 'last-name')]: 'Ермакова',
          [personnelFieldId(organizationId, 'first-name')]: 'Ольга',
          [personnelFieldId(organizationId, 'patronymic')]: 'Игоревна',
          [personnelFieldId(organizationId, 'department')]: 'dept-skoltech-fluid',
          [personnelFieldId(organizationId, 'position')]: 'de:401:positions:petrophysicist',
          [personnelFieldId(organizationId, 'personnel-number')]: 'СТ-022',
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
      { id: 531, projectId: SKOLTECH_PROJECT_ID, nameEn: 'No status', nameRu: 'Без статуса', position: 1 },
      { id: 532, projectId: SKOLTECH_PROJECT_ID, nameEn: 'In progress', nameRu: 'В работе', position: 2 },
      { id: 533, projectId: SKOLTECH_PROJECT_ID, nameEn: 'Closed', nameRu: 'Закрыта', position: 3 },
    ],
    taskTags: [
      ...state.taskTags,
      { id: 831, projectId: SKOLTECH_PROJECT_ID, name: 'керн', isSystemic: false },
      { id: 832, projectId: SKOLTECH_PROJECT_ID, name: 'флюиды', isSystemic: false },
    ],
    tasks: [
      ...state.tasks,
      {
        id: 9301,
        projectId: SKOLTECH_PROJECT_ID,
        slug: 'core-porosity',
        name: 'Пористость керна скважины 18',
        description: 'Стандартные исследования полноразмерного керна месторождения Восточное.',
        creatorId: SKOLTECH_ADMIN_USER_ID,
        priority: 'important',
        statusId: 532,
        statusPosition: 1,
        dueDateStart: '2026-12-16',
        dueDateEnd: '2026-12-22',
        parentId: null,
        archived: false,
        isTemplate: false,
        tagIds: [831],
        doers: [{ id: 1, userId: SKOLTECH_LAB_USER_ID }],
        supervisor: { id: 1, userId: SKOLTECH_ADMIN_USER_ID },
        createdAt: '2026-12-16T08:00:00.000Z',
      },
      {
        id: 9302,
        projectId: SKOLTECH_PROJECT_ID,
        slug: 'oil-pvt',
        name: 'PVT пробы нефти скважины 18',
        description: 'Проверить плотность и состав поверхностной пробы нефти.',
        creatorId: SKOLTECH_LAB_USER_ID,
        priority: 'medium',
        statusId: 531,
        statusPosition: 1,
        dueDateStart: '2026-12-18',
        dueDateEnd: '2026-12-23',
        parentId: null,
        archived: false,
        isTemplate: false,
        tagIds: [832],
        doers: [{ id: 2, userId: SKOLTECH_LAB_USER_ID }],
        supervisor: { id: 2, userId: SKOLTECH_ADMIN_USER_ID },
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
        id: 'req-skoltech-draft',
        number: 'RQ-0005',
        customerOrganizationId: SKOLTECH_ORGANIZATION_ID,
        executorOrganizationId: SKOLTECH_ORGANIZATION_ID,
        filedByOrganizationId: SKOLTECH_ORGANIZATION_ID,
        authorId: SKOLTECH_ADMIN_USER_ID,
        status: 'draft',
        title: 'Черновик исследования керна',
        createdAt: '2026-12-16T09:00:00.000Z',
        updatedAt: '2026-12-16T09:00:00.000Z',
        revision: 1,
      },
      {
        id: 'req-skoltech-sent',
        number: 'RQ-0006',
        customerOrganizationId: SKOLTECH_ORGANIZATION_ID,
        executorOrganizationId: SKOLTECH_ORGANIZATION_ID,
        filedByOrganizationId: SKOLTECH_ORGANIZATION_ID,
        authorId: SKOLTECH_LAB_USER_ID,
        status: 'sent',
        title: 'Исследование нефти скважины 18',
        createdAt: '2026-12-18T09:00:00.000Z',
        updatedAt: '2026-12-18T10:00:00.000Z',
        sentAt: '2026-12-18T10:00:00.000Z',
        sentByUserId: SKOLTECH_LAB_USER_ID,
        revision: 1,
      },
    ],
  }
}

/** Constructor schema, working records, samples and requests for the core laboratory. */
export function seedSkoltechWorkingData(state: MockState): MockState {
  const owner = ownerSession(state)
  const applied = applyConstructorTemplate(owner.state, owner.token, SKOLTECH_ORGANIZATION_ID, OIL_GAS_CORE_LAB_ID)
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
  return withRequests(secondSample.state)
}

/** Fresh demonstration laboratory named Сколтех. Saved documents are not rewritten. */
export function withSkoltechDemo(state: MockState): MockState {
  if (state.organizations.some((item) => item.id === SKOLTECH_ORGANIZATION_ID)) return state
  const grantIds = skoltechGrantIds()
  const withOrg: MockState = {
    ...state,
    users: [
      ...state.users,
      { id: SKOLTECH_ADMIN_USER_ID, email: 'skoltech.admin@example.test', name: 'Павел', patronymic: '', surname: 'Гришин', position: 'Заведующий лабораторией', legacyRole: 'member', status: 'active', fixturePassword: true },
      { id: SKOLTECH_LAB_USER_ID, email: 'skoltech.lab@example.test', name: 'Александр', patronymic: '', surname: 'Борисов', position: 'Инженер-исследователь', legacyRole: 'member', status: 'active', fixturePassword: true },
    ],
    identities: [
      ...state.identities,
      { id: 'idn-skoltech-admin', providerId: MOCK_PROVIDER_ID, externalSubject: 'sub-skoltech-admin', email: 'skoltech.admin@example.test', userId: SKOLTECH_ADMIN_USER_ID },
      { id: 'idn-skoltech-lab', providerId: MOCK_PROVIDER_ID, externalSubject: 'sub-skoltech-lab', email: 'skoltech.lab@example.test', userId: SKOLTECH_LAB_USER_ID },
    ],
    organizations: [
      ...state.organizations,
      {
        id: SKOLTECH_ORGANIZATION_ID,
        corporationId: 1,
        kind: 'laboratory',
        fullName: 'Сколтех',
        shortName: 'Сколтех',
        address: 'Москва, Большой бульвар, 30',
        inn: '7701000301',
        kpp: '770101301',
        revision: 1,
      },
    ],
    projects: [
      ...state.projects,
      { id: SKOLTECH_PROJECT_ID, organizationId: SKOLTECH_ORGANIZATION_ID, corporationId: 1, name: 'Керновые исследования', revision: 1 },
    ],
    memberships: [
      ...state.memberships,
      { id: 'mem-1-401', userId: 1, organizationId: SKOLTECH_ORGANIZATION_ID, kind: 'laboratory' },
      { id: 'mem-10-401', userId: SKOLTECH_ADMIN_USER_ID, organizationId: SKOLTECH_ORGANIZATION_ID, kind: 'laboratory' },
      { id: 'mem-11-401', userId: SKOLTECH_LAB_USER_ID, organizationId: SKOLTECH_ORGANIZATION_ID, kind: 'laboratory' },
    ],
    roles: [
      ...state.roles,
      {
        id: SKOLTECH_ROLE_ID,
        displayName: 'Сотрудник лаборатории Сколтех',
        grantIds,
        delegationGrantIds: [],
        ownerScope: { type: 'organization', organizationId: SKOLTECH_ORGANIZATION_ID, corporationId: 1 },
      },
    ],
    assignments: [
      ...state.assignments,
      { id: 'asg-skoltech-admin', userId: SKOLTECH_ADMIN_USER_ID, roleId: SKOLTECH_ROLE_ID, scope: { type: 'organization', organizationId: SKOLTECH_ORGANIZATION_ID, corporationId: 1 } },
      { id: 'asg-skoltech-lab', userId: SKOLTECH_LAB_USER_ID, roleId: SKOLTECH_ROLE_ID, scope: { type: 'organization', organizationId: SKOLTECH_ORGANIZATION_ID, corporationId: 1 } },
    ],
  }
  const workspace = ensureOrganizationWorkspace(withOrg, SKOLTECH_ORGANIZATION_ID)
  if (!workspace) fail('workspace', SKOLTECH_ORGANIZATION_ID)
  const staffed = withDirectoryData(workspace)
  return {
    ...withTasks(seedSkoltechWorkingData(staffed)),
    sessions: [],
  }
}
