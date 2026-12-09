import { describe, expect, it } from 'vitest'
import { directoryFieldId, directoryId, personnelFieldId } from '../../../entities/personnel/model/template'
import { personnelBlockId } from '../../../entities/personnel/model/structure'
import { defaultTableConfig } from '../../../entities/personnel/model/table-config'
import { switchUser } from '../auth/flow'
import { createEmptyInstallation } from '../db/empty-installation'
import { migrateMockDocument } from '../db/migrate'
import type { MockState, MockUser } from '../db/types'
import { configureInstallation, createOrganization } from '../installation/service'
import { createDirectoryRecord } from './directories'
import { createEmployee, updateEmployee } from './employees'
import {
  archiveCourse,
  assignCourse,
  createCourse,
  createDocument,
  deleteCourse,
  deleteDocument,
  readAdmissions,
  readCourses,
  readDocuments,
  readSchedule,
} from './records'

const draft = {
  corporationName: 'Север',
  givenName: 'Алина',
  surname: 'Власова',
  email: 'owner@records.test',
  salt: 'salt',
  hash: 'hash',
}

function installation() {
  return configureInstallation(createEmptyInstallation('records-memory'), draft)
}

function tokenFor(state: MockState, userId = 1) {
  const issued = switchUser(state, userId)
  const token = issued.body && typeof issued.body === 'object' && 'access_token' in issued.body
    ? String(issued.body.access_token)
    : ''
  return { state: issued.state, token }
}

function opened() {
  const ready = installation()
  const created = createOrganization(ready, 1, {
    fullName: 'Лаборатория Север',
    shortName: 'Север',
    address: 'Полевая, 1',
    kind: 'laboratory',
  })
  if (!('organization' in created)) throw new Error('organization')
  const session = tokenFor(created.state)
  return { ...session, organizationId: created.organization.id }
}

function iso(offsetDays: number): string {
  const today = new Date()
  const date = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate() + offsetDays))
  return date.toISOString().slice(0, 10)
}

function names(organizationId: number, surname: string, given: string) {
  return {
    [personnelFieldId(organizationId, 'last-name')]: surname,
    [personnelFieldId(organizationId, 'first-name')]: given,
  }
}

function codeOf(body: unknown): string {
  return body && typeof body === 'object' && 'code' in body ? String(body.code) : ''
}

function employeeOf(body: unknown): { id: string; revision: number } {
  if (!body || typeof body !== 'object' || !('employee' in body)) throw new Error('employee')
  const employee = body.employee as { id: string; revision: number }
  return employee
}

