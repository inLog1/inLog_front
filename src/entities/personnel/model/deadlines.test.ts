import { describe, expect, it } from 'vitest'
import { addPeriod, deadlineStatus, nextTrainingDate, permitStatus } from './deadlines'

const today = new Date(2026, 11, 9)

describe('deadline status', () => {
  it('classifies the boundary dates without treating a missing date as success', () => {
    expect(deadlineStatus('2026-12-08', today)).toBe('overdue')
    expect(deadlineStatus('2026-12-09', today)).toBe('soon')
    expect(deadlineStatus('2027-01-08', today)).toBe('soon')
    expect(deadlineStatus('2027-01-09', today)).toBe('ok')
    expect(deadlineStatus('', today)).toBe('unset')
    expect(deadlineStatus(null, today)).toBe('unset')
    expect(deadlineStatus('not-a-date', today)).toBe('unset')
  })
})

describe('permit status', () => {
  it('does not admit a future, revoked, or open-ended permit', () => {
    expect(permitStatus({ from: '2026-01-01', until: '2027-06-01' }, today)).toBe('active')
    expect(permitStatus({ from: '2026-01-01', until: '2026-12-20' }, today)).toBe('soon')
    expect(permitStatus({ from: '2026-01-01', until: '2026-12-08' }, today)).toBe('expired')
    expect(permitStatus({ from: '2026-12-10', until: '2027-06-01' }, today)).toBe('pending')
    expect(permitStatus({ from: '2026-01-01', revoked: true, until: '2027-06-01' }, today)).toBe('revoked')
    expect(permitStatus({ from: '2026-01-01' }, today)).toBe('unset')
    expect(permitStatus({}, today)).toBe('unset')
  })
})

describe('next training date', () => {
  it('prefers an explicit date and does not invent a completion', () => {
    expect(nextTrainingDate('2027-03-01', '2026-01-01', { count: 1, unit: 'year' })).toBe('2027-03-01')
    expect(nextTrainingDate('', '2026-01-31', { count: 1, unit: 'month' })).toBe('2026-02-28')
    expect(nextTrainingDate('', '2024-02-29', { count: 1, unit: 'year' })).toBe('2025-02-28')
    expect(nextTrainingDate('', '2026-01-01', null)).toBeNull()
    expect(addPeriod('2026-01-10', { count: 10, unit: 'day' })).toBe('2026-01-20')
  })
})
