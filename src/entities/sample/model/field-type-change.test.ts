import { describe, expect, it } from 'vitest'
import { convertSampleFieldValue, sampleFieldTypeChangeIssue, sampleFieldTypeLockReason, sampleFieldTypeLocked } from './field-type-change'
import type { SampleRegistryField } from './registry-config'

const userText: SampleRegistryField = { id: 'custom-batch', label: 'Партия', type: 'text', section: 'origin', source: 'card', visible: true, filterable: true, sortable: true }

describe('sample field type changes', () => {
  it('locks system, constructor and directory-attribute types', () => {
    expect(sampleFieldTypeLocked({ ...userText, id: 'sampleType', system: true, type: 'select' })).toBe(true)
    expect(sampleFieldTypeLocked({ ...userText, constructorRead: { rootNodeId: 1, steps: [], fieldId: 2 }, source: 'constructor' })).toBe(true)
    expect(sampleFieldTypeLocked({ ...userText, attributeId: 'attr-1', source: 'attribute' })).toBe(true)
    expect(sampleFieldTypeLocked(userText)).toBe(false)
    expect(sampleFieldTypeLocked({ ...userText, type: 'select', source: 'directory', directoryId: 'dir-1' })).toBe(false)
    expect(sampleFieldTypeLocked({ ...userText, id: 'supplier', system: true, type: 'text' })).toBe(false)
    expect(sampleFieldTypeLocked({ ...userText, id: 'quantity', system: true, type: 'text' })).toBe(false)
    expect(sampleFieldTypeLocked({ ...userText, id: 'material', system: true, type: 'text' })).toBe(true)
    expect(sampleFieldTypeLockReason({ ...userText, id: 'sampleType', system: true, type: 'select' })).toBe('sample-type')
    expect(sampleFieldTypeLockReason({ ...userText, constructorRead: { rootNodeId: 1, steps: [], fieldId: 2 }, source: 'constructor' })).toBe('constructor')
  })

  it('allows compatible conversions and rejects data loss', () => {
    expect(sampleFieldTypeChangeIssue(userText, 'number', ['12', '3.5'])).toBeNull()
    expect(sampleFieldTypeChangeIssue(userText, 'number', ['A-1'])).toBe('incompatible-type')
    expect(sampleFieldTypeChangeIssue(userText, 'date', ['2026-12-18'])).toBeNull()
    expect(sampleFieldTypeChangeIssue(userText, 'select', ['Керн'])).toBeNull()
    expect(sampleFieldTypeChangeIssue({ ...userText, id: 'code', system: true, type: 'number' }, 'text', [])).toBe('type-locked')
  })

  it('rewrites stored directory refs to labels when leaving a list', () => {
    expect(convertSampleFieldValue('@directory:de-1', 'select', 'text', { 'de-1': 'Сланец' })).toBe('Сланец')
  })
})