describe('personnel records', () => {
  it('does not invent employees or courses when the course list is added', () => {
    const { state, token, organizationId } = opened()
    const hired = createEmployee(state, token, {
      organizationId,
      values: names(organizationId, 'Иванов', 'Иван'),
    })
    expect(hired.status).toBe(201)
    const { trainingCourses: _courses, ...withoutCourses } = hired.state
    const migrated = migrateMockDocument({ ...withoutCourses, schemaVersion: 21 })
    expect(migrated?.changed).toBe(true)
    expect(migrated?.state.employees).toEqual(hired.state.employees)
    expect(migrated?.state.trainingCourses).toEqual([])
    expect(migrated?.state.personnelConfigs.find((item) => item.organizationId === organizationId)?.blocks?.some((block) => block.id === personnelBlockId(organizationId, 'training'))).toBe(true)
  })

  it('keeps one training row per course and computes the next date from the last completion', () => {
    const { state, token, organizationId } = opened()
    const course = createCourse(state, token, {
      organizationId,
      title: 'Охрана труда',
      organizer: 'Учебный центр',
      periodicity: { count: 10, unit: 'day' },
      program: 'Вводный',
    })
    expect(course.status).toBe(201)
    const courseId = (course.body as { course: { id: string } }).course.id
    const other = createCourse(course.state, token, {
      organizationId,
      title: 'Первая помощь',
      organizer: '',
      periodicity: { count: 1, unit: 'year' },
      program: '',
    })
    const otherId = (other.body as { course: { id: string } }).course.id
    const hired = createEmployee(other.state, token, {
      organizationId,
      values: names(organizationId, 'Петров', 'Пётр'),
      rows: [
        {
          id: 'new:near',
          blockId: personnelBlockId(organizationId, 'training'),
          values: {
            [personnelFieldId(organizationId, 'training-course')]: courseId,
            [personnelFieldId(organizationId, 'training-completed-on')]: iso(0),
          },
        },
        {
          id: 'new:explicit',
          blockId: personnelBlockId(organizationId, 'training'),
          values: {
            [personnelFieldId(organizationId, 'training-course')]: otherId,
            [personnelFieldId(organizationId, 'training-completed-on')]: iso(-400),
            [personnelFieldId(organizationId, 'training-next-on')]: iso(40),
          },
        },
      ],
    })
    expect(hired.status).toBe(201)
    const hidden = {
      ...hired.state,
      personnelConfigs: hired.state.personnelConfigs.map((config) => config.organizationId === organizationId
        ? {
          ...config,
          fields: config.fields.map((field) => field.key === 'training-next-on' ? { ...field, visible: false } : field),
        }
        : config),
    }
    const schedule = readSchedule(hidden, token, organizationId, 'training')
    expect(schedule.status).toBe(200)
    const body = schedule.body as {
      available: boolean
      metrics: { employees: number; rows: number; soon: number }
      rows: Array<{ courseId: string; nextOn: string; status: string; lastOn: string }>
    }
    expect(body.available).toBe(true)
    expect(body.metrics).toMatchObject({ employees: 1, rows: 2, soon: 1 })
    const computed = body.rows.find((row) => row.courseId === courseId)
    const explicit = body.rows.find((row) => row.courseId === otherId)
    expect(computed).toMatchObject({ lastOn: iso(0), nextOn: iso(10), status: 'soon' })
    expect(explicit).toMatchObject({ nextOn: iso(40), status: 'ok' })
    const catalog = readCourses(hidden, token, organizationId)
    const courses = (catalog.body as { courses: Array<{ id: string; assigned: number; nearest: string }> }).courses
    expect(courses.find((item) => item.id === courseId)).toMatchObject({ assigned: 1, nearest: iso(10) })
  })

  it('assigns a course once per employee and refuses another organization', () => {
    const first = opened()
    const secondCreated = createOrganization(first.state, 1, {
      fullName: 'Лаборатория Юг',
      shortName: 'Юг',
      address: 'Офис, 2',
      kind: 'laboratory',
    })
    if (!('organization' in secondCreated)) throw new Error('second')
    const session = tokenFor(secondCreated.state)
    const north = createEmployee(session.state, session.token, {
      organizationId: first.organizationId,
      values: names(first.organizationId, 'Северный', 'Олег'),
    })
    const south = createEmployee(north.state, session.token, {
      organizationId: secondCreated.organization.id,
      values: names(secondCreated.organization.id, 'Южный', 'Марк'),
    })
    const course = createCourse(south.state, session.token, {
      organizationId: first.organizationId,
      title: 'Дозиметрия',
      organizer: 'Север',
      periodicity: null,
      program: '',
    })
    const courseId = (course.body as { course: { id: string; revision: number } }).course.id
    const northId = employeeOf(north.body).id
    const southId = employeeOf(south.body).id
    const assigned = assignCourse(course.state, session.token, courseId, {
      organizationId: first.organizationId,
      employeeIds: [northId, northId],
    })
    expect(assigned.status).toBe(200)
    expect(assigned.body).toEqual({ assigned: [northId], skipped: [] })
    const again = assignCourse(assigned.state, session.token, courseId, {
      organizationId: first.organizationId,
      employeeIds: [northId],
    })
    expect(again.body).toEqual({ assigned: [], skipped: [northId] })
    const foreign = assignCourse(again.state, session.token, courseId, {
      organizationId: first.organizationId,
      employeeIds: [southId],
    })
    expect(foreign.status).toBe(400)
    expect(codeOf(foreign.body)).toBe('not_found')
    expect(foreign.state.employees.find((item) => item.id === southId)?.rows ?? []).toEqual([])
    const schedule = readSchedule(again.state, session.token, first.organizationId, 'training')
    const rows = (schedule.body as { rows: Array<{ employeeId: string; courseId: string; status: string }> }).rows
    expect(rows).toEqual([expect.objectContaining({ employeeId: northId, courseId, status: 'unset' })])
    const removed = deleteCourse(again.state, session.token, courseId, first.organizationId, 1)
    expect(removed.status).toBe(409)
    expect(codeOf(removed.body)).toBe('course_in_use')
    const archived = archiveCourse(again.state, session.token, courseId, {
      organizationId: first.organizationId,
      expectedRevision: 1,
      archived: true,
    })
    expect(archived.status).toBe(200)
    expect(again.state.employees.find((item) => item.id === northId)?.rows).toHaveLength(1)
    const unused = createCourse(archived.state, session.token, {
      organizationId: first.organizationId,
      title: 'Пустой курс',
      organizer: '',
      periodicity: { count: 0, unit: 'day' },
      program: '',
    })
    expect(unused.status).toBe(400)
  })

  it('derives admission status from the same permit rows and does not treat a missing end date as unlimited', () => {
    const { state, token, organizationId } = opened()
    const method = createDirectoryRecord(state, token, directoryId(organizationId, 'work-methods'), {
      organizationId,
      values: { [directoryFieldId(organizationId, 'work-methods', 'title')]: 'Отбор проб' },
    })
    expect(method.status).toBe(201)
    const methodId = (method.body as { id: string }).id
    const hired = createEmployee(method.state, token, {
      organizationId,
      values: names(organizationId, 'Соколова', 'Анна'),
      rows: [
        permit(organizationId, methodId, { from: iso(-10), until: iso(20) }),
        permit(organizationId, methodId, { from: iso(5), until: iso(40) }),
        permit(organizationId, methodId, { from: iso(-40), until: iso(-1) }),
        permit(organizationId, methodId, { from: iso(-5), until: '' }),
        permit(organizationId, methodId, { from: iso(-5), until: iso(80), revoked: true }),
      ],
    })
    expect(hired.status).toBe(201)
    const listed = readAdmissions(hired.state, token, organizationId)
    const rows = (listed.body as { metrics: { employees: number; rows: number }; rows: Array<{ status: string }> }).rows
    expect(rows.map((row) => row.status)).toEqual(['soon', 'pending', 'expired', 'unset', 'revoked'])
    expect((listed.body as { metrics: { employees: number; rows: number } }).metrics).toMatchObject({ employees: 1, rows: 5 })
  })

  it('stores a document on the employee card and removes that same row', () => {
    const { state, token, organizationId } = opened()
    const hired = createEmployee(state, token, {
      organizationId,
      values: names(organizationId, 'Орлова', 'Мария'),
    })
    const employee = employeeOf(hired.body)
    const file = JSON.stringify({ name: 'order.pdf', mime: 'application/pdf', size: 12, data: 'data:application/pdf;base64,QQ==' })
    const created = createDocument(hired.state, token, {
      organizationId,
      employeeId: employee.id,
      expectedRevision: employee.revision,
      title: 'Приказ о приёме',
      kindId: '',
      file,
      date: iso(0),
      number: '12',
      until: '',
      note: '',
    })
    expect(created.status).toBe(200)
    const stored = created.state.employees.find((item) => item.id === employee.id)
    expect(stored?.rows).toHaveLength(1)
    expect(stored?.rows?.[0]?.values[personnelFieldId(organizationId, 'document-title')]).toBe('Приказ о приёме')
    const listed = readDocuments(created.state, token, organizationId)
    const rows = (listed.body as { rows: Array<{ employeeId: string; title: string; fileName: string; fileStored: boolean; rowId: string }> }).rows
    expect(rows).toEqual([expect.objectContaining({
      employeeId: employee.id,
      title: 'Приказ о приёме',
      fileName: 'order.pdf',
      fileStored: true,
    })])
    const removed = deleteDocument(created.state, token, rows[0]?.rowId ?? '', {
      organizationId,
      employeeId: employee.id,
      expectedRevision: stored?.revision,
    })
    expect(removed.status).toBe(200)
    expect(removed.state.employees.find((item) => item.id === employee.id)?.rows).toEqual([])
    const foreign = createDocument(removed.state, token, {
      organizationId,
      employeeId: 'emp-other-org',
      expectedRevision: 1,
      title: 'Чужой',
      file: '',
      date: '',
      number: '',
      until: '',
      note: '',
    })
    expect(foreign.status).toBe(404)
  })

  it('refuses a reader and a narrowed table without changing the stored rows', () => {
    const { state, token, organizationId } = opened()
    const hired = createEmployee(state, token, {
      organizationId,
      values: names(organizationId, 'Иванов', 'Иван'),
    })
    const limited = withReader(hired.state, organizationId)
    const session = tokenFor(limited, 40)
    const denied = createCourse(session.state, session.token, {
      organizationId,
      title: 'Закрытый курс',
      organizer: '',
      periodicity: null,
      program: '',
    })
    expect(denied.status).toBe(403)
    expect(denied.state.trainingCourses ?? []).toEqual([])
    const anonymous = readSchedule(session.state, null, organizationId, 'training')
    expect(anonymous.status).toBe(401)
    const narrowed = {
      ...session.state,
      personnelConfigs: session.state.personnelConfigs.map((config) => config.organizationId === organizationId
        ? {
          ...config,
          tableConfigs: [{ ...defaultTableConfig('schedule.training'), access: { mode: 'roles' as const, viewRoleIds: ['role-nobody'], editRoleIds: [] } }],
          blocks: (config.blocks ?? []).map((block) => block.id === personnelBlockId(organizationId, 'medical')
            ? { ...block, access: { mode: 'roles' as const, viewRoleIds: [], editRoleIds: [] } }
            : block),
        }
        : config),
    }
    const table = readSchedule(narrowed, session.token, organizationId, 'training')
    expect(table.status).toBe(403)
    expect(codeOf(table.body)).toBe('table_forbidden')
    const medical = readSchedule(narrowed, session.token, organizationId, 'medical')
    expect(medical.status).toBe(200)
    expect(medical.body).toMatchObject({ available: false, reason: 'access', rows: [] })
    const owner = readSchedule(narrowed, token, organizationId, 'training')
    expect(owner.status).toBe(200)
  })

  it('updates the schedule when the card changes the next training date', () => {
    const { state, token, organizationId } = opened()
    const course = createCourse(state, token, {
      organizationId,
      title: 'Пожарная безопасность',
      organizer: '',
      periodicity: { count: 1, unit: 'year' },
      program: '',
    })
    const courseId = (course.body as { course: { id: string } }).course.id
    const hired = createEmployee(course.state, token, {
      organizationId,
      values: names(organizationId, 'Лебедев', 'Игорь'),
      rows: [{
        id: 'new:train',
        blockId: personnelBlockId(organizationId, 'training'),
        values: {
          [personnelFieldId(organizationId, 'training-course')]: courseId,
          [personnelFieldId(organizationId, 'training-next-on')]: iso(-1),
        },
      }],
    })
    const employee = employeeOf(hired.body)
    const before = readSchedule(hired.state, token, organizationId, 'training')
    expect((before.body as { rows: Array<{ status: string }> }).rows[0]?.status).toBe('overdue')
    const row = hired.state.employees.find((item) => item.id === employee.id)?.rows?.[0]
    const saved = updateEmployee(hired.state, token, employee.id, {
      organizationId,
      expectedRevision: employee.revision,
      values: names(organizationId, 'Лебедев', 'Игорь'),
      rows: [{
        id: row?.id,
        blockId: personnelBlockId(organizationId, 'training'),
        values: {
          [personnelFieldId(organizationId, 'training-course')]: courseId,
          [personnelFieldId(organizationId, 'training-next-on')]: iso(0),
        },
      }],
    })
    expect(saved.status).toBe(200)
    const after = readSchedule(saved.state, token, organizationId, 'training')
    expect((after.body as { rows: Array<{ status: string; nextOn: string }> }).rows[0]).toMatchObject({
      status: 'soon',
      nextOn: iso(0),
    })
  })
})

