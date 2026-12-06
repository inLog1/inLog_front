import type { PersonnelAccessRule } from './types'

export function inheritAccess(): PersonnelAccessRule {
  return { mode: 'inherit', viewRoleIds: [], editRoleIds: [] }
}

/**
 * A role list narrows the section permission. It does not grant access the section withholds.
 * Installation superadmin keeps a field they can already open through the section permission.
 */
export function accessAllows(
  rule: PersonnelAccessRule | undefined,
  roleIds: readonly string[],
  kind: 'view' | 'edit',
  superadmin: boolean,
): boolean {
  if (!rule || rule.mode === 'inherit') return true
  if (superadmin) return true
  const view = new Set(rule.viewRoleIds)
  if (kind === 'view') return roleIds.some((id) => view.has(id))
  const edit = new Set(rule.editRoleIds)
  return roleIds.some((id) => edit.has(id) && view.has(id))
}

export function layerAllows(
  rules: ReadonlyArray<PersonnelAccessRule | undefined>,
  roleIds: readonly string[],
  kind: 'view' | 'edit',
  superadmin: boolean,
): boolean {
  return rules.every((rule) => accessAllows(rule, roleIds, kind, superadmin))
}
