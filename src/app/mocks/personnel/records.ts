import { layerAllows } from '../../../entities/personnel/model/access'
import { deadlineDays, deadlineStatus, nextTrainingDate, permitIsAdmitted, permitStatus } from '../../../entities/personnel/model/deadlines'
import { parseStoredFile } from '../../../entities/personnel/model/personnel-files'
import type {
  AdmissionResponse,
  AdmissionRow,
  AttestationScheduleRow,
  CourseListResponse,
  CourseListRow,
  DocumentResponse,
  DocumentRow,
  MedicalScheduleRow,
  RecordMetrics,
  ScheduleKind,
  ScheduleResponse,
  TrainingScheduleRow,
} from '../../../entities/personnel/model/record-views'
import { blockRows, defaultScheduleViews, fieldByKey, flagValue, textValue } from '../../../entities/personnel/model/system-records'
import { personnelBlockId } from '../../../entities/personnel/model/structure'
import { isPersonnelTableId, resolvedTableConfig, tableAllows, type PersonnelTableId } from '../../../entities/personnel/model/table-config'
import type {
  CoursePeriodicity,
  CoursePeriodUnit,
  Employee,
  PersonnelConfig,
  PersonnelField,
  PersonnelRepeatRow,
  PersonnelValue,
  TrainingCourse,
} from '../../../entities/personnel/model/types'
import { COURSE_PERIOD_UNITS } from '../../../entities/personnel/model/types'
import type { FlowResult } from '../auth/flow'
import type { MockState } from '../db/types'
import { allowedKeys, done, enter, optionalText, problem, requiredText, revisionOf } from './gate'
import { findReference } from './directories'
import { viewerIsSuperadmin, viewerRoleIds } from './config-write'
import { canEditField } from './visibility'

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

function configOf(state: MockState, organizationId: number): PersonnelConfig | null {
  return (state.personnelConfigs ?? []).find((item) => item.organizationId === organizationId) ?? null
}

function courseList(state: MockState, organizationId: number): TrainingCourse[] {
  return (state.trainingCourses ?? []).filter((course) => course.organizationId === organizationId)
}

function activeEmployees(state: MockState, organizationId: number): Employee[] {
  return (state.employees ?? []).filter((employee) => employee.organizationId === organizationId && !employee.archived)
}

type Viewer = { roleIds: string[]; superadmin: boolean }

function viewerOf(state: MockState, userId: number, organizationId: number): Viewer {
  return {
    roleIds: viewerRoleIds(state, userId, organizationId),
    superadmin: viewerIsSuperadmin(state, userId),
  }
}

function fieldReadable(config: PersonnelConfig, key: string, viewer: Viewer): PersonnelField | null {
  const field = fieldByKey(config, key)
  if (!field || field.archived) return null
  const tab = config.tabs.find((item) => item.id === field.tabId)
  const block = (config.blocks ?? []).find((item) => item.id === field.blockId)
  if (tab?.archived || block?.archived) return null
  if (!layerAllows([tab?.access, block?.access, field.access], viewer.roleIds, 'view', viewer.superadmin)) return null
  return field
}

function blockReadable(config: PersonnelConfig, blockKey: string, viewer: Viewer): boolean {
  const block = (config.blocks ?? []).find((item) => item.id === personnelBlockId(config.organizationId, blockKey))
  if (!block || block.archived) return false
  const tab = config.tabs.find((item) => item.id === block.tabId)
  if (tab?.archived) return false
  return layerAllows([tab?.access, block.access], viewer.roleIds, 'view', viewer.superadmin)
}

function labelOf(state: MockState, organizationId: number, field: PersonnelField | null, id: string): string {
  if (!field || !id) return ''
  return findReference(state, organizationId, field.directoryKey, id)?.label ?? ''
}

type Person = {
  employee: Employee
  name: string
  departmentId: string
  department: string
  position: string
}

