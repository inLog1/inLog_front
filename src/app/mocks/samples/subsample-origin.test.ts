import { describe, expect, it } from 'vitest'
import { sampleTypeRecordId, type RegisterSampleInput, type Sample } from '../../../entities/sample'
import { loginWithPassword } from '../auth/flow'
import { PUBLIC_FIXTURE_PASSWORD } from '../db/constants'
import { createSeed } from '../db/seed'
import type { MockState } from '../db/types'
import { registerSample, registerSubsample, updateSampleSchema } from './service'

function session(email: string, state: MockState = createSeed()) {
  const login = loginWithPassword(state, email, PUBLIC_FIXTURE_PASSWORD)
  const token = (login.body as { access_token?: string }).access_token ?? ''
  return { state: login.state, token }
}

function sampleOf(result: { body: unknown }) {
  return (result.body as { sample: Sample }).sample
}

function codeOf(result: { body: unknown }) {
  return (result.body as { code?: string }).code
}

function stored(state: MockState, sampleId: string) {
  return state.samples?.find((item) => item.id === sampleId)
}

function root(overrides: Partial<RegisterSampleInput> = {}): RegisterSampleInput {
  return {
    organizationId: 101,
    sampleType: 'Керн',
    field: 'Северное',
    well: '101',
    formation: 'Пласт А',
    interval: '1138–1150',
    collectedAt: '2026-09-12',
    receivedAt: '2026-11-17',
    location: 'Склад',
    ...overrides,
  }
}

function originOf(sample: Sample) {
  return {
    sampleType: sample.sampleType,
    kind: sample.kind,
    field: sample.field,
    well: sample.well,
    formation: sample.formation,
    interval: sample.interval,
    collectedAt: sample.collectedAt,
  }
}

function withSampleGrants(state: MockState, grantIds: string[]): MockState {
  const scope = { type: 'organization' as const, organizationId: 101, corporationId: 1 }
  return {
    ...state,
    roles: [...state.roles, {
      id: 'role-samples-limited',
      displayName: 'Ограниченный реестр',
      grantIds,
      delegationGrantIds: [],
      ownerScope: scope,
    }],
    assignments: [...state.assignments, {
      id: 'asg-samples-limited',
      userId: 3,
      roleId: 'role-samples-limited',
      scope,
    }],
  }
}

