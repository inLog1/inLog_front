import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { APP_SECTIONS } from '../../../app/navigation/catalog'
import { useCreateAccessAssignmentMutation, useGetAccessUserQuery, useRevokeAccessAssignmentMutation, type AccessScope, type AccessUserDetail } from '../../../entities/access'
import type { AccessUserPermissionSource } from '../../../entities/access/model/directory'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../../shared/ui/alert-dialog'
import { Badge } from '../../../shared/ui/badge'
import { Button } from '../../../shared/ui/button'
import { PageHeader, PageState, WorkPage } from '../../../shared/ui/page'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../../shared/ui/table'
import { routes } from '../../../shared/lib/routes'
import { accessRoleHref } from '../model/access-address'
import { accessErrorKey, accessFailure } from '../model/errors'
import { ACCESS_SECTIONS, permissionKey, sectionAccessLevel } from '../model/section-access'
import { scopeKey } from '../model/users-context'
import { AccessLevelBadge } from './AccessLevelBadge'
import { RoleAssignmentDialog } from './RoleAssignmentDialog'
import { scopeLabel } from './scope-label'

export function UserAccess({
  userId,
  backHref,
  preferredOrganization,
  assignInitially,
  preferredRoleId,
  corporationDesk,
}: {
  userId: number
  backHref: string
  preferredOrganization?: number
  assignInitially: boolean
  preferredRoleId: string
  corporationDesk: boolean
}) {
  const { t } = useTranslation()
  const detail = useGetAccessUserQuery(userId)
  const view = !detail.isError && detail.currentData?.user.id === userId ? detail.currentData : undefined
  const [createAssignment] = useCreateAccessAssignmentMutation()
  const [revokeAssignment, revokeState] = useRevokeAccessAssignmentMutation()
  const [assignOpen, setAssignOpen] = useState(assignInitially)
  const [revokeId, setRevokeId] = useState<string | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const failureCode = detail.isError ? accessFailure(detail.error).code : null
  const revoking = view?.user.assignments.find((assignment) => assignment.id === revokeId)

  const assign = async (roleId: string, scope: AccessScope) => {
    if (!view) return
    const result = await createAssignment({ userId, roleId, scope, expectedAccessVersion: view.accessVersion }).unwrap()
    setNotice(result.idempotent ? t('access.assignment-exists') : t('access.assignment-saved'))
    setFailure(null)
  }

  const copyLogin = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${routes.login()}`)
      setNotice(t('access.login-shared'))
      setFailure(null)
    } catch {
      setFailure(t('access.copy-failed'))
    }
  }

  const revoke = async () => {
    if (!view || !revoking || !revoking.canRevoke) return
    setFailure(null)
    setNotice(null)
    try {
      await revokeAssignment({ assignmentId: revoking.id, expectedAccessVersion: view.accessVersion }).unwrap()
      setNotice(t('access.assignment-revoked'))
      setRevokeId(null)
    } catch (error) {
      const parsed = accessFailure(error)
      setFailure(t(accessErrorKey(parsed.code)))
      if (parsed.code === 'stale_write') void detail.refetch()
    }
  }

  return (
    <WorkPage>
      <PageHeader
        title={view?.user.fullName ?? t('access.user-title')}
        description={view?.user.email || t('access.user-lead')}
        actions={<Button asChild variant="outline"><Link to={backHref}>{t('access.back')}</Link></Button>}
      />
      {failureCode === 'forbidden' ? <PageState kind="error" title={t('access.users-denied-title')} description={t('access.users-denied')} /> : null}
      {failureCode === 'not_found' ? <PageState kind="empty" title={t('access.user-missing-title')} description={t('access.errors.not-found')} /> : null}
      {failureCode && failureCode !== 'forbidden' && failureCode !== 'not_found' ? (
        <PageState kind="error" description={t(accessErrorKey(failureCode))} />
      ) : null}
      {!view && !failureCode ? <PageState kind="loading" description={t('access.loading')} /> : null}
      {view ? (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Badge variant="outline">{t(`access.users-status.${view.user.status}`)}</Badge>
            {view.user.corporateSuperadmin ? <Badge variant="outline">{t('access.superadmin-badge')}</Badge> : null}
            <span className="text-muted-foreground">
              {view.user.organizations.map((item) => item.shortName).join(', ') || t('access.users-no-orgs')}
            </span>
          </div>
          <section className="flex min-w-0 flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold">
                {view.coverage === 'granted' ? t('access.users-area-caption') : t('access.users-roles')}
              </h2>
              {view.canAssign ? (
                <Button type="button" onClick={() => {
                  setFailure(null)
                  setNotice(null)
                  setAssignOpen(true)
                }}>{t('access.assign-title')}</Button>
              ) : <p className="text-sm text-muted-foreground">{t('access.assign-denied')}</p>}
            </div>
            {view.user.assignments.length === 0 ? (
              <p className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">
                {view.coverage === 'granted' ? t('access.users-none-here') : t('access.users-none')}
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {view.user.assignments.map((assignment) => (
                  <li key={assignment.id} className="flex min-w-0 flex-col gap-2 rounded-lg border border-border bg-card p-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 text-sm">
                      <RoleLabel name={assignment.roleName} roleId={assignment.roleId} area={assignment.roleArea} />
                      <p className="text-muted-foreground">{scopeLabel(assignment.scope, view.organizations, view.projects, t)}</p>
                    </div>
                    {assignment.canRevoke ? (
                      <Button type="button" variant="outline" onClick={() => { setFailure(null); setRevokeId(assignment.id) }}>
                        {t('access.revoke-one')}
                      </Button>
                    ) : (
                      <span className="text-xs text-muted-foreground">{t('access.revoke-denied')}</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {view.user.assignments.length > 0 ? (
              <Button type="button" variant="outline" className="w-fit" onClick={() => void copyLogin()}>
                {t('access.copy-login')}
              </Button>
            ) : null}
            {notice ? <p className="text-sm" role="status">{notice}</p> : null}
            {failure && !revokeId ? <p className="text-sm text-destructive" role="alert">{failure}</p> : null}
          </section>
          <EffectiveAccess view={view} preferredOrganization={preferredOrganization} corporationDesk={corporationDesk} />
          {assignOpen && (view.canAssign || assignInitially) ? (
            <RoleAssignmentDialog
              target={view.user.fullName}
              roles={view.roleChoices}
              organizations={view.organizations}
              projects={view.projects}
              preferredOrganization={preferredOrganization ?? view.user.organizations[0]?.id}
              preferredRoleId={preferredRoleId}
              corporationDesk={corporationDesk}
              existing={view.user.assignments}
              onAssign={assign}
              onClose={() => setAssignOpen(false)}
              onStale={() => void detail.refetch()}
            />
          ) : null}
        </>
      ) : null}
      <AlertDialog open={Boolean(revoking)} onOpenChange={(open) => { if (!open && !revokeState.isLoading) setRevokeId(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{revoking ? t('access.users-ux-revoke-title', { role: revoking.roleName }) : t('access.revoke-one')}</AlertDialogTitle>
            <AlertDialogDescription>{t('access.revoke-note')}</AlertDialogDescription>
          </AlertDialogHeader>
          {failure ? <p className="text-sm text-destructive" role="alert">{failure}</p> : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={revokeState.isLoading}>{t('access.cancel')}</AlertDialogCancel>
            <Button type="button" disabled={revokeState.isLoading || !revoking?.canRevoke} onClick={() => void revoke()}>
              {t('access.revoke-confirm')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </WorkPage>
  )
}

function RoleLabel({ name, roleId, area }: { name: string; roleId?: string; area?: 'organization' | 'corporation' | null }) {
  return area && roleId
    ? <Link className="font-medium text-primary underline-offset-4 hover:underline" to={accessRoleHref(roleId, area)}>{name}</Link>
    : <span className="font-medium">{name}</span>
}

function EffectiveAccess({ view, preferredOrganization, corporationDesk }: {
  view: AccessUserDetail
  preferredOrganization?: number
  corporationDesk: boolean
}) {
  const { t } = useTranslation()
  const [selected, setSelected] = useState('')
  const organization = preferredOrganization ?? view.user.organizations[0]?.id
  const effective = view.effectiveAccess.find((item) => scopeKey(item.scope) === selected)
    ?? view.effectiveAccess.find(({ scope }) => scope.type === 'organization' && scope.organizationId === preferredOrganization)
    ?? (corporationDesk ? view.effectiveAccess.find(({ scope }) => scope.type === 'corporation') : undefined)
    ?? view.effectiveAccess.find(({ scope }) => scope.type === 'organization' && scope.organizationId === organization)
    ?? view.effectiveAccess[0]
  if (!effective) return null

  return (
    <section className="grid gap-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h2 className="text-base font-semibold">{t('access.users-ux-effective')}</h2>
        <label className="grid gap-1 text-sm">
          {t('access.assignment-scope')}
          <select className="h-9 rounded-md border border-border bg-background px-2" value={scopeKey(effective.scope)} onChange={(event) => setSelected(event.target.value)}>
            {view.effectiveAccess.map(({ scope }) => (
              <option key={scopeKey(scope)} value={scopeKey(scope)}>
                {scopeLabel(scope, view.organizations, view.projects, t)}
                {scope.type === 'project' ? ` · ${view.organizations.find((item) => item.id === scope.organizationId)?.shortName ?? ''}` : ''}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="text-sm text-muted-foreground">{t(view.user.status === 'blocked' ? 'access.users-ux-effective-blocked' : 'access.users-ux-effective-hint')}</p>
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('access.users-ux-section')}</TableHead>
              <TableHead>{t('access.users-ux-level')}</TableHead>
              <TableHead>{t('access.users-ux-source')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {ACCESS_SECTIONS.map((section) => {
              const selectedScope = effective.scope
              const context = APP_SECTIONS.find(({ id }) => id === section.id)?.context
              const applicable = selectedScope.type === 'project' && context === 'organization'
                ? view.effectiveAccess.find(({ scope }) => scope.type === 'organization' && scope.organizationId === selectedScope.organizationId)
                : effective
              const keys = new Set(section.permissions.map(permissionKey))
              const sources = applicable?.sources.filter(({ grants }) => grants.some((grant) => keys.has(permissionKey(grant)))) ?? []
              const grants = sources.flatMap((source) => source.grants)
              const level = sectionAccessLevel(section, grants)
              return (
                <TableRow key={section.id}>
                  <TableCell className="font-medium">{t(section.labelKey)}</TableCell>
                  <TableCell>
                    {level === 'custom' ? (
                      <details>
                        <summary className="cursor-pointer"><AccessLevelBadge level={level} /></summary>
                        <ul className="mt-2 grid gap-1 text-xs text-muted-foreground">
                          {section.permissions.filter((permission) => grants.some((grant) => permissionKey(permission) === permissionKey(grant)))
                            .map((permission) => <li key={permissionKey(permission)}>{t(permission.labelKey)}</li>)}
                        </ul>
                      </details>
                    ) : <AccessLevelBadge level={level} />}
                  </TableCell>
                  <TableCell>
                    {sources.length ? (
                      <ul className="flex flex-wrap gap-x-3 gap-y-1">
                        {sources.map((source) => (
                          <li key={source.roleId ?? source.kind}><PermissionSource source={source} /></li>
                        ))}
                      </ul>
                    ) : <span aria-hidden>—</span>}
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>
    </section>
  )
}

function PermissionSource({ source }: { source: AccessUserPermissionSource }) {
  const { t } = useTranslation()
  if (source.kind === 'system') return <span>{t('access.superadmin-badge')}</span>
  if (source.kind === 'restricted') return <span>{t('access.users-ux-restricted-source')}</span>
  return <RoleLabel name={source.roleName ?? ''} roleId={source.roleId} area={source.roleArea} />
}