function people(state: MockState, config: PersonnelConfig): Person[] {
  const departmentField = fieldByKey(config, 'department')
  const positionField = fieldByKey(config, 'position')
  return activeEmployees(state, config.organizationId).map((employee) => {
    const name = ['last-name', 'first-name', 'patronymic']
      .map((key) => textValue(employee.values, fieldByKey(config, key)))
      .filter(Boolean)
      .join(' ')
    const departmentId = textValue(employee.values, departmentField)
    return {
      employee,
      name,
      departmentId,
      department: labelOf(state, config.organizationId, departmentField ?? null, departmentId),
      position: labelOf(state, config.organizationId, positionField ?? null, textValue(employee.values, positionField)),
    }
  })
}

function emptyMetrics(): RecordMetrics {
  return { employees: 0, rows: 0, overdue: 0, soon: 0 }
}

function metricsOf(rows: ReadonlyArray<{ employeeId: string; status: string }>): RecordMetrics {
  const employees = new Set(rows.map((row) => row.employeeId))
  const overdue = new Set(rows.filter((row) => row.status === 'overdue' || row.status === 'expired').map((row) => row.employeeId))
  const soon = new Set(rows.filter((row) => row.status === 'soon' && !overdue.has(row.employeeId)).map((row) => row.employeeId))
  return { employees: employees.size, rows: rows.length, overdue: overdue.size, soon: soon.size }
}

function openTable(
  state: MockState,
  token: string | null,
  organizationId: number,
  tableId: PersonnelTableId,
  action: 'read' | 'update' | 'archive',
): { ok: true; userId: number; config: PersonnelConfig; viewer: Viewer } | { ok: false; result: FlowResult } {
  const permission = action === 'read' ? 'read' : action === 'archive' ? 'archive' : 'update'
  const who = enter(state, token, organizationId, 'personnel', permission)
  if (!who.ok) return { ok: false, result: who.result }
  const config = configOf(state, organizationId)
  if (!config) return { ok: false, result: done(state, 200, { initialized: false, available: false, reason: 'workspace', metrics: emptyMetrics(), rows: [], courses: [] }) }
  const viewer = viewerOf(state, who.user.id, organizationId)
  if (!tableAllows(resolvedTableConfig(config, tableId), viewer.roleIds, viewer.superadmin)) {
    return { ok: false, result: problem(state, 403, 'table_forbidden') }
  }
  return { ok: true, userId: who.user.id, config, viewer }
}

function scheduleAccess(config: PersonnelConfig, kind: ScheduleKind, viewer: Viewer): boolean {
  const views = config.scheduleViews?.length ? config.scheduleViews : defaultScheduleViews(config.organizationId)
  const view = views.find((item) => item.key === kind)
  if (!view) return true
  return layerAllows([view.access], viewer.roleIds, 'view', viewer.superadmin)
}

export function readSchedule(
  state: MockState,
  token: string | null,
  organizationId: number,
  kind: string,
): FlowResult {
  if (kind !== 'training' && kind !== 'attestation' && kind !== 'medical') return problem(state, 400, 'invalid_value')
  const tableId = `schedule.${kind}` as PersonnelTableId
  const opened = openTable(state, token, organizationId, tableId, 'read')
  if (!opened.ok) return opened.result
  if (!scheduleAccess(opened.config, kind, opened.viewer)) {
    return done(state, 200, { initialized: true, available: false, reason: 'access', metrics: emptyMetrics(), rows: [] } satisfies ScheduleResponse)
  }
  if (kind === 'medical' && !blockReadable(opened.config, 'medical', opened.viewer)) {
    return done(state, 200, { initialized: true, available: false, reason: 'access', metrics: emptyMetrics(), rows: [] })
  }
  const rows = kind === 'training'
    ? trainingRows(state, opened.config, opened.viewer)
    : kind === 'attestation'
      ? attestationRows(state, opened.config, opened.viewer)
      : medicalRows(state, opened.config, opened.viewer)
  return done(state, 200, { initialized: true, available: true, metrics: metricsOf(rows), rows })
}

