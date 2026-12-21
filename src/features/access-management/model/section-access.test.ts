import { describe, expect, it } from 'vitest'
import { APP_SECTIONS } from '../../../app/navigation/catalog'
import { ACCESS_PERMISSION_CATALOG } from '../../../entities/access/model/permission-catalog'
import {
  ACCESS_SECTIONS,
  operationalPresetIds,
  permissionKey,
  presetPermissions,
  sectionAccessLevel,
} from './section-access'

const offered = ACCESS_PERMISSION_CATALOG.map((item) => ({ ...item, id: permissionKey(item) }))
const delegable = new Set(offered.map((item) => item.id))
const constructor = ACCESS_SECTIONS.find(({ id }) => id === 'constructor')!
const corporation = ACCESS_SECTIONS.find(({ id }) => id === 'organizations-settings')!
const access = ACCESS_SECTIONS.find(({ id }) => id === 'access')!

describe('section access presets', () => {
  it('uses navigation labels and presents every catalog permission exactly once', () => {
    expect(ACCESS_SECTIONS.map(({ labelKey }) => labelKey)).toEqual(
      APP_SECTIONS.filter(({ id }) => ACCESS_SECTIONS.some((section) => section.id === id)).map(({ labelKey }) => labelKey),
    )
    expect(ACCESS_SECTIONS.flatMap(({ permissions }) => permissions.map(permissionKey)).sort()).toEqual(
      offered.map(({ id }) => id).sort(),
    )
  })

  it('changes only operational rights in the selected section and leaves unknown rights intact', () => {
    const selected = ['constructor.schema.delete', 'constructor.records.update', 'reports.read', 'legacy']
    const read = operationalPresetIds(constructor, 'read', offered, selected, delegable)
    expect(read).toEqual(['reports.read', 'legacy', 'constructor.schema.read', 'constructor.records.read'])
    expect(sectionAccessLevel(constructor, offered.filter(({ id }) => read?.includes(id)))).toBe('read')
    expect(operationalPresetIds(constructor, 'none', offered, read ?? [], delegable)).toEqual(['reports.read', 'legacy'])
  })

  it('requires all necessary grants for a preset and preserves partial existing access', () => {
    expect(operationalPresetIds(constructor, 'read', offered, [], new Set(['constructor.schema.read']))).toBeNull()
    expect(sectionAccessLevel(constructor, [{ resource: 'constructor.schema', action: 'read' }])).toBe('custom')
    const selected = ['constructor.records.read']
    expect(operationalPresetIds(constructor, 'read', offered, selected, new Set(['constructor.schema.read']))).toEqual([
      'constructor.schema.read', 'constructor.records.read',
    ])
  })

  it('does not grant sensitive administrative actions through full access', () => {
    expect(operationalPresetIds(access, 'full', offered, [], delegable)).toBeNull()
    expect(presetPermissions(corporation, 'full').map(permissionKey)).toEqual(['organizations.read', 'organizations.update'])
    expect(operationalPresetIds(corporation, 'full', offered, ['organizations.delete'], delegable)).toEqual([
      'organizations.delete', 'organizations.read', 'organizations.update',
    ])
  })
})