describe('subsample inherited origin and parent access', () => {
  it('AC-01: changing the parent does not rewrite the stored subsample origin', () => {
    const admin = session('admin.a@example.test')
    const created = registerSample(admin.state, admin.token, root())
    const parent = sampleOf(created)
    const child = registerSubsample(created.state, admin.token, {
      organizationId: 101,
      parentId: parent.id,
      receivedAt: '2026-11-17',
      location: 'Стол 1',
    })
    expect(child.status).toBe(201)
    const subsample = sampleOf(child)
    const snapshot = originOf(subsample)
    const moved = updateSampleSchema(child.state, admin.token, {
      organizationId: 101,
      sampleId: parent.id,
      values: {
        sampleType: 'Вода',
        field: 'Южное',
        well: '202',
        formation: 'Пласт Б',
        interval: '1200–1210',
        collectedAt: '2026-10-01',
      },
      requiredFields: [],
    })
    expect(moved.status).toBe(200)
    expect(originOf(stored(moved.state, parent.id)!)).toMatchObject({
      field: 'Южное',
      well: '202',
      formation: 'Пласт Б',
      interval: '1200–1210',
      collectedAt: '2026-10-01',
    })
    expect(originOf(stored(moved.state, subsample.id)!)).toEqual(snapshot)
  })

  it('AC-02 AC-03 AC-04: origin overwrite and clearing are rejected, unchanged resubmit is kept', () => {
    const admin = session('admin.a@example.test')
    const created = registerSample(admin.state, admin.token, root())
    const parent = sampleOf(created)
    const child = registerSubsample(created.state, admin.token, {
      organizationId: 101,
      parentId: parent.id,
      receivedAt: '2026-11-17',
      location: 'Стол 1',
    })
    const subsample = sampleOf(child)
    const snapshot = originOf(subsample)
    const moved = updateSampleSchema(child.state, admin.token, {
      organizationId: 101,
      sampleId: parent.id,
      values: {
        sampleType: 'Вода',
        field: 'Южное',
        well: '202',
        formation: 'Пласт Б',
        interval: '1200–1210',
        collectedAt: '2026-10-01',
      },
      requiredFields: [],
    })
    expect(moved.status).toBe(200)
    const currentParent = stored(moved.state, parent.id)!
    const overwrite = updateSampleSchema(moved.state, admin.token, {
      organizationId: 101,
      sampleId: subsample.id,
      values: {
        sampleType: currentParent.sampleType ?? '',
        field: currentParent.field,
        well: currentParent.well,
        formation: currentParent.formation,
        interval: currentParent.interval,
        collectedAt: currentParent.collectedAt,
      },
      requiredFields: [],
    })
    expect(overwrite.status).toBe(400)
    expect(codeOf(overwrite)).toBe('inherited_mismatch')
    expect(originOf(stored(overwrite.state, subsample.id)!)).toEqual(snapshot)

    const cleared = updateSampleSchema(moved.state, admin.token, {
      organizationId: 101,
      sampleId: subsample.id,
      values: { field: '', well: '', formation: '', interval: '', collectedAt: '', sampleType: '' },
      requiredFields: [],
    })
    expect(cleared.status).toBe(400)
    expect(codeOf(cleared)).toBe('inherited_mismatch')
    expect(originOf(stored(cleared.state, subsample.id)!)).toEqual(snapshot)

    const resent = updateSampleSchema(moved.state, admin.token, {
      organizationId: 101,
      sampleId: subsample.id,
      values: {
        sampleType: 'Керн',
        field: snapshot.field,
        well: snapshot.well,
        formation: snapshot.formation,
        interval: snapshot.interval,
        collectedAt: snapshot.collectedAt,
      },
      requiredFields: [],
    })
    expect(resent.status).toBe(200)
    expect(originOf(stored(resent.state, subsample.id)!)).toEqual(snapshot)
    expect(stored(resent.state, subsample.id)?.sampleType).toBe(`@directory:${sampleTypeRecordId(101, 'sample-type-core')}`)
  })

  it('AC-05: own subsample fields stay editable', () => {
    const admin = session('admin.a@example.test')
    const created = registerSample(admin.state, admin.token, root())
    const parent = sampleOf(created)
    const child = registerSubsample(created.state, admin.token, {
      organizationId: 101,
      parentId: parent.id,
      receivedAt: '2026-11-17',
      location: 'Стол 1',
      material: 'Цилиндр',
      subsampleInterval: '1140–1141',
    })
    const subsample = sampleOf(child)
    const snapshot = originOf(subsample)
    const updated = updateSampleSchema(child.state, admin.token, {
      organizationId: 101,
      sampleId: subsample.id,
      values: {
        location: 'Стол 4',
        material: 'Куб',
        subsampleInterval: '1142–1143',
        supplier: 'Цех №4',
      },
      requiredFields: [],
    })
    expect(updated.status).toBe(200)
    const saved = stored(updated.state, subsample.id)!
    expect(saved.location).toBe('Стол 4')
    expect(saved.material).toBe('Куб')
    expect(saved.subsampleInterval).toBe('1142–1143')
    expect(saved.supplier).toBe('Цех №4')
    expect(originOf(saved)).toEqual(snapshot)
  })

  it('AC-06 AC-07 AC-08: subsample registration needs both samples.read and samples.create', () => {
    const admin = session('admin.a@example.test')
    const created = registerSample(admin.state, admin.token, root())
    const parent = sampleOf(created)
    const before = created.state.samples
    const payload = {
      organizationId: 101,
      parentId: parent.id,
      receivedAt: '2026-11-17',
      location: 'Стол 1',
    }

    const createOnly = session('employee.a@example.test', withSampleGrants(created.state, ['g-samples-create']))
    const deniedCreate = registerSubsample(createOnly.state, createOnly.token, payload)
    expect(deniedCreate.status).toBe(403)
    expect(codeOf(deniedCreate)).toBe('forbidden')
    expect(deniedCreate.body).toEqual({ code: 'forbidden' })
    expect(deniedCreate.state.samples).toEqual(before)
    expect(JSON.stringify(deniedCreate.body)).not.toContain(parent.field)
    expect(JSON.stringify(deniedCreate.body)).not.toContain(parent.id)

    const readOnly = session('employee.a@example.test', withSampleGrants(created.state, ['g-samples-read']))
    const deniedRead = registerSubsample(readOnly.state, readOnly.token, payload)
    expect(deniedRead.status).toBe(403)
    expect(codeOf(deniedRead)).toBe('forbidden')
    expect(deniedRead.body).toEqual({ code: 'forbidden' })
    expect(deniedRead.state.samples).toEqual(before)

    const both = session('employee.a@example.test', withSampleGrants(created.state, ['g-samples-read', 'g-samples-create']))
    const allowed = registerSubsample(both.state, both.token, payload)
    expect(allowed.status).toBe(201)
    expect(sampleOf(allowed).parentId).toBe(parent.id)
    expect(sampleOf(allowed).field).toBe(parent.field)

    const rootCreate = session('employee.a@example.test', withSampleGrants(admin.state, ['g-samples-create']))
    expect(registerSample(rootCreate.state, rootCreate.token, root({ well: '303' })).status).toBe(201)
  })

  it('AC-09: another organization cannot register a subsample against a foreign parent', () => {
    const laboratory = session('admin.a@example.test')
    const created = registerSample(laboratory.state, laboratory.token, root())
    const parent = sampleOf(created)
    const customer = session('customer@example.test', created.state)
    const foreign = registerSubsample(customer.state, customer.token, {
      organizationId: 101,
      parentId: parent.id,
      receivedAt: '2026-11-17',
      location: 'Стол',
    })
    expect(foreign.status).toBe(403)
    expect(codeOf(foreign)).toBe('forbidden')
    expect(foreign.state.samples).toEqual(created.state.samples)
    expect(registerSubsample(customer.state, customer.token, {
      organizationId: 201,
      parentId: parent.id,
      receivedAt: '2026-11-17',
      location: 'Стол',
    }).status).toBe(400)
    expect(registerSubsample(created.state, laboratory.token, {
      organizationId: 201,
      parentId: parent.id,
      receivedAt: '2026-11-17',
      location: 'Стол',
    }).status).toBe(403)
  })
})