function trainingRows(state: MockState, config: PersonnelConfig, viewer: Viewer): TrainingScheduleRow[] {
  if (!blockReadable(config, 'training', viewer)) return []
  const courseField = fieldReadable(config, 'training-course', viewer)
  const lastField = fieldReadable(config, 'training-completed-on', viewer)
  const nextField = fieldReadable(config, 'training-next-on', viewer)
  const courses = courseList(state, config.organizationId)
  const rows: TrainingScheduleRow[] = []
  for (const person of people(state, config)) {
    for (const row of blockRows(person.employee, config.organizationId, 'training')) {
      const courseId = textValue(row.values, courseField ?? undefined)
      const course = courses.find((item) => item.id === courseId)
      const lastOn = textValue(row.values, lastField ?? undefined)
      const explicit = textValue(row.values, nextField ?? undefined)
      const nextOn = nextTrainingDate(explicit, lastOn, course?.periodicity) ?? ''
      if (!courseId && !lastOn && !explicit) continue
      rows.push({
        id: `${person.employee.id}:${row.id}`,
        employeeId: person.employee.id,
        rowId: row.id,
        employeeName: person.name,
        departmentId: person.departmentId,
        department: person.department,
        position: person.position,
        courseId,
        courseTitle: course?.title ?? '',
        organizer: course?.organizer ?? '',
        periodicity: course?.periodicity ?? null,
        lastOn,
        nextOn,
        status: deadlineStatus(nextOn || null),
        days: deadlineDays(nextOn || null),
        cardTab: 'training',
      })
    }
  }
  return rows
}

function attestationRows(state: MockState, config: PersonnelConfig, viewer: Viewer): AttestationScheduleRow[] {
  const statusField = fieldReadable(config, 'qualification-status', viewer)
  const untilField = fieldReadable(config, 'certification-until', viewer)
  const lastField = fieldReadable(config, 'certification-on', viewer)
  if (!statusField && !untilField && !lastField) return []
  const rows: AttestationScheduleRow[] = []
  for (const person of people(state, config)) {
    const qualificationId = textValue(person.employee.values, statusField ?? undefined)
    const qualification = labelOf(state, config.organizationId, statusField, qualificationId)
    const until = textValue(person.employee.values, untilField ?? undefined)
    const lastOn = textValue(person.employee.values, lastField ?? undefined)
    const unspecified = qualificationId.endsWith(':unspecified')
    if ((!qualificationId || unspecified) && !until && !lastOn) continue
    rows.push({
      id: person.employee.id,
      employeeId: person.employee.id,
      employeeName: person.name,
      departmentId: person.departmentId,
      department: person.department,
      position: person.position,
      qualification: unspecified ? '' : qualification,
      lastOn,
      until,
      status: deadlineStatus(until || null),
      days: deadlineDays(until || null),
      cardTab: 'qualification',
    })
  }
  return rows
}

function medicalRows(state: MockState, config: PersonnelConfig, viewer: Viewer): MedicalScheduleRow[] {
  const examField = fieldReadable(config, 'medical-on', viewer)
  const untilField = fieldReadable(config, 'medical-until', viewer)
  const conclusionField = fieldReadable(config, 'medical-conclusion', viewer)
  const rows: MedicalScheduleRow[] = []
  for (const person of people(state, config)) {
    for (const row of blockRows(person.employee, config.organizationId, 'medical')) {
      const examOn = textValue(row.values, examField ?? undefined)
      const until = textValue(row.values, untilField ?? undefined)
      const conclusion = textValue(row.values, conclusionField ?? undefined)
      if (!examOn && !until && !conclusion) continue
      rows.push({
        id: `${person.employee.id}:${row.id}`,
        employeeId: person.employee.id,
        rowId: row.id,
        employeeName: person.name,
        departmentId: person.departmentId,
        department: person.department,
        position: person.position,
        examOn,
        until,
        conclusion,
        status: deadlineStatus(until || null),
        days: deadlineDays(until || null),
        cardTab: 'medical',
      })
    }
  }
  return rows
}

