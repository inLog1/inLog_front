import { PERSONAL_MOCK_NAMESPACE } from '../../../shared/config/mock-scenario'
import { MOCK_PROVIDER_ID } from './constants'
import {
  NTC_TMK_ADMIN_USER_ID,
  NTC_TMK_LAB_USER_ID,
  NTC_TMK_ORGANIZATION_ID,
  NTC_TMK_PROJECT_ID,
  NTC_TMK_ROLE_ID,
  ntcTmkGrantIds,
  withNtcTmkDemo,
} from './ntc-tmk-seed'
import {
  SKOLTECH_ADMIN_USER_ID,
  SKOLTECH_LAB_USER_ID,
  SKOLTECH_ORGANIZATION_ID,
  SKOLTECH_PROJECT_ID,
  SKOLTECH_ROLE_ID,
  skoltechGrantIds,
  withSkoltechDemo,
} from './skoltech-seed'
import type { MockState, MockUser } from './types'

const SKOLTECH_ADMIN_EMAIL = 'skoltech.admin@example.test'
const SKOLTECH_LAB_EMAIL = 'skoltech.lab@example.test'
const NTC_TMK_ADMIN_EMAIL = 'ntc.tmk.admin@example.test'
const NTC_TMK_LAB_EMAIL = 'ntc.tmk.lab@example.test'

type DemoAccount = {
  preferredId: number
  email: string
  name: string
  patronymic: string
  surname: string
  position: string
  identityId: string
  externalSubject: string
  membershipId: string
  assignmentId: string
}

type DemoLaboratory = {
  organizationId: number
  projectId: number
  roleId: string
  roleName: string
  grantIds: () => string[]
  fullName: string
  shortName: string
  address: string
  inn: string
  kpp: string
  projectName: string
  ownerMembershipId: string
  accounts: readonly DemoAccount[]
  seed: (state: MockState) => MockState
}

const DEMO_LABORATORIES: readonly DemoLaboratory[] = [
  {
    organizationId: SKOLTECH_ORGANIZATION_ID,
    projectId: SKOLTECH_PROJECT_ID,
    roleId: SKOLTECH_ROLE_ID,
    roleName: 'Сотрудник лаборатории Сколтех',
    grantIds: skoltechGrantIds,
    fullName: 'Сколтех',
    shortName: 'Сколтех',
    address: 'Москва, Большой бульвар, 30',
    inn: '7701000301',
    kpp: '770101301',
    projectName: 'Керновые исследования',
    ownerMembershipId: 'mem-1-401',
    accounts: [
      {
        preferredId: SKOLTECH_ADMIN_USER_ID,
        email: SKOLTECH_ADMIN_EMAIL,
        name: 'Павел',
        patronymic: '',
        surname: 'Гришин',
        position: 'Заведующий лабораторией',
        identityId: 'idn-skoltech-admin',
        externalSubject: 'sub-skoltech-admin',
        membershipId: 'mem-10-401',
        assignmentId: 'asg-skoltech-admin',
      },
      {
        preferredId: SKOLTECH_LAB_USER_ID,
        email: SKOLTECH_LAB_EMAIL,
        name: 'Александр',
        patronymic: '',
        surname: 'Борисов',
        position: 'Инженер-исследователь',
        identityId: 'idn-skoltech-lab',
        externalSubject: 'sub-skoltech-lab',
        membershipId: 'mem-11-401',
        assignmentId: 'asg-skoltech-lab',
      },
    ],
    seed: withSkoltechDemo,
  },
  {
    organizationId: NTC_TMK_ORGANIZATION_ID,
    projectId: NTC_TMK_PROJECT_ID,
    roleId: NTC_TMK_ROLE_ID,
    roleName: 'Сотрудник лаборатории НТЦ ТМК',
    grantIds: ntcTmkGrantIds,
    fullName: 'НТЦ ТМК',
    shortName: 'НТЦ ТМК',
    address: 'Москва, Ленинский проспект, 32',
    inn: '7701000402',
    kpp: '770101402',
    projectName: 'Трубные испытания',
    ownerMembershipId: 'mem-1-402',
    accounts: [
      {
        preferredId: NTC_TMK_ADMIN_USER_ID,
        email: NTC_TMK_ADMIN_EMAIL,
        name: 'Радмир',
        patronymic: '',
        surname: 'Мухамеджанов',
        position: 'Заведующий лабораторией',
        identityId: 'idn-ntc-tmk-admin',
        externalSubject: 'sub-ntc-tmk-admin',
        membershipId: 'mem-12-402',
        assignmentId: 'asg-ntc-tmk-admin',
      },
      {
        preferredId: NTC_TMK_LAB_USER_ID,
        email: NTC_TMK_LAB_EMAIL,
        name: 'Игорь',
        patronymic: 'Сергеевич',
        surname: 'Данилов',
        position: 'Инженер-испытатель',
        identityId: 'idn-ntc-tmk-lab',
        externalSubject: 'sub-ntc-tmk-lab',
        membershipId: 'mem-13-402',
        assignmentId: 'asg-ntc-tmk-lab',
      },
    ],
    seed: withNtcTmkDemo,
  },
]

