import { STEEL_PIPE_TEMPLATE_ID } from '../../../entities/admin/model/constructor-steel-template'
import { directoryRef, recordRef } from '../../../entities/admin/model/constructor-refs'
import { personnelFieldId } from '../../../entities/personnel/model/template'
import type { Sample } from '../../../entities/sample'
import { loginWithPassword } from '../auth/flow'
import { applyConstructorTemplate } from '../constructor/templates'
import { createRecord } from '../constructor/service'
import { organizationAdministratorGrantIds } from '../organizations/organization-admin-role'
import { ensureOrganizationWorkspace } from '../personnel/workspace'
import { saveLabRequest, readLabWorkspace } from '../requests/lab-requests'
import { registerSample } from '../samples/service'
import { researchChoices, type LabSave, type LabWorkspace } from '../../../entities/request/model/lab-request'
import { MOCK_PROVIDER_ID, PUBLIC_FIXTURE_PASSWORD } from './constants'
import type { MockState } from './types'

export const NTC_TMK_ORGANIZATION_ID = 402
export const NTC_TMK_PROJECT_ID = 1302
export const NTC_TMK_ADMIN_USER_ID = 12
export const NTC_TMK_LAB_USER_ID = 13
export const NTC_TMK_ROLE_ID = 'role-ntc-tmk-lab'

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
export function ntcTmkGrantIds(): string[] {
  return organizationAdministratorGrantIds('laboratory').filter((id) => !CONSTRUCTOR_WRITE_GRANT_IDS.has(id))
}

/** Previous demonstration grants, before constructor read was added. */
export function ntcTmkClosedConstructorGrantIds(): string[] {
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
  productId: number,
  marking: string,
): { state: MockState; sample: Sample } {
  const created = registerSample(state, token, {
    organizationId: NTC_TMK_ORGANIZATION_ID,
    sampleType: 'Другое',
    field: 'Завод «Северный прокат»',
    well: marking,
    location: 'Склад проб НТЦ ТМК',
    receivedAt: '2026-12-15',
    constructorOrigin: {
      nodeId: nodeId(state, 'Изделие / заготовка'),
      recordId: productId,
      values: {
        [field(state, 'Проба', 'Тип пробы').id]: directoryValue(state, 'Проба', 'Тип пробы', 'Патрубок'),
        [field(state, 'Проба', 'Вид пробы').id]: directoryValue(state, 'Проба', 'Вид пробы', 'Первичная'),
      },
    },
  })
  if (created.status !== 201) fail(`sample:${marking}`, created.body)
  return { state: created.state, sample: (created.body as { sample: Sample }).sample }
}

