import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { AccessScope, AccessUserRoleChoice } from '../../../entities/access'
import type { AccessUserAssignment } from '../../../entities/access/model/directory'
import { Button } from '../../../shared/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../../shared/ui/dialog'
import { Input } from '../../../shared/ui/input'
import { accessErrorKey, accessFailure } from '../model/errors'
import { ACCESS_SECTIONS, sectionAccessLevel } from '../model/section-access'
import { scopeKey } from '../model/users-context'
import { AccessLevelBadge } from './AccessLevelBadge'
import { roleDefinitionLabel, scopeLabel } from './scope-label'

export function RoleAssignmentDialog({
  target,
  roles,
  organizations,
  projects,
  existing = [],
  preferredOrganization,
  preferredRoleId = '',
  corporationDesk = false,
  onClose,
  onAssign,
  onStale,
}: {
  target: string
  roles: readonly AccessUserRoleChoice[]
  organizations: readonly { id: number; shortName: string }[]
  projects: readonly { id: number; name: string; organizationId: number }[]
  existing?: readonly AccessUserAssignment[]
  preferredOrganization?: number
  preferredRoleId?: string
  corporationDesk?: boolean
  onClose: () => void
  onAssign: (roleId: string, scope: AccessScope) => Promise<void>
  onStale: () => void
}) {
  const { t } = useTranslation()
  const eligible = roles.map((role) => ({
    ...role,
    scopes: role.scopes.filter(({ scope, assignable }) =>
      assignable && !existing.some((item) => item.roleId === role.id && scopeKey(item.scope) === scopeKey(scope)),
    ),
  }))
  const allScopes = eligible.flatMap((role) => role.scopes.map(({ scope }) => scope))
  const scopeOptions = [...new Map(allScopes.map((scope) => [scopeKey(scope), scope])).values()]
  const roleScopes = eligible.find((role) => role.id === preferredRoleId)?.scopes.map(({ scope }) => scope) ?? []
  const initialOptions = roleScopes.length ? roleScopes : scopeOptions
  const defaultScope = initialOptions.find((scope) => scope.type === 'organization' && scope.organizationId === preferredOrganization)
    ?? initialOptions.find((scope) => scope.type === (corporationDesk ? 'corporation' : 'organization'))
    ?? initialOptions[0]
  const [selectedScope, setSelectedScope] = useState(defaultScope ? scopeKey(defaultScope) : '')
  const [roleId, setRoleId] = useState(roleScopes.length ? preferredRoleId : '')
  const [search, setSearch] = useState('')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const selected = scopeOptions.find((scope) => scopeKey(scope) === selectedScope)
  const activeRoles = eligible.filter((role) => role.scopes.some(({ scope }) => scopeKey(scope) === selectedScope))
  const chosen = activeRoles.find((role) => role.id === roleId)
  const query = search.trim().toLocaleLowerCase()
  const matches = activeRoles.filter((role) => role === chosen || role.displayName.toLocaleLowerCase().includes(query))

  const assign = async () => {
    if (!chosen || !selected || busy) return
    setBusy(true)
    setFailure(null)
    try {
      await onAssign(chosen.id, selected)
      onClose()
    } catch (error) {
      const parsed = accessFailure(error)
      setFailure(t(accessErrorKey(parsed.code)))
      if (parsed.code === 'stale_write') onStale()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose() }}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('access.assign-title')}</DialogTitle>
          <DialogDescription>{target}</DialogDescription>
        </DialogHeader>
        {scopeOptions.length ? (
          <div className="grid gap-3">
            <label className="grid gap-1 text-sm">
              {t('access.assignment-scope')}
              <select className="h-9 rounded-md border border-border bg-background px-2" value={selectedScope} disabled={busy} onChange={(event) => {
                setSelectedScope(event.target.value)
                setSearch('')
                setFailure(null)
              }}>
                {!selected ? <option value="">{t('access.choose')}</option> : null}
                {scopeOptions.map((scope) => (
                  <option key={scopeKey(scope)} value={scopeKey(scope)}>
                    {scopeLabel(scope, organizations, projects, t)}
                    {scope.type === 'project' ? ` · ${organizations.find((organization) => organization.id === scope.organizationId)?.shortName ?? ''}` : ''}
                  </option>
                ))}
              </select>
            </label>
            {activeRoles.length > 5 ? (
              <Input
                aria-label={t('access.users-ux-role-search')}
                placeholder={t('access.users-ux-role-search')}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            ) : null}
            <label className="grid gap-1 text-sm">
              {t('access.role')}
              <select className="h-9 rounded-md border border-border bg-background px-2" value={chosen?.id ?? ''} disabled={!selected || busy} onChange={(event) => {
                setRoleId(event.target.value)
                setFailure(null)
              }}>
                <option value="">{t(matches.length > 0 ? 'access.choose' : 'access.users-ux-no-matching-roles')}</option>
                {matches.map((role) => (
                  <option key={role.id} value={role.id}>
                    {role.displayName} — {roleDefinitionLabel(role.ownerScope, organizations, t, role.organizationIds)}
                  </option>
                ))}
              </select>
            </label>
            {preferredRoleId && !chosen && !roleScopes.length ? (
              <p className="text-sm text-muted-foreground">{t('access.users-ux-role-unavailable')}</p>
            ) : null}
            {chosen ? <RolePreview role={chosen} /> : null}
            {chosen?.ownerScope.type === 'corporation' && selected?.type === 'organization' ? (
              <p className="text-sm text-muted-foreground">{t('access.assign-corporate-note')}</p>
            ) : null}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{t('access.users-ux-no-assignments-available')}</p>
        )}
        {failure ? <p className="text-sm text-destructive" role="alert">{failure}</p> : null}
        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>{t('access.cancel')}</Button>
          <Button type="button" disabled={!chosen || busy} onClick={() => void assign()}>{t('access.assign-confirm')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function RolePreview({ role }: { role: AccessUserRoleChoice }) {
  const { t } = useTranslation()
  const sections = ACCESS_SECTIONS.map((section) => ({
    section,
    level: sectionAccessLevel(section, role.operational),
  })).filter(({ level }) => level !== 'none')
  const administrative = role.hasDelegation || role.operational.some(({ resource, action }) =>
    action !== 'read' && ['roles', 'assignments', 'delegations', 'organizations', 'personnel.account'].includes(resource),
  )

  return (
    <section className="grid gap-2 rounded-lg border border-border bg-muted/30 p-3 text-sm">
      <h3 className="font-medium">{t('access.role-summary')}</h3>
      {role.description ? <p className="text-muted-foreground">{role.description}</p> : null}
      {sections.length ? (
        <ul className="grid gap-1.5">
          {sections.map(({ section, level }) => (
            <li key={section.id} className="flex flex-wrap items-center justify-between gap-2">
              {t(section.labelKey)} <AccessLevelBadge level={level} />
            </li>
          ))}
        </ul>
      ) : <p className="text-muted-foreground">{t('access.no-permissions')}</p>}
      {administrative ? <p className="font-medium">{t('access.users-ux-administrative')}</p> : null}
      {role.hasDelegation ? <p className="text-muted-foreground">{t('access.assign-delegation-yes')}</p> : null}
    </section>
  )
}
