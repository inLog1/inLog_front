import { describe, expect, it } from 'vitest'
import { canReadRequest, requestReadDenial } from '../../../entities/request'
import { loginWithPassword } from '../auth/flow'
import { PUBLIC_FIXTURE_PASSWORD } from '../db/constants'
import { createSeed } from '../db/seed'
import type { MockState } from '../db/types'
import { listRequests, readRequest, startRequestReview, updateRequest } from './service'

function session(email: string, state: MockState = createSeed()) {
  const login = loginWithPassword(state, email, PUBLIC_FIXTURE_PASSWORD)
  const token = (login.body as { access_token?: string }).access_token ?? ''
  return { state: login.state, token }
}

function listedIds(result: { body: unknown }) {
  return (result.body as { requests: Array<{ id: string }> }).requests.map((item) => item.id).sort()
}

describe('installation superadmin request access', () => {
  it('lets corporate_superadmin read every stored request from any organization', () => {
    const owner = session('owner@example.test')
    const fromLabB = listRequests(owner.state, owner.token, 102)
    expect(fromLabB.status).toBe(200)
    expect(listedIds(fromLabB)).toEqual((owner.state.requests ?? []).map((item) => item.id).sort())
    expect(readRequest(owner.state, owner.token, 102, 'req-customer-draft').status).toBe(200)
    expect(readRequest(owner.state, owner.token, 101, 'req-customer-draft').status).toBe(200)
  })

  it('lets corporate_superadmin edit a sent request and start its review from another organization', () => {
    const owner = session('owner@example.test')
    const current = owner.state.requests?.find((item) => item.id === 'req-customer-sent')
    expect(current).toBeTruthy()
    const saved = updateRequest(owner.state, owner.token, 'req-customer-sent', {
      organizationId: 102,
      expectedRevision: current!.revision,
      title: 'Правка владельца',
    })
    expect(saved.status).toBe(200)
    expect((saved.body as { request: { title: string; status: string } }).request).toMatchObject({
      title: 'Правка владельца',
      status: 'sent',
    })
    const started = startRequestReview(saved.state, owner.token, 'req-customer-sent', {
      organizationId: 102,
      expectedRevision: current!.revision + 1,
    })
    expect(started.status).toBe(200)
    expect((started.body as { request: { status: string } }).request.status).toBe('in_review')
  })

  it('does not open another party draft or a foreign organization list for a customer', () => {
    const customer = session('customer@example.test')
    expect(listedIds(listRequests(customer.state, customer.token, 201))).toEqual(['req-customer-draft', 'req-customer-sent'])
    expect(readRequest(customer.state, customer.token, 201, 'req-lab-draft').status).toBe(404)
    expect(listRequests(customer.state, customer.token, 102).status).toBe(403)
    expect(canReadRequest({
      customerOrganizationId: 201,
      executorOrganizationId: 101,
      authorId: 5,
      status: 'draft',
    }, 102, true)).toBe(false)
    expect(requestReadDenial({
      customerOrganizationId: 201,
      executorOrganizationId: 101,
      authorId: 5,
      status: 'sent',
    }, 102, true, true)).toBe('ok')
  })

  it('does not treat a role display name as installation oversight', () => {
    const seed = createSeed()
    const named: MockState = {
      ...seed,
      roles: seed.roles.map((role) => role.id === 'role-customer'
        ? { ...role, displayName: 'corporate_superadmin' }
        : role),
    }
    const customer = session('customer@example.test', named)
    expect(listedIds(listRequests(customer.state, customer.token, 201))).toEqual(['req-customer-draft', 'req-customer-sent'])
    expect(readRequest(customer.state, customer.token, 201, 'req-lab-draft').status).toBe(404)
    const sent = customer.state.requests?.find((item) => item.id === 'req-customer-sent')
    expect(updateRequest(customer.state, customer.token, 'req-customer-sent', {
      organizationId: 201,
      expectedRevision: sent!.revision,
      title: 'Нельзя',
    }).status).toBe(409)
  })
})
