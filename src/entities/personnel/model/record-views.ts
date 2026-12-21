import type { DeadlineStatus, PermitStatus } from './deadlines'
import type { CoursePeriodicity, TrainingCourse } from './types'

export type RecordMetrics = {
  employees: number
  rows: number
  overdue: number
  soon: number
}

export type ScheduleKind = 'training' | 'attestation' | 'medical'

export type TrainingScheduleRow = {
  id: string
  employeeId: string
  rowId: string
  employeeName: string
  departmentId: string
  department: string
  position: string
  courseId: string
  courseTitle: string
  organizer: string
  periodicity: CoursePeriodicity | null
  lastOn: string
  nextOn: string
  status: DeadlineStatus
  days: number | null
  cardTab: 'training'
}

export type AttestationScheduleRow = {
  id: string
  employeeId: string
  employeeName: string
  departmentId: string
  department: string
  position: string
  qualification: string
  lastOn: string
  until: string
  status: DeadlineStatus
  days: number | null
  cardTab: 'qualification'
}

export type MedicalScheduleRow = {
  id: string
  employeeId: string
  rowId: string
  employeeName: string
  departmentId: string
  department: string
  position: string
  examOn: string
  until: string
  conclusion: string
  status: DeadlineStatus
  days: number | null
  cardTab: 'medical'
}

export type ScheduleResponse = {
  initialized: boolean
  available: boolean
  reason?: 'access' | 'workspace'
  metrics: RecordMetrics
  rows: TrainingScheduleRow[] | AttestationScheduleRow[] | MedicalScheduleRow[]
}

export type AdmissionRow = {
  id: string
  employeeId: string
  rowId: string
  employeeName: string
  departmentId: string
  department: string
  position: string
  methodId: string
  method: string
  order: string
  from: string
  until: string
  status: PermitStatus
  days: number | null
  cardTab: 'permits'
}

export type AdmissionResponse = {
  initialized: boolean
  available: boolean
  reason?: 'access' | 'workspace'
  metrics: RecordMetrics
  rows: AdmissionRow[]
}

export type DocumentRow = {
  id: string
  employeeId: string
  employeeRevision: number
  rowId: string
  employeeName: string
  departmentId: string
  department: string
  position: string
  title: string
  kindId: string
  kind: string
  fileName: string
  fileStored: boolean
  fileValue: string
  date: string
  number: string
  until: string
  note: string
  status: DeadlineStatus
  cardTab: 'documents'
}

export type DocumentResponse = {
  initialized: boolean
  available: boolean
  reason?: 'access' | 'workspace'
  rows: DocumentRow[]
}

export type CourseListRow = TrainingCourse & {
  assigned: number
  nearest: string
}

export type CourseListResponse = {
  initialized: boolean
  available: boolean
  courses: CourseListRow[]
}

export type { DeadlineStatus, PermitStatus }