export function readAdmissions(state: MockState, token: string | null, organizationId: number): FlowResult {
  const opened = openTable(state, token, organizationId, 'admissions', 'read')
  if (!opened.ok) return opened.result
  if (!blockReadable(opened.config, 'permits', opened.viewer)) {
    return done(state, 200, { initialized: true, available: false, reason: 'access', metrics: emptyMetrics(), rows: [] } satisfies AdmissionResponse)
  }
  const methodField = fieldReadable(opened.config, 'permit-method', opened.viewer)
  const orderField = fieldReadable(opened.config, 'permit-order', opened.viewer)
  const fromField = fieldReadable(opened.config, 'permit-from', opened.viewer)
  const untilField = fieldReadable(opened.config, 'permit-until', opened.viewer)
  const revokedField = fieldReadable(opened.config, 'permit-revoked', opened.viewer)
  const rows: AdmissionRow[] = []
  for (const person of people(state, opened.config)) {
    for (const row of blockRows(person.employee, opened.config.organizationId, 'permits')) {
      const methodId = textValue(row.values, methodField ?? undefined)
      const from = textValue(row.values, fromField ?? undefined)
      const until = textValue(row.values, untilField ?? undefined)
      const revoked = flagValue(row.values, revokedField ?? undefined)
      if (!methodId && !from && !until && !revoked) continue
      const status = permitStatus({ from, until, revoked })
      rows.push({
        id: `${person.employee.id}:${row.id}`,
        employeeId: person.employee.id,
        rowId: row.id,
        employeeName: person.name,
        departmentId: person.departmentId,
        department: person.department,
        position: person.position,
        methodId,
        method: labelOf(state, opened.config.organizationId, methodField, methodId),
        order: textValue(row.values, orderField ?? undefined),
        from,
        until,
        status,
        days: deadlineDays(until || null),
        cardTab: 'permits',
      })
    }
  }
  return done(state, 200, {
    initialized: true,
    available: true,
    metrics: {
      ...metricsOf(rows),
      employees: new Set(rows.filter((row) => permitIsAdmitted(row.status)).map((row) => row.employeeId)).size,
    },
    rows,
  })
}

export function readDocuments(state: MockState, token: string | null, organizationId: number): FlowResult {
  const opened = openTable(state, token, organizationId, 'documents', 'read')
  if (!opened.ok) return opened.result
  if (!blockReadable(opened.config, 'documents', opened.viewer)) {
    return done(state, 200, { initialized: true, available: false, reason: 'access', rows: [] } satisfies DocumentResponse)
  }
  const titleField = fieldReadable(opened.config, 'document-title', opened.viewer)
  const kindField = fieldReadable(opened.config, 'document-kind', opened.viewer)
  const fileField = fieldReadable(opened.config, 'document-file', opened.viewer)
  const dateField = fieldReadable(opened.config, 'document-date', opened.viewer)
  const numberField = fieldReadable(opened.config, 'document-number', opened.viewer)
  const untilField = fieldReadable(opened.config, 'document-until', opened.viewer)
  const noteField = fieldReadable(opened.config, 'document-note', opened.viewer)
  const rows: DocumentRow[] = []
  for (const person of people(state, opened.config)) {
    for (const row of blockRows(person.employee, opened.config.organizationId, 'documents')) {
      const title = textValue(row.values, titleField ?? undefined)
      const fileValue = textValue(row.values, fileField ?? undefined)
      const file = parseStoredFile(fileValue)
      const date = textValue(row.values, dateField ?? undefined)
      if (!title && !file && !date) continue
      const until = textValue(row.values, untilField ?? undefined)
      const kindId = textValue(row.values, kindField ?? undefined)
      rows.push({
        id: `${person.employee.id}:${row.id}`,
        employeeId: person.employee.id,
        employeeRevision: person.employee.revision,
        rowId: row.id,
        employeeName: person.name,
        departmentId: person.departmentId,
        department: person.department,
        position: person.position,
        title,
        kindId,
        kind: labelOf(state, opened.config.organizationId, kindField, kindId),
        fileName: file?.name ?? '',
        fileStored: Boolean(file?.data),
        fileValue: fileField ? fileValue : '',
        date,
        number: textValue(row.values, numberField ?? undefined),
        until,
        note: textValue(row.values, noteField ?? undefined),
        status: deadlineStatus(until || null),
        cardTab: 'documents',
      })
    }
  }
  return done(state, 200, { initialized: true, available: true, rows })
}

