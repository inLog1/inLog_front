import { describe, expect, it } from 'vitest'
import { COLUMN_FIO, COLUMN_STATE, type PersonnelBlock, type PersonnelField, type PersonnelTab } from '../../../entities/personnel/model/types'
import {
  addColumn,
  canDuplicateField,
  deleteField,
  deleteBlock,
  deleteTab,
  draftFrom,
  duplicateField,
  hideField,
  hideTab,
  listHidden,
  listArchived,
  placeField,
  removeColumn,
  reorderTabs,
  restoreHidden,
  updateField,
  type ConstructorDraft,
} from './constructor-draft'
import type { PersonnelConfig } from '../../../entities/personnel/model/types'

function tab(patch: Partial<PersonnelTab> = {}): PersonnelTab {
  return {
    id: 'tab-1',
    label: 'Сотрудник',
    order: 0,
    system: false,
    visible: true,
    archived: false,
    ...patch,
  }
}

function block(patch: Partial<PersonnelBlock> = {}): PersonnelBlock {
  return {
    id: 'block-1',
    tabId: 'tab-1',
    label: 'Работа',
    kind: 'single',
    order: 0,
    system: false,
    visible: true,
    archived: false,
    ...patch,
  }
}

function field(patch: Partial<PersonnelField> = {}): PersonnelField {
  return {
    id: 'field-1',
    key: 'custom',
    label: 'Заметка',
    tabId: 'tab-1',
    blockId: 'block-1',
    group: 'custom',
    type: 'text',
    directoryKey: null,
    required: true,
    visible: true,
    system: false,
    archived: false,
    order: 0,
    sourceOwned: false,
    origin: { type: 'custom' },
    ...patch,
  }
}

function draft(patch: Partial<ConstructorDraft> = {}): ConstructorDraft {
  return {
    tabs: [tab()],
    blocks: [block()],
    fields: [field()],
    columns: [COLUMN_FIO, 'field-1', COLUMN_STATE],
    sectionViews: [],
    tableConfigs: [],
    scheduleViews: [],
    ...patch,
  }
}