function isDemoDocument(state: MockState): boolean {
  if (state.namespace === PERSONAL_MOCK_NAMESPACE) return false
  if (state.installationPhase !== 'ready') return false
  return state.users.some((user) => user.email === 'owner@example.test')
}

function hasAccount(state: MockState, email: string): boolean {
  return state.users.some((user) => user.email === email)
}

function laboratoryReady(state: MockState, laboratory: DemoLaboratory): boolean {
  return laboratory.accounts.every((account) => hasAccount(state, account.email))
}

function nextUserId(state: MockState): number {
  return state.users.reduce((max, user) => Math.max(max, user.id), 0) + 1
}

function allocateUserId(state: MockState, preferredId: number): number {
  return state.users.some((user) => user.id === preferredId) ? nextUserId(state) : preferredId
}

function remapId(id: number | null | undefined, mapping: Map<number, number>): number | null | undefined {
  if (typeof id !== 'number') return id
  return mapping.get(id) ?? id
}

function remapAddedUserIds(before: MockState, after: MockState, emails: readonly string[]): MockState {
  const mapping = new Map<number, number>()
  let nextId = nextUserId(after)
  const users = after.users.map((user) => {
    if (!emails.includes(user.email)) return user
    const taken = before.users.some((item) => item.id === user.id && item.email !== user.email)
    if (!taken) return user
    const id = nextId
    nextId += 1
    mapping.set(user.id, id)
    return { ...user, id }
  })
  if (mapping.size === 0) return after

  const beforeIdentityIds = new Set(before.identities.map((item) => item.id))
  const beforeMembershipIds = new Set(before.memberships.map((item) => item.id))
  const beforeAssignmentIds = new Set(before.assignments.map((item) => item.id))
  const beforeEmployeeIds = new Set((before.employees ?? []).map((item) => item.id))
  const beforeTaskIds = new Set(before.tasks.map((item) => item.id))
  const beforeRequestIds = new Set((before.requests ?? []).map((item) => item.id))
  const beforeLabRequestIds = new Set((before.labRequests ?? []).map((item) => item.id))

  return {
    ...after,
    users,
    identities: after.identities.map((item) => (
      beforeIdentityIds.has(item.id) ? item : { ...item, userId: remapId(item.userId, mapping) ?? null }
    )),
    memberships: after.memberships.map((item) => (
      beforeMembershipIds.has(item.id) ? item : { ...item, userId: mapping.get(item.userId) ?? item.userId }
    )),
    assignments: after.assignments.map((item) => (
      beforeAssignmentIds.has(item.id) ? item : { ...item, userId: mapping.get(item.userId) ?? item.userId }
    )),
    employees: (after.employees ?? []).map((item) => (
      beforeEmployeeIds.has(item.id) ? item : { ...item, accountId: remapId(item.accountId, mapping) ?? null }
    )),
    tasks: after.tasks.map((item) => {
      if (beforeTaskIds.has(item.id)) return item
      return {
        ...item,
        creatorId: mapping.get(item.creatorId) ?? item.creatorId,
        doers: item.doers.map((doer) => ({ ...doer, userId: mapping.get(doer.userId) ?? doer.userId })),
        supervisor: item.supervisor
          ? { ...item.supervisor, userId: mapping.get(item.supervisor.userId) ?? item.supervisor.userId }
          : item.supervisor,
      }
    }),
    requests: after.requests?.map((item) => {
      if (beforeRequestIds.has(item.id)) return item
      return {
        ...item,
        authorId: mapping.get(item.authorId) ?? item.authorId,
        sentByUserId: typeof item.sentByUserId === 'number' ? mapping.get(item.sentByUserId) ?? item.sentByUserId : item.sentByUserId,
        reviewStartedByUserId: typeof item.reviewStartedByUserId === 'number' ? mapping.get(item.reviewStartedByUserId) ?? item.reviewStartedByUserId : item.reviewStartedByUserId,
        returnedByUserId: typeof item.returnedByUserId === 'number' ? mapping.get(item.returnedByUserId) ?? item.returnedByUserId : item.returnedByUserId,
        rejectedByUserId: typeof item.rejectedByUserId === 'number' ? mapping.get(item.rejectedByUserId) ?? item.rejectedByUserId : item.rejectedByUserId,
        withdrawnByUserId: typeof item.withdrawnByUserId === 'number' ? mapping.get(item.withdrawnByUserId) ?? item.withdrawnByUserId : item.withdrawnByUserId,
      }
    }),
    labRequests: after.labRequests?.map((item) => {
      if (beforeLabRequestIds.has(item.id)) return item
      return {
        ...item,
        authorId: typeof item.authorId === 'number' ? mapping.get(item.authorId) ?? item.authorId : item.authorId,
      }
    }),
  }
}

