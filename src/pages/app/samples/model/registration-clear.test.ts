import { describe, expect, it } from 'vitest'
import { makeSample } from '../../../../entities/sample/model/fixture'
import { inheritedRegistrationFields } from './registration'
import { clearedRegistrationValues } from './registration-clear'
import { initialSchemaValues } from './sample-schema'

describe('registration form clear', () => {
  it('returns a standalone draft to the initial registration values', () => {
    expect(clearedRegistrationValues(null)).toEqual(initialSchemaValues())
  })

  it('keeps inherited origin when a subsample draft is cleared', () => {
    const parent = makeSample({
      sampleType: '@directory:de:101:sample-types:sample-type-core',
      field: 'Северное',
      well: 'Скважина-П2',
      formation: 'Марка-П2',
      interval: '1138-1150',
      collectedAt: '2026-12-01',
    })
    const inherited = inheritedRegistrationFields(parent)
    const cleared = clearedRegistrationValues(inherited)
    expect(cleared).toMatchObject({
      ...inherited,
      stage: 'Поступила',
      inspection: 'Не проведён',
    })
    expect(cleared.location).toBeUndefined()
    expect(cleared.photo).toBeUndefined()
    expect(cleared.subsampleInterval).toBeUndefined()
  })
})