describe('personnel constructor draft', () => {
  it('hides a field without deleting it and drops it from registry columns', () => {
    const next = hideField(draft(), 'field-1')
    expect(next).not.toBe('protected')
    if (next === 'protected') return
    expect(next.fields.map((item) => item.id)).toEqual(['field-1'])
    expect(next.fields[0]?.visible).toBe(false)
    expect(next.fields[0]?.required).toBe(false)
    expect(next.columns).toEqual([COLUMN_FIO])
    expect(listHidden(next).some((item) => item.kind === 'field' && item.id === 'field-1')).toBe(true)
  })

  it('refuses to hide an identity field or a system tab', () => {
    expect(hideField(draft({ fields: [field({ key: 'last-name', id: 'name' })] }), 'name')).toBe('protected')
    const system = draft({ tabs: [tab({ system: true })] })
    expect(hideTab(system, 'tab-1')).toBe('protected')
    expect(deleteTab(system, 'tab-1')).toBe('protected')
  })

  it('keeps a builtin tab id when it is hidden and restores that same tab', () => {
    const builtin = draft({ tabs: [tab({ builtinKey: 'permits', label: 'Допуски' })] })
    const hidden = hideTab(builtin, 'tab-1')
    expect(hidden).not.toBe('protected')
    if (hidden === 'protected') return
    expect(hidden.tabs[0]?.id).toBe('tab-1')
    expect(hidden.tabs[0]?.visible).toBe(false)
    const entry = listHidden(hidden).find((item) => item.kind === 'tab')
    expect(entry).toBeTruthy()
    if (!entry) return
    const restored = restoreHidden(hidden, entry)
    expect(restored).not.toBe('protected')
    if (restored === 'protected') return
    expect(restored.tabs[0]?.visible).toBe(true)
    expect(restored.tabs[0]?.id).toBe('tab-1')
  })

  it('does not put a repeating-block field into registry columns or remove the employee column', () => {
    const source = draft({
      blocks: [block({ id: 'repeat', kind: 'repeating' })],
      fields: [field({ id: 'row', blockId: 'repeat' })],
      columns: [COLUMN_FIO, COLUMN_STATE],
    })
    expect(addColumn(source, 'row').columns).toEqual([COLUMN_FIO, COLUMN_STATE])
    expect(removeColumn(source, COLUMN_FIO).columns).toEqual([COLUMN_FIO, COLUMN_STATE])
  })

  it('blocks moving an occupied field between a single block and a repeating block', () => {
    const source = draft({
      blocks: [block(), block({ id: 'repeat', kind: 'repeating', order: 1 })],
    })
    expect(placeField(source, 'field-1', 'tab-1', 'repeat', new Set(['field-1']))).toBe('placement_blocked')
    const moved = placeField(source, 'field-1', 'tab-1', 'repeat', new Set())
    expect(moved).not.toBe('placement_blocked')
  })

  it('retires an occupied field without erasing its identity and refuses to copy a linked attribute', () => {
    const removed = deleteField(draft(), 'field-1', new Set(['field-1']))
    expect(typeof removed).not.toBe('string')
    if (typeof removed === 'string') return
    expect(removed.fields[0]).toMatchObject({ id: 'field-1', archived: true, visible: false, required: false })
    expect(listHidden(removed).some((item) => item.kind === 'field' && item.id === 'field-1')).toBe(false)
    expect(listArchived(removed).some((item) => item.kind === 'field' && item.id === 'field-1')).toBe(true)
    expect(removed.columns).not.toContain('field-1')
    const linked = field({ origin: { type: 'attribute', attributeId: 'attr-1' } })
    expect(canDuplicateField(linked)).toBe(false)
    expect(duplicateField(draft({ fields: [linked] }), 'field-1', (label) => `${label} copy`)).toBe('protected')
  })

  it('retires builtin tabs and system blocks, but preserves the four required identity elements', () => {
    const source = draft({ tabs: [tab({ builtinKey: 'training' })], blocks: [block({ system: true })], fields: [field({ system: true })] })
    const removed = deleteTab(source, 'tab-1')
    if (typeof removed === 'string') throw new Error(removed)
    expect(removed.tabs[0]?.archived).toBe(true)
    expect(removed.blocks[0]?.archived).toBe(true)
    expect(removed.fields[0]).toMatchObject({ id: 'field-1', archived: true })
    const personal = draft({ blocks: [block({ id: 'block:7:personal', system: true })] })
    expect(deleteBlock(personal, 'block:7:personal', new Set())).toBe('protected')
    for (const key of ['last-name', 'first-name']) {
      const identity = draft({ fields: [field({ key })] })
      expect(deleteField(identity, 'field-1', new Set())).toBe('protected')
      expect(updateField(identity, 'field-1', { required: false, visible: false, archived: true }).fields[0]).toMatchObject({ required: true, visible: true, archived: false })
    }
  })

  it('reorders visible tabs and keeps a hidden tab', () => {
    const source = draft({
      tabs: [
        tab({ id: 'a', order: 0, label: 'A' }),
        tab({ id: 'b', order: 1, label: 'B' }),
        tab({ id: 'c', order: 2, label: 'C', visible: false }),
      ],
      fields: [],
    })
    const next = reorderTabs(source, 'b', 'a')
    const labels = [...next.tabs].sort((left, right) => left.order - right.order).map((item) => item.id)
    expect(labels.slice(0, 2)).toEqual(['b', 'a'])
    expect(next.tabs.map((item) => item.id).sort()).toEqual(['a', 'b', 'c'])
  })

  it('builds a draft from a config without dropping stored fields', () => {
    const config = {
      organizationId: 7,
      revision: 1,
      templateId: 'personnel-starter',
      templateVersion: 2,
      tabs: [tab({ system: true })],
      blocks: [block()],
      fields: [field({ key: 'last-name', required: true })],
      columns: [COLUMN_FIO, 'field-1', COLUMN_STATE],
    } satisfies PersonnelConfig
    const next = draftFrom(config)
    expect(next.fields).toHaveLength(1)
    expect(next.columns[0]).toBe(COLUMN_FIO)
    expect(next.columns).not.toContain(COLUMN_STATE)
  })
})
