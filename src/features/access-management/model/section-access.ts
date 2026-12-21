import { APP_SECTIONS } from '../../../app/navigation/catalog'
import {
  ACCESS_PERMISSION_CATALOG,
  type CatalogPermission,
  type PermissionGroupId,
} from '../../../entities/access/model/permission-catalog'

const SECTION_GROUPS = new Map<string, readonly PermissionGroupId[]>([
  ['tasks', ['tasks']],
  ['requests', ['requests']],
  ['samples', ['samples']],
  ['reports', ['reports']],
  ['forms', ['forms', 'table-views']],
  ['sections', ['sections']],
  ['constructor', ['constructor-schema', 'constructor-records']],
  ['organizations-settings', ['organizations']],
  ['organization-personnel', ['personnel']],
  ['organization-org-structure', ['org-structure', 'system-registries']],
  ['organization-reference', ['directories']],
  ['projects-settings', ['projects']],
  ['access', ['access']],
])

export type SectionPermission = Pick<CatalogPermission, 'resource' | 'action'>
export type AccessSection = {
  id: string
  labelKey: string
  permissions: readonly CatalogPermission[]
}

export const ACCESS_SECTIONS: readonly AccessSection[] = APP_SECTIONS.flatMap(({ id, labelKey }) => {
  const groups = SECTION_GROUPS.get(id)
  if (!groups) return []
  return [{ id, labelKey, permissions: ACCESS_PERMISSION_CATALOG.filter((item) => groups.includes(item.group)) }]
})

export const ACCESS_PRESETS = ['none', 'read', 'full'] as const
export type AccessPreset = typeof ACCESS_PRESETS[number]
export type SectionAccessLevel = AccessPreset | 'custom'

function isAdministrative(permission: CatalogPermission): boolean {
  if (permission.action === 'read') return false
  return permission.group === 'access'
    || (permission.group === 'organizations' && permission.action !== 'update')
    || permission.resource === 'personnel.account'
}

export function presetPermissions(section: AccessSection, level: AccessPreset): readonly CatalogPermission[] {
  if (level === 'none') return []
  if (level === 'read') return section.permissions.filter((item) => item.action === 'read')
  return section.permissions.filter((item) => !isAdministrative(item))
}

export function permissionKey({ resource, action }: SectionPermission): string {
  return `${resource}.${action}`
}

export function sectionAccessLevel(section: AccessSection, grants: readonly SectionPermission[]): SectionAccessLevel {
  const selected = new Set(grants.map(permissionKey))
  const granted = section.permissions.filter((item) => selected.has(permissionKey(item)))
  if (!granted.length) return 'none'
  const full = presetPermissions(section, 'full')
  if (full.some((item) => item.action !== 'read')
      && full.length === granted.length
      && full.every((item) => selected.has(permissionKey(item)))) return 'full'
  const read = presetPermissions(section, 'read')
  if (read.length === granted.length && read.every((item) => selected.has(permissionKey(item)))) return 'read'
  return 'custom'
}

/** A preset replaces offered operational rights in one section. Existing
 * administrative rights survive Full, and delegation is kept separately. */
export function operationalPresetIds(
  section: AccessSection,
  level: AccessPreset,
  offered: readonly (SectionPermission & { id: string })[],
  selected: readonly string[],
  delegable: ReadonlySet<string>,
): string[] | null {
  if (level === 'full' && !presetPermissions(section, 'full').some((item) => item.action !== 'read')) return null
  const idsByPermission = new Map(offered.map((item) => [permissionKey(item), item.id]))
  const selectedIds = new Set(selected)
  const desired = presetPermissions(section, level).map((item) => idsByPermission.get(permissionKey(item)))
  if (desired.some((id) => id == null || (!selectedIds.has(id) && !delegable.has(id)))) return null
  const replaced = new Set(section.permissions
    .filter((item) => level !== 'full' || !isAdministrative(item))
    .map((item) => idsByPermission.get(permissionKey(item))))
  return [...new Set([...selected.filter((id) => !replaced.has(id)), ...desired.filter((id) => id != null)])]
}
