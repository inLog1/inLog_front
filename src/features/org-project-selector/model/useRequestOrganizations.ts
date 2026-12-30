import { useEffect, useMemo, useRef } from 'react'
import { useGetSessionAccessQuery } from '../../../entities/access'
import { useEnsureOrgProjectParams } from './useEnsureOrgProjectParams'
import { organizationIdsForAnyAction } from './request-organizations'
import type { EffectiveGrant } from '../../../entities/access/model/types'

const mockMode = import.meta.env.VITE_API_MODE === 'mock'
const NO_GRANTS: readonly EffectiveGrant[] = []

export type OrganizationChoicePermission = {
  resource: string
  action: string
}

const REQUESTS_READ: OrganizationChoicePermission = { resource: 'requests', action: 'read' }

function permissionKey(permission: OrganizationChoicePermission | readonly OrganizationChoicePermission[]): string {
  const list = Array.isArray(permission) ? permission : [permission]
  return list.map((item) => `${item.resource}:${item.action}`).join('|')
}

function permissionsFromKey(key: string): OrganizationChoicePermission[] {
  if (!key) return []
  return key.split('|').map((item) => {
    const index = item.indexOf(':')
    return { resource: item.slice(0, index), action: item.slice(index + 1) }
  })
}

/**
 * Organizations the subject may use for one section.
 * The requests pages use requests.read. The database constructor uses constructor.schema read.
 * Reports use reports.read. Personnel uses personnel.read.
 * Org structure accepts org-structure read or the departments registry read.
 * Directories accept directories.read or a system registry read.
 * Live mode trusts the organization list. Mock mode keeps organizations where an action is granted.
 * One allowed organization is selected immediately, unless autoSelect is off. Several stay choosable.
 * Personnel, org structure and directories pass persist and autoSelect as false: the organization already lives in the path.
 */
export function useRequestOrganizations(
  permission: OrganizationChoicePermission | readonly OrganizationChoicePermission[] = REQUESTS_READ,
  options?: { persist?: boolean; autoSelect?: boolean },
) {
  const workspace = useEnsureOrgProjectParams('organization', { persist: options?.persist !== false })
  const autoSelect = options?.autoSelect !== false
  const access = useGetSessionAccessQuery(undefined, { skip: !mockMode })
  const accessFailed = mockMode && access.isError
  const accessState = access.data?.accessState
  const grantsReady = !mockMode || accessFailed || accessState === 'ready' || accessState === 'pending'
  const grants = (accessState === 'ready' || accessState === 'pending') && access.data
    ? access.data.effectiveGrants
    : NO_GRANTS
  const requestedKey = permissionKey(permission)
  const organizations = useMemo(() => {
    const rows = workspace.organizations
    if (!grantsReady) return []
    if (!mockMode || accessFailed) return rows
    const allowed = new Set(organizationIdsForAnyAction(rows.map((item) => item.id), grants, permissionsFromKey(requestedKey)))
    return rows.filter((item) => allowed.has(item.id))
  }, [accessFailed, grants, grantsReady, requestedKey, workspace.organizations])

  const pending = workspace.orgsLoading || !grantsReady
  const currentOrgId = workspace.currentOrgId
  const aligned = currentOrgId != null && organizations.some((item) => item.id === currentOrgId)
  const firstId = organizations[0]?.id ?? null
  const selectRef = useRef(workspace.selectOrganization)
  selectRef.current = workspace.selectOrganization

  useEffect(() => {
    if (!autoSelect || pending || aligned || firstId == null) return
    selectRef.current(firstId)
  }, [aligned, autoSelect, firstId, pending])

  return {
    pending,
    hold: pending || (organizations.length > 0 && !aligned),
    options: organizations,
    selected: organizations.find((item) => item.id === currentOrgId) ?? null,
    select: workspace.selectOrganization,
  }
}