type DocumentInput = {
  title: string
  kindId: string
  file: string
  date: string
  number: string
  until: string
  note: string
}

function parseDocumentInput(state: MockState, config: PersonnelConfig, body: Record<string, unknown>): DocumentInput | FlowResult {
  const title = requiredText(body.title, 200)
  if (!title) return problem(state, 400, 'invalid_value')
  const kindId = optionalText(body.kindId, 80)
  const number = optionalText(body.number, 80)
  const note = optionalText(body.note, 500)
  const date = optionalText(body.date, 10)
  const until = optionalText(body.until, 10)
  const file = optionalText(body.file, 3_000_000)
  if (kindId == null || number == null || note == null || date == null || until == null || file == null) {
    return problem(state, 400, 'invalid_value')
  }
  if ((date && !ISO_DATE.test(date)) || (until && !ISO_DATE.test(until))) return problem(state, 400, 'invalid_value')
  if (file && !parseStoredFile(file)) return problem(state, 400, 'invalid_value')
  if (kindId) {
    const field = fieldByKey(config, 'document-kind')
    if (!field || !findReference(state, config.organizationId, field.directoryKey, kindId)) return problem(state, 400, 'not_found')
  }
  return { title, kindId, file, date, number, until, note }
}

function writeDocumentValues(config: PersonnelConfig, input: DocumentInput, previous: Record<string, PersonnelValue>): Record<string, PersonnelValue> {
  const next = { ...previous }
  const pairs: Array<[string, string]> = [
    ['document-title', input.title],
    ['document-kind', input.kindId],
    ['document-file', input.file],
    ['document-date', input.date],
    ['document-number', input.number],
    ['document-until', input.until],
    ['document-note', input.note],
  ]
  for (const [key, value] of pairs) {
    const field = fieldByKey(config, key)
    if (field) next[field.id] = value
  }
  return next
}

function canEditBlock(config: PersonnelConfig, blockKey: string, viewer: Viewer): boolean {
  const blockId = personnelBlockId(config.organizationId, blockKey)
  const fields = config.fields.filter((field) => field.blockId === blockId && field.visible && !field.archived)
  return fields.length > 0 && fields.every((field) => canEditField(config, field, viewer))
}

export function createDocument(state: MockState, token: string | null, body: Record<string, unknown>): FlowResult {
  if (!allowedKeys(body, ['organizationId', 'employeeId', 'expectedRevision', 'title', 'kindId', 'file', 'date', 'number', 'until', 'note'])) {
    return problem(state, 400, 'unknown_key')
  }
  const organizationId = typeof body.organizationId === 'number' ? body.organizationId : 0
  const opened = openTable(state, token, organizationId, 'documents', 'update')
  if (!opened.ok) return opened.result
  if (typeof body.employeeId !== 'string') return problem(state, 400, 'invalid_value')
  const expected = revisionOf(body.expectedRevision)
  if (expected == null) return problem(state, 400, 'invalid_version')
  const employee = activeEmployees(state, organizationId).find((item) => item.id === body.employeeId)
  if (!employee) return problem(state, 404, 'not_found')
  if (employee.revision !== expected) return problem(state, 409, 'stale_write')
  if (!canEditBlock(opened.config, 'documents', opened.viewer)) return problem(state, 403, 'field_forbidden')
  const input = parseDocumentInput(state, opened.config, body)
  if ('state' in input) return input
  const row: PersonnelRepeatRow = {
    id: `row-${crypto.randomUUID()}`,
    blockId: personnelBlockId(organizationId, 'documents'),
    values: writeDocumentValues(opened.config, input, {}),
  }
  return storeEmployee(state, { ...employee, rows: [...(employee.rows ?? []), row], revision: employee.revision + 1 })
}

