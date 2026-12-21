import { daysUntil } from './registry'
import type { CoursePeriodicity } from './types'

/** Calendar days before a due date when the schedule shows a warning. Matches the personnel demo threshold. */
export const DEADLINE_WARN_DAYS = 30

export type DeadlineStatus = 'ok' | 'soon' | 'overdue' | 'unset'

/**
 * Due-date status for schedules.
 * Today is a warning, not a completed event. A missing date is not a success.
 * Exactly 30 days remaining is still a warning. More than 30 is in term.
 */
export function deadlineStatus(isoDate: string | null | undefined, today = new Date()): DeadlineStatus {
  if (!isoDate) return 'unset'
  const days = daysUntil(isoDate, today)
  if (days == null) return 'unset'
  if (days < 0) return 'overdue'
  if (days <= DEADLINE_WARN_DAYS) return 'soon'
  return 'ok'
}

export function deadlineDays(isoDate: string | null | undefined, today = new Date()): number | null {
  if (!isoDate) return null
  return daysUntil(isoDate, today)
}

export type PermitStatus = 'active' | 'soon' | 'expired' | 'pending' | 'unset' | 'revoked'

/**
 * A permit without an end date is not treated as open-ended.
 * A future start date or a revocation means the person is not admitted.
 */
export function permitStatus(
  input: { from?: string | null; until?: string | null; revoked?: boolean },
  today = new Date(),
): PermitStatus {
  if (input.revoked) return 'revoked'
  const fromDays = input.from ? daysUntil(input.from, today) : null
  if (input.from && fromDays == null) return 'unset'
  if (fromDays != null && fromDays > 0) return 'pending'
  if (!input.until) return 'unset'
  const untilDays = daysUntil(input.until, today)
  if (untilDays == null) return 'unset'
  if (untilDays < 0) return 'expired'
  if (untilDays <= DEADLINE_WARN_DAYS) return 'soon'
  return 'active'
}

export function permitIsAdmitted(status: PermitStatus): boolean {
  return status === 'active' || status === 'soon'
}

function isoFromUtc(date: Date): string {
  const year = date.getUTCFullYear()
  const month = String(date.getUTCMonth() + 1).padStart(2, '0')
  const day = String(date.getUTCDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** Adds a structured period. Month and year ends clamp to the last real day. */
export function addPeriod(isoDate: string, period: CoursePeriodicity): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null
  if (!Number.isInteger(period.count) || period.count < 1) return null
  const [year, month, day] = isoDate.split('-').map(Number)
  if (!year || !month || !day) return null
  const date = new Date(Date.UTC(year, month - 1, day))
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null
  if (period.unit === 'day') {
    date.setUTCDate(date.getUTCDate() + period.count)
    return isoFromUtc(date)
  }
  const months = period.unit === 'year' ? period.count * 12 : period.count
  const target = new Date(Date.UTC(year, month - 1 + months, 1))
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate()
  target.setUTCDate(Math.min(day, last))
  return isoFromUtc(target)
}

/**
 * An explicit next date wins over a computed one.
 * A completion date without periodicity does not invent the next term.
 */
export function nextTrainingDate(
  explicit: string | null | undefined,
  completedOn: string | null | undefined,
  periodicity: CoursePeriodicity | null | undefined,
): string | null {
  if (explicit && daysUntil(explicit, new Date(`${explicit}T00:00:00Z`)) != null) return explicit
  if (completedOn && periodicity) return addPeriod(completedOn, periodicity)
  return null
}