function permit(
  organizationId: number,
  methodId: string,
  input: { from: string; until: string; revoked?: boolean },
) {
  return {
    id: `new:${input.from}:${input.until}:${input.revoked ? 'revoked' : 'open'}`,
    blockId: personnelBlockId(organizationId, 'permits'),
    values: {
      [personnelFieldId(organizationId, 'permit-method')]: methodId,
      [personnelFieldId(organizationId, 'permit-from')]: input.from,
      [personnelFieldId(organizationId, 'permit-until')]: input.until,
      ...(input.revoked ? { [personnelFieldId(organizationId, 'permit-revoked')]: true } : {}),
    },
  }
}

function withReader(state: MockState, organizationId: number): MockState {
  const user: MockUser = {
    id: 40,
    email: 'reader@records.test',
    name: 'Чтец',
    patronymic: '',
    surname: 'Кадровый',
    position: 'Сотрудник',
    legacyRole: 'member',
    status: 'active',
  }
  return {
    ...state,
    users: [...state.users, user],
    roles: [...state.roles, {
      id: 'role-reader',
      displayName: 'Только чтение',
      description: '',
      grantIds: [state.grants.find((grant) => grant.resource === 'personnel' && grant.action === 'read')?.id ?? ''],
      delegationGrantIds: [],
      ownerScope: { type: 'organization', organizationId, corporationId: state.corporation.id },
    }],
    assignments: [...state.assignments, {
      id: 'assign-reader',
      userId: 40,
      roleId: 'role-reader',
      scope: { type: 'organization', organizationId, corporationId: state.corporation.id },
    }],
    memberships: [...state.memberships, { id: 'mem-reader', userId: 40, organizationId, kind: 'laboratory' }],
  }
}