export function updateDocument(state: MockState, token: string | null, rowId: string, body: Record<string, unknown>): FlowResult {
  if (!allowedKeys(body, ['organizationId', 'employeeId', 'expectedRevision', 'title', 'kindId', 'file', 'date', 'number', 'until', 'note'])) {
    return problem(state, 400, 'unknown_key')
  }
  const organizationId = typeof body.organizationId === 'number' ? body.organizationId : 0
  const opened = openTable(state, token, organizationId, 'documents', 'update')
  if (!opened.ok) return opened.result
  if (typeof body.employeeId !== 'string') return problem(state, 400, 'invalid_value')
  const expected = revisionOf(body.expectedRevision)
  if (expected == null) return problem(state, 400, 'invalid_version')
  const employee = activeEmployees(state, organizationId).find((item) => item.id === body.employeeId)
  if (!employee || employee.revision !== expected) return problem(state, employee ? 409 : 404, employee ? 'stale_write' : 'not_found')
  if (!canEditBlock(opened.config, 'documents', opened.viewer)) return problem(state, 403, 'field_forbidden')
  const input = parseDocumentInput(state, opened.config, body)
  if ('state' in input) return input
  const blockId = personnelBlockId(organizationId, 'documents')
  const current = (employee.rows ?? []).find((row) => row.id === rowId && row.blockId === blockId)
  if (!current) return problem(state, 404, 'not_found')
  const nextRow = { ...current, values: writeDocumentValues(opened.config, input, current.values) }
  return storeEmployee(state, {
    ...employee,
    revision: employee.revision + 1,
    rows: (employee.rows ?? []).map((row) => row.id === current.id ? nextRow : row),
  })
}

export function deleteDocument(state: MockState, token: string | null, rowId: string, body: Record<string, unknown>): FlowResult {
  if (!allowedKeys(body, ['organizationId', 'employeeId', 'expectedRevision'])) return problem(state, 400, 'unknown_key')
  const organizationId = typeof body.organizationId === 'number' ? body.organizationId : 0
  const opened = openTable(state, token, organizationId, 'documents', 'archive')
  if (!opened.ok) return opened.result
  if (typeof body.employeeId !== 'string') return problem(state, 400, 'invalid_value')
  const expected = revisionOf(body.expectedRevision)
  if (expected == null) return problem(state, 400, 'invalid_version')
  const employee = activeEmployees(state, organizationId).find((item) => item.id === body.employeeId)
  if (!employee || employee.revision !== expected) return problem(state, employee ? 409 : 404, employee ? 'stale_write' : 'not_found')
  if (!canEditBlock(opened.config, 'documents', opened.viewer)) return problem(state, 403, 'field_forbidden')
  const blockId = personnelBlockId(organizationId, 'documents')
  const rows = employee.rows ?? []
  if (!rows.some((row) => row.id === rowId && row.blockId === blockId)) return problem(state, 404, 'not_found')
  return storeEmployee(state, {
    ...employee,
    revision: employee.revision + 1,
    rows: rows.filter((row) => row.id !== rowId),
  })
}

function storeEmployee(state: MockState, employee: Employee): FlowResult {
  return done({
    ...state,
    employees: (state.employees ?? []).map((item) => item.id === employee.id ? employee : item),
  }, 200, { employeeId: employee.id, revision: employee.revision })
}

function parsePeriod(value: unknown): CoursePeriodicity | null | undefined {
  if (value == null) return null
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const body = value as Record<string, unknown>
  if (!allowedKeys(body, ['count', 'unit'])) return undefined
  if (typeof body.count !== 'number' || !Number.isInteger(body.count) || body.count < 1 || body.count > 120) return undefined
  if (typeof body.unit !== 'string' || !(COURSE_PERIOD_UNITS as readonly string[]).includes(body.unit)) return undefined
  return { count: body.count, unit: body.unit as CoursePeriodUnit }
}