function withDirectoryData(state: MockState): MockState {
  const organizationId = NTC_TMK_ORGANIZATION_ID
  const departments = [
    { id: 'dept-ntc-tmk-lab', name: 'Испытательная лаборатория', code: 'ИЛ' },
    { id: 'dept-ntc-tmk-mech', name: 'Механические испытания', code: 'МИ' },
    { id: 'dept-ntc-tmk-chem', name: 'Химический анализ', code: 'ХА' },
  ]
  const workplaces = [
    { id: 'wp-ntc-tmk-tensile', name: 'Разрывная машина', departmentId: 'dept-ntc-tmk-mech' },
    { id: 'wp-ntc-tmk-chem', name: 'Спектрометр', departmentId: 'dept-ntc-tmk-chem' },
  ]
  const positions = [
    { id: 'de:402:positions:head', title: 'Заведующий лабораторией' },
    { id: 'de:402:positions:engineer', title: 'Инженер-испытатель' },
    { id: 'de:402:positions:chemist', title: 'Инженер-химик' },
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
          [personnelFieldId(organizationId, 'last-name')]: 'Мухамеджанов',
          [personnelFieldId(organizationId, 'first-name')]: 'Радмир',
          [personnelFieldId(organizationId, 'patronymic')]: '',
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
          [personnelFieldId(organizationId, 'department')]: 'dept-ntc-tmk-mech',
          [personnelFieldId(organizationId, 'position')]: 'de:402:positions:engineer',
          [personnelFieldId(organizationId, 'personnel-number')]: 'НТ-014',
        },
        rows: [],
      },
      {
        id: 'emp-ntc-tmk-chemist',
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
          [personnelFieldId(organizationId, 'department')]: 'dept-ntc-tmk-chem',
          [personnelFieldId(organizationId, 'position')]: 'de:402:positions:chemist',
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
      { id: 841, projectId: NTC_TMK_PROJECT_ID, name: 'трубы', isSystemic: false },
      { id: 842, projectId: NTC_TMK_PROJECT_ID, name: 'испытания', isSystemic: false },
    ],
    tasks: [
      ...state.tasks,
      {
        id: 9401,
        projectId: NTC_TMK_PROJECT_ID,
        slug: 'pipe-tensile',
        name: 'Растяжение партии Т-219',
        description: 'Испытание образцов трубы 219×8 для завода «Северный прокат».',
        creatorId: NTC_TMK_ADMIN_USER_ID,
        priority: 'important',
        statusId: 542,
        statusPosition: 1,
        dueDateStart: '2026-12-16',
        dueDateEnd: '2026-12-22',
        parentId: null,
        archived: false,
        isTemplate: false,
        tagIds: [841, 842],
        doers: [{ id: 1, userId: NTC_TMK_LAB_USER_ID }],
        supervisor: { id: 1, userId: NTC_TMK_ADMIN_USER_ID },
        createdAt: '2026-12-16T08:00:00.000Z',
      },
      {
        id: 9402,
        projectId: NTC_TMK_PROJECT_ID,
        slug: 'heat-chemistry',
        name: 'Химия плавки 2412',
        description: 'Проверить химический состав леденцовой пробы плавки 2412.',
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

function withLabRequests(state: MockState, token: string, productId: number, sampleId: string): MockState {
  const workspace = readLabWorkspace(state, token, NTC_TMK_ORGANIZATION_ID)
  if (workspace.status !== 200) fail('lab-workspace', workspace.body)
  const data = workspace.body as LabWorkspace
  const command: LabSave = {
    settingsRevision: data.settings.revision,
    values: {
      title: 'Приёмка трубы 219×8',
      customer: 'Завод «Северный прокат»',
      due: '2026-12-24',
      priority: 'Высокий',
      basis: 'Договор НТ-12/26',
    },
    objects: [{ nodeId: nodeId(state, 'Изделие / заготовка'), recordId: productId }],
    drafts: [],
    assignments: [],
  }
  const research = researchChoices(data.settings, data.nodes, data.fields).find((tab) => tab.label === 'Растяжение')
    ?? researchChoices(data.settings, data.nodes, data.fields)[0]
  if (research?.fields[0]) {
    command.assignments = [{
      id: 'line-ntc-tmk-1',
      tabId: research.id,
      fieldIds: [research.fields[0].id],
      sampleIds: [sampleId],
      note: 'Плановое испытание на растяжение',
    }]
  }
  const draft = saveLabRequest(state, token, NTC_TMK_ORGANIZATION_ID, command)
  if (draft.status !== 201) fail('lab-draft', draft.body)
  const sent = saveLabRequest(draft.state, token, NTC_TMK_ORGANIZATION_ID, { ...command, advance: true, values: { ...command.values, title: 'Входной контроль плавки 2412' } })
  if (sent.status !== 201) fail('lab-sent', sent.body)
  return sent.state
}

/** Constructor schema, working records, samples and laboratory requests for pipe production. */
export function seedNtcTmkWorkingData(state: MockState): MockState {
  const owner = ownerSession(state)
  const applied = applyConstructorTemplate(owner.state, owner.token, NTC_TMK_ORGANIZATION_ID, STEEL_PIPE_TEMPLATE_ID)
  if (applied.status !== 201) fail('steel-template', applied.body)
  const plant = addRecord(applied.state, owner.token, 'Завод-заказчик', {
    Название: { type: 'string', value: 'Завод «Северный прокат»' },
  })
  const heat = addRecord(plant.state, owner.token, 'Плавка', {
    Номер: { type: 'string', value: '2412' },
  })
  const productField = field(heat.state, 'Изделие / заготовка', 'ID завод-заказчик')
  const product = addRecord(heat.state, owner.token, 'Изделие / заготовка', {
    [productField.nameEn]: { type: productField.type, value: recordRef(plant.id) },
    'Наименование / обозначение': { type: 'string', value: 'Труба 219×8' },
  })
  const second = addRecord(product.state, owner.token, 'Изделие / заготовка', {
    [productField.nameEn]: { type: productField.type, value: recordRef(plant.id) },
    'Наименование / обозначение': { type: 'string', value: 'Труба 159×6' },
  })
  const firstSample = addSample(second.state, owner.token, product.id, 'Труба 219×8')
  const secondSample = addSample(firstSample.state, owner.token, second.id, 'Труба 159×6')
  return withLabRequests(secondSample.state, owner.token, product.id, firstSample.sample.id)
}

/** Fresh demonstration metallurgy laboratory named НТЦ ТМК. Saved documents are not rewritten. */
export function withNtcTmkDemo(state: MockState): MockState {
  if (state.organizations.some((item) => item.id === NTC_TMK_ORGANIZATION_ID)) return state
  const grantIds = ntcTmkGrantIds()
  const withOrg: MockState = {
    ...state,
    users: [
      ...state.users,
      { id: NTC_TMK_ADMIN_USER_ID, email: 'ntc.tmk.admin@example.test', name: 'Радмир', patronymic: '', surname: 'Мухамеджанов', position: 'Заведующий лабораторией', legacyRole: 'member', status: 'active', fixturePassword: true },
      { id: NTC_TMK_LAB_USER_ID, email: 'ntc.tmk.lab@example.test', name: 'Игорь', patronymic: 'Сергеевич', surname: 'Данилов', position: 'Инженер-испытатель', legacyRole: 'member', status: 'active', fixturePassword: true },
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
      { id: NTC_TMK_PROJECT_ID, organizationId: NTC_TMK_ORGANIZATION_ID, corporationId: 1, name: 'Трубные испытания', revision: 1 },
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
  return {
    ...withTasks(seedNtcTmkWorkingData(staffed)),
    sessions: [],
  }
}