function addMissingAccounts(state: MockState, laboratory: DemoLaboratory): MockState {
  let next = state
  if (!next.organizations.some((item) => item.id === laboratory.organizationId)) {
    next = {
      ...next,
      organizations: [
        ...next.organizations,
        {
          id: laboratory.organizationId,
          corporationId: 1,
          kind: 'laboratory',
          fullName: laboratory.fullName,
          shortName: laboratory.shortName,
          address: laboratory.address,
          inn: laboratory.inn,
          kpp: laboratory.kpp,
          revision: 1,
        },
      ],
    }
  }
  if (!next.projects.some((item) => item.id === laboratory.projectId)) {
    next = {
      ...next,
      projects: [
        ...next.projects,
        {
          id: laboratory.projectId,
          organizationId: laboratory.organizationId,
          corporationId: 1,
          name: laboratory.projectName,
          revision: 1,
        },
      ],
    }
  }
  if (!next.roles.some((role) => role.id === laboratory.roleId)) {
    next = {
      ...next,
      roles: [
        ...next.roles,
        {
          id: laboratory.roleId,
          displayName: laboratory.roleName,
          grantIds: laboratory.grantIds(),
          delegationGrantIds: [],
          ownerScope: { type: 'organization', organizationId: laboratory.organizationId, corporationId: 1 },
        },
      ],
    }
  }
  if (
    next.users.some((user) => user.id === 1)
    && !next.memberships.some((item) => item.userId === 1 && item.organizationId === laboratory.organizationId)
  ) {
    next = {
      ...next,
      memberships: [
        ...next.memberships,
        { id: laboratory.ownerMembershipId, userId: 1, organizationId: laboratory.organizationId, kind: 'laboratory' },
      ],
    }
  }

  for (const account of laboratory.accounts) {
    if (hasAccount(next, account.email)) continue
    const id = allocateUserId(next, account.preferredId)
    const user: MockUser = {
      id,
      email: account.email,
      name: account.name,
      patronymic: account.patronymic,
      surname: account.surname,
      position: account.position,
      legacyRole: 'member',
      status: 'active',
      fixturePassword: true,
    }
    next = {
      ...next,
      users: [...next.users, user],
      identities: next.identities.some((item) => item.id === account.identityId)
        ? next.identities
        : [
          ...next.identities,
          {
            id: account.identityId,
            providerId: MOCK_PROVIDER_ID,
            externalSubject: account.externalSubject,
            email: account.email,
            userId: id,
          },
        ],
      memberships: next.memberships.some((item) => item.id === account.membershipId)
        ? next.memberships
        : [
          ...next.memberships,
          { id: account.membershipId, userId: id, organizationId: laboratory.organizationId, kind: 'laboratory' },
        ],
      assignments: next.assignments.some((item) => item.id === account.assignmentId)
        ? next.assignments
        : [
          ...next.assignments,
          {
            id: account.assignmentId,
            userId: id,
            roleId: laboratory.roleId,
            scope: { type: 'organization', organizationId: laboratory.organizationId, corporationId: 1 },
          },
        ],
    }
  }
  return next
}

function attachLaboratory(state: MockState, laboratory: DemoLaboratory): MockState {
  if (laboratoryReady(state, laboratory)) return state
  const sessions = state.sessions
  const emails = laboratory.accounts.map((account) => account.email)
  if (!state.organizations.some((item) => item.id === laboratory.organizationId)) {
    try {
      const seeded = remapAddedUserIds(state, laboratory.seed(state), emails)
      if (laboratoryReady(seeded, laboratory)) return { ...seeded, sessions }
    } catch {
      // The saved document stays readable. Login still needs the missing accounts.
    }
  }
  return { ...addMissingAccounts(state, laboratory), sessions }
}

/**
 * Adds the Skoltech and NTC TMK demonstration laboratories to a saved demo document
 * that was stored before those accounts existed. Personal installations stay unchanged.
 * Existing sessions, names and unrelated records are kept.
 */
export function ensureDemoLaboratories(state: MockState): MockState {
  if (!isDemoDocument(state)) return state
  return DEMO_LABORATORIES.reduce((current, laboratory) => attachLaboratory(current, laboratory), state)
}