export function readCourses(state: MockState, token: string | null, organizationId: number): FlowResult {
  const opened = openTable(state, token, organizationId, 'courses', 'read')
  if (!opened.ok) return opened.result
  const training = trainingRows(state, opened.config, opened.viewer)
  const courses: CourseListRow[] = courseList(state, organizationId).map((course) => {
    const linked = training.filter((row) => row.courseId === course.id)
    const dates = linked.map((row) => row.nextOn).filter(Boolean).sort()
    return { ...course, assigned: new Set(linked.map((row) => row.employeeId)).size, nearest: dates[0] ?? '' }
  })
  return done(state, 200, { initialized: true, available: true, courses } satisfies CourseListResponse)
}

export function createCourse(state: MockState, token: string | null, body: Record<string, unknown>): FlowResult {
  if (!allowedKeys(body, ['organizationId', 'title', 'organizer', 'periodicity', 'program'])) return problem(state, 400, 'unknown_key')
  const organizationId = typeof body.organizationId === 'number' ? body.organizationId : 0
  const opened = openTable(state, token, organizationId, 'courses', 'update')
  if (!opened.ok) return opened.result
  const title = requiredText(body.title, 200)
  const organizer = optionalText(body.organizer, 200)
  const program = optionalText(body.program, 500)
  const periodicity = parsePeriod(body.periodicity)
  if (!title || organizer == null || program == null || periodicity === undefined) return problem(state, 400, 'invalid_value')
  const course: TrainingCourse = {
    id: `course:${organizationId}:${crypto.randomUUID()}`,
    organizationId,
    title,
    organizer,
    periodicity,
    program,
    archived: false,
    revision: 1,
  }
  return done({ ...state, trainingCourses: [...(state.trainingCourses ?? []), course] }, 201, { course })
}

export function updateCourse(state: MockState, token: string | null, courseId: string, body: Record<string, unknown>): FlowResult {
  if (!allowedKeys(body, ['organizationId', 'expectedRevision', 'title', 'organizer', 'periodicity', 'program'])) {
    return problem(state, 400, 'unknown_key')
  }
  const organizationId = typeof body.organizationId === 'number' ? body.organizationId : 0
  const opened = openTable(state, token, organizationId, 'courses', 'update')
  if (!opened.ok) return opened.result
  const current = courseList(state, organizationId).find((course) => course.id === courseId)
  if (!current) return problem(state, 404, 'not_found')
  const expected = revisionOf(body.expectedRevision)
  if (expected == null) return problem(state, 400, 'invalid_version')
  if (current.revision !== expected) return problem(state, 409, 'stale_write')
  const title = requiredText(body.title, 200)
  const organizer = optionalText(body.organizer, 200)
  const program = optionalText(body.program, 500)
  const periodicity = parsePeriod(body.periodicity)
  if (!title || organizer == null || program == null || periodicity === undefined) return problem(state, 400, 'invalid_value')
  const next = { ...current, title, organizer, program, periodicity, revision: current.revision + 1 }
  return done(replaceCourse(state, next), 200, { course: next })
}

export function archiveCourse(state: MockState, token: string | null, courseId: string, body: Record<string, unknown>): FlowResult {
  if (!allowedKeys(body, ['organizationId', 'expectedRevision', 'archived'])) return problem(state, 400, 'unknown_key')
  const organizationId = typeof body.organizationId === 'number' ? body.organizationId : 0
  const opened = openTable(state, token, organizationId, 'courses', 'archive')
  if (!opened.ok) return opened.result
  if (typeof body.archived !== 'boolean') return problem(state, 400, 'invalid_value')
  const current = courseList(state, organizationId).find((course) => course.id === courseId)
  if (!current) return problem(state, 404, 'not_found')
  const expected = revisionOf(body.expectedRevision)
  if (expected == null) return problem(state, 400, 'invalid_version')
  if (current.revision !== expected) return problem(state, 409, 'stale_write')
  const next = { ...current, archived: body.archived, revision: current.revision + 1 }
  return done(replaceCourse(state, next), 200, { course: next })
}

