import { describe, expect, it } from 'vitest'
import type { MockState } from '../db/types'
import type { DirectoryDefinition } from '../../../entities/personnel/model/types'
import { sourceHasKnownReferences } from './source-usage'

const directory = {
  id: 'dir-1', organizationId: 1, key: 'staff',
  fields: [{ id: 'attr-1' }],
} as DirectoryDefinition

function state(patch: Partial<MockState> = {}): MockState {
  return { personnelConfigs: [], constructorFields: [], ...patch } as MockState
}

describe('source references', () => {
  it('recognizes personnel links, including restorable fields, without mixing organizations', () => {
    const configs = [{ organizationId: 1, fields: [{ archived: true, origin: { type: 'attribute', attributeId: 'attr-1' } }] }] as MockState['personnelConfigs']
    expect(sourceHasKnownReferences(state({ personnelConfigs: configs }), directory, 'attr-1')).toBe(true)
    expect(sourceHasKnownReferences(state({ personnelConfigs: configs }), { ...directory, organizationId: 2 }, 'attr-1')).toBe(false)
  })

  it('recognizes registry attributes and constructor directory links', () => {
    const sampleRegistrySettings = { 1: { fields: [{ id: 'f', attributeDirectoryId: 'dir-1', attributeId: 'attr-1' }] } } as unknown as MockState['sampleRegistrySettings']
    expect(sourceHasKnownReferences(state({ sampleRegistrySettings }), directory, 'attr-1')).toBe(true)
    const constructorFields = [{ organizationId: 1, directoryId: 'dir-1' }] as MockState['constructorFields']
    expect(sourceHasKnownReferences(state({ constructorFields }), directory)).toBe(true)
    expect(sourceHasKnownReferences(state(), directory)).toBe(false)
  })
})
