import { describe, expect, it } from 'vitest'
import { deletionToken, dependentRecordIds, directoryRef, isDecimalText, isIntegerText, parseDirectoryRef, recordRef } from './constructor-refs'
import { CORE_STORAGE_TEMPLATE, templateHasRecordPayload } from './constructor-template'

describe('constructor references', () => {
  it('keeps directory and record identities separate from labels', () => {
    expect(parseDirectoryRef(directoryRef('de:101:status:open'))).toBe('de:101:status:open')
    expect(parseDirectoryRef('Open')).toBeNull()
    expect(recordRef(12)).toBe('@record:12')
    expect(isIntegerText('10')).toBe(true)
    expect(isIntegerText('10.5')).toBe(false)
    expect(isDecimalText('10.50')).toBe(true)
    expect(isDecimalText('10.5.1')).toBe(false)
  })

  it('lists dependent records and a stable confirmation token', () => {
    const records = [
      { id: 1, values: [] },
      { id: 2, values: [{ value: recordRef(1) }] },
      { id: 3, values: [{ value: recordRef(2) }] },
      { id: 4, values: [{ value: 'other' }] },
    ]
    expect(dependentRecordIds(records, 1)).toEqual([2, 3])
    expect(deletionToken([3, 2])).toBe('2,3')
  })

  it('does not put working records into the core-storage template', () => {
    expect(CORE_STORAGE_TEMPLATE.system).toBe(true)
    expect(templateHasRecordPayload(CORE_STORAGE_TEMPLATE.payload)).toBe(false)
    expect(CORE_STORAGE_TEMPLATE.payload.nodes.map((node) => node.key)).toEqual([
      'field', 'pad', 'well', 'wellbore', 'sample', 'core', 'fluid', 'specimen', 'study', 'parameter',
    ])
    const well = CORE_STORAGE_TEMPLATE.payload.nodes.find((node) => node.key === 'well')
    const padLink = well?.fields.find((field) => field.key === 'well-pad')
    expect(padLink?.matchSourceFieldKey).toBe('well-field')
    expect(padLink?.matchTargetFieldKey).toBe('pad-field')
  })
})