export function deleteCourse(state: MockState, token: string | null, courseId: string, organizationId: number, expectedRevision: number | null): FlowResult {
  const opened = openTable(state, token, organizationId, 'courses', 'archive')
  if (!opened.ok) return opened.result
  const current = courseList(state, organizationId).find((course) => course.id === courseId)
  if (!current) return problem(state, 404, 'not_found')
  if (expectedRevision == null) return problem(state, 400, 'invalid_version')
  if (current.revision !== expectedRevision) return problem(state, 409, 'stale_write')
  const field = fieldByKey(opened.config, 'training-course')
  const used = (state.employees ?? []).some((employee) => employee.organizationId === organizationId && (employee.rows ?? []).some((row) => field && row.values[field.id] === courseId))
  if (used) return problem(state, 409, 'course_in_use')
  return done({
    ...state,
    trainingCourses: (state.trainingCourses ?? []).filter((course) => course.id !== courseId),
  }, 200, { id: courseId })
}

export function assignCourse(state: MockState, token: string | null, courseId: string, body: Record<string, unknown>): FlowResult {
  if (!allowedKeys(body, ['organizationId', 'employeeIds'])) return problem(state, 400, 'unknown_key')
  const organizationId = typeof body.organizationId === 'number' ? body.organizationId : 0
  const opened = openTable(state, token, organizationId, 'courses', 'update')
  if (!opened.ok) return opened.result
  const course = courseList(state, organizationId).find((item) => item.id === courseId)
  if (!course) return problem(state, 404, 'not_found')
  if (course.archived) return problem(state, 409, 'archived')
  if (!Array.isArray(body.employeeIds) || body.employeeIds.length === 0 || body.employeeIds.length > 200) return problem(state, 400, 'invalid_value')
  if (body.employeeIds.some((id) => typeof id !== 'string')) return problem(state, 400, 'invalid_value')
  const ids = [...new Set(body.employeeIds as string[])]
  const field = fieldByKey(opened.config, 'training-course')
  const blockId = field?.blockId
  if (!field || !blockId || !canEditBlock(opened.config, 'training', opened.viewer)) return problem(state, 403, 'field_forbidden')
  const known = new Set(activeEmployees(state, organizationId).map((employee) => employee.id))
  if (ids.some((id) => !known.has(id))) return problem(state, 400, 'not_found')
  const assigned: string[] = []
  const skipped: string[] = []
  const employees = (state.employees ?? []).map((employee) => {
    if (!ids.includes(employee.id)) return employee
    const linked = (employee.rows ?? []).some((row) => row.blockId === blockId && row.values[field.id] === courseId)
    if (linked) {
      skipped.push(employee.id)
      return employee
    }
    assigned.push(employee.id)
    const row: PersonnelRepeatRow = { id: `row-${crypto.randomUUID()}`, blockId, values: { [field.id]: courseId } }
    return { ...employee, revision: employee.revision + 1, rows: [...(employee.rows ?? []), row] }
  })
  return done({ ...state, employees }, 200, { assigned, skipped })
}

function replaceCourse(state: MockState, course: TrainingCourse): MockState {
  return {
    ...state,
    trainingCourses: (state.trainingCourses ?? []).map((item) => item.id === course.id ? course : item),
  }
}

export function assertTrainingCourses(
  state: MockState,
  config: PersonnelConfig,
  rows: PersonnelRepeatRow[],
): { error: string; fieldId: string } | null {
  const field = fieldByKey(config, 'training-course')
  if (!field) return null
  for (const row of rows) {
    if (row.blockId !== field.blockId) continue
    const courseId = row.values[field.id]
    if (typeof courseId !== 'string' || !courseId) continue
    const course = (state.trainingCourses ?? []).find((item) => item.id === courseId)
    if (!course || course.organizationId !== config.organizationId) return { error: 'not_found', fieldId: field.id }
  }
  return null
}

export function isScheduleKind(value: string | null): value is ScheduleKind {
  return value === 'training' || value === 'attestation' || value === 'medical'
}

export { isPersonnelTableId }
