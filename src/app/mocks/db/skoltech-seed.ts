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

export const SKOLTECH_ORGANIZATION_ID = 401
export const SKOLTECH_PROJECT_ID = 1301
export const SKOLTECH_ADMIN_USER_ID = 10
export const SKOLTECH_LAB_USER_ID = 11
export const SKOLTECH_ROLE_ID = 'role-skoltech-lab'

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
export function skoltechGrantIds(): string[] {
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
  productId: number,
  marking: string,
): { state: MockState; sample: Sample } {
  const created = registerSample(state, token, {
    organizationId: SKOLTECH_ORGANIZATION_ID,
    sampleType: 'Другое',
    field: 'Завод «Северный прокат»',
    well: marking,
    location: 'Склад проб Сколтех',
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
  const organizationId = SKOLTECH_ORGANIZATION_ID
  const departments = [
    { id: 'dept-skoltech-lab', name: 'Испытательная лаборатория', code: 'ИЛ' },
    { id: 'dept-skoltech-mech', name: 'Механические испытания', code: 'МИ' },
    { id: 'dept-skoltech-chem', name: 'Химический анализ', code: 'ХА' },
  ]
  const workplaces = [
    { id: 'wp-skoltech-tensile', name: 'Разрывная машина', departmentId: 'dept-skoltech-mech' },
    { id: 'wp-skoltech-chem', name: 'Спектрометр', departmentId: 'dept-skoltech-chem' },
  ]
  const positions = [
    { id: 'de:401:positions:head', title: 'Заведующий лабораторией' },
    { id: 'de:401:positions:engineer', title: 'Инженер-испытатель' },
    { id: 'de:401:positions:chemist', title: 'Инженер-химик' },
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
          [personnelFieldId(organizationId, 'last-name')]: 'Савельева',
          [personnelFieldId(organizationId, 'first-name')]: 'Марина',
          [personnelFieldId(organizationId, 'patronymic')]: 'Олеговна',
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
          [personnelFieldId(organizationId, 'last-name')]: 'Котов',
          [personnelFieldId(organizationId, 'first-name')]: 'Дмитрий',
          [personnelFieldId(organizationId, 'patronymic')]: 'Андреевич',
          [personnelFieldId(organizationId, 'email')]: 'skoltech.lab@example.test',
          [personnelFieldId(organizationId, 'department')]: 'dept-skoltech-mech',
          [personnelFieldId(organizationId, 'position')]: 'de:401:positions:engineer',
          [personnelFieldId(organizationId, 'personnel-number')]: 'СТ-014',
        },
        rows: [],
      },
      {
        id: 'emp-skoltech-chemist',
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
          [personnelFieldId(organizationId, 'department')]: 'dept-skoltech-chem',
          [personnelFieldId(organizationId, 'position')]: 'de:401:positions:chemist',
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
      { id: 831, projectId: SKOLTECH_PROJECT_ID, name: 'трубы', isSystemic: false },
      { id: 832, projectId: SKOLTECH_PROJECT_ID, name: 'испытания', isSystemic: false },
    ],
    tasks: [
      ...state.tasks,
      {
        id: 9301,
        projectId: SKOLTECH_PROJECT_ID,
        slug: 'pipe-tensile',
        name: 'Растяжение партии Т-219',
        description: 'Испытание образцов трубы 219×8 для завода «Северный прокат».',
        creatorId: SKOLTECH_ADMIN_USER_ID,
        priority: 'important',
        statusId: 532,
        statusPosition: 1,
        dueDateStart: '2026-12-16',
        dueDateEnd: '2026-12-22',
        parentId: null,
        archived: false,
        isTemplate: false,
        tagIds: [831, 832],
        doers: [{ id: 1, userId: SKOLTECH_LAB_USER_ID }],
        supervisor: { id: 1, userId: SKOLTECH_ADMIN_USER_ID },
        createdAt: '2026-12-16T08:00:00.000Z',
      },
      {
        id: 9302,
        projectId: SKOLTECH_PROJECT_ID,
        slug: 'heat-chemistry',
        name: 'Химия плавки 2412',
        description: 'Проверить химический состав леденцовой пробы плавки 2412.',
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

function withLabRequests(state: MockState, token: string, productId: number, sampleId: string): MockState {
  const workspace = readLabWorkspace(state, token, SKOLTECH_ORGANIZATION_ID)
  if (workspace.status !== 200) fail('lab-workspace', workspace.body)
  const data = workspace.body as LabWorkspace
  const command: LabSave = {
    settingsRevision: data.settings.revision,
    values: {
      title: 'Приёмка трубы 219×8',
      customer: 'Завод «Северный прокат»',
      due: '2026-12-24',
      priority: 'Высокий',
      basis: 'Договор СТ-12/26',
    },
    objects: [{ nodeId: nodeId(state, 'Изделие / заготовка'), recordId: productId }],
    drafts: [],
    assignments: [],
  }
  const research = researchChoices(data.settings, data.nodes, data.fields).find((tab) => tab.label === 'Растяжение')
    ?? researchChoices(data.settings, data.nodes, data.fields)[0]
  if (research?.fields[0]) {
    command.assignments = [{
      id: 'line-skoltech-1',
      tabId: research.id,
      fieldIds: [research.fields[0].id],
      sampleIds: [sampleId],
      note: 'Плановое испытание на растяжение',
    }]
  }
  const draft = saveLabRequest(state, token, SKOLTECH_ORGANIZATION_ID, command)
  if (draft.status !== 201) fail('lab-draft', draft.body)
  const sent = saveLabRequest(draft.state, token, SKOLTECH_ORGANIZATION_ID, { ...command, advance: true, values: { ...command.values, title: 'Входной контроль плавки 2412' } })
  if (sent.status !== 201) fail('lab-sent', sent.body)
  return sent.state
}

/** Fresh demonstration laboratory named Сколтех. Saved documents are not rewritten. */
export function withSkoltechDemo(state: MockState): MockState {
  if (state.organizations.some((item) => item.id === SKOLTECH_ORGANIZATION_ID)) return state
  const grantIds = skoltechGrantIds()
  const withOrg: MockState = {
    ...state,
    users: [
      ...state.users,
      { id: SKOLTECH_ADMIN_USER_ID, email: 'skoltech.admin@example.test', name: 'Марина', patronymic: 'Олеговна', surname: 'Савельева', position: 'Заведующий лабораторией', legacyRole: 'member', status: 'active', fixturePassword: true },
      { id: SKOLTECH_LAB_USER_ID, email: 'skoltech.lab@example.test', name: 'Дмитрий', patronymic: 'Андреевич', surname: 'Котов', position: 'Инженер-испытатель', legacyRole: 'member', status: 'active', fixturePassword: true },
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
      { id: SKOLTECH_PROJECT_ID, organizationId: SKOLTECH_ORGANIZATION_ID, corporationId: 1, name: 'Трубные испытания', revision: 1 },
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
  const owner = ownerSession(staffed)
  const applied = applyConstructorTemplate(owner.state, owner.token, SKOLTECH_ORGANIZATION_ID, STEEL_PIPE_TEMPLATE_ID)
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
  const requested = withLabRequests(secondSample.state, owner.token, product.id, firstSample.sample.id)
  return {
    ...withTasks(requested),
    sessions: [],
  }
}
