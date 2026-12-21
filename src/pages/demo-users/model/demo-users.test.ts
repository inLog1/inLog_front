import { describe, expect, it } from 'vitest'
import { DEMO_FIXTURE_PASSWORD, DEMO_INSTALLATION_USERS, PERSONAL_INSTALLATION_USERS } from './demo-users'

describe('demo users catalog', () => {
  it('lists the demonstration accounts with the public fixture password', () => {
    expect(DEMO_INSTALLATION_USERS.map((user) => user.login)).toEqual([
      'owner@example.test',
      'admin.a@example.test',
      'employee.a@example.test',
      'employee.b@example.test',
      'customer@example.test',
      'pending@example.test',
      'project.only@example.test',
      'constructor.reader@example.test',
      'forms.switch@example.test',
      'skoltech.admin@example.test',
      'skoltech.lab@example.test',
      'ntc.tmk.admin@example.test',
      'ntc.tmk.lab@example.test',
    ])
    expect(DEMO_INSTALLATION_USERS.every((user) => user.password === DEMO_FIXTURE_PASSWORD)).toBe(true)
    expect(DEMO_INSTALLATION_USERS.every((user) => user.status === 'active')).toBe(true)
  })

  it('lists personal residents without the shared fixture password', () => {
    expect(PERSONAL_INSTALLATION_USERS).toHaveLength(10)
    expect(PERSONAL_INSTALLATION_USERS.every((user) => user.login.startsWith('resident.'))).toBe(true)
    expect(PERSONAL_INSTALLATION_USERS.every((user) => user.password === null)).toBe(true)
  })
})
