import { useState } from 'react'
import { ChevronLeft, ChevronRight, Plus, Search, Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import { useCreateAccessBatchAssignmentMutation, useGetAccessBatchAssignmentOptionsQuery } from '../../../entities/access/model/accessApi'
import { useGetAccessUsersQuery } from '../../../entities/access'
import { Badge } from '../../../shared/ui/badge'
import { Button } from '../../../shared/ui/button'
import { Input } from '../../../shared/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../../shared/ui/dialog'
import { PageState } from '../../../shared/ui/page'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../shared/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../../shared/ui/table'
import { cn } from '../../../shared/lib/utils'
import { accessRoleHref } from '../model/access-address'
import { accessErrorKey, accessFailure } from '../model/errors'
import { usersRequestMatches, type UsersRequest } from '../model/users-context'
import { RoleAssignmentDialog } from './RoleAssignmentDialog'

const PAGE_SIZE = 20

export function UserDirectory({
  userHref,
  area,
  roles,
  roleHref,
}: {
  userHref: (userId: number) => string
  area: 'organization' | 'corporation'
  roles: readonly { id: string; displayName: string }[]
  roleHref: (roleId: string) => string
}) {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState('')
  const rawOrganization = params.get('organization') ?? ''
  const organization = /^[1-9]\d*$/.test(rawOrganization) ? Number(rawOrganization) : 'all'
  const roleId = params.get('role') || 'all'
  const unassigned = params.get('unassigned') === '1'
  const assignRole = params.get('assignRole') || ''
  const filterKey = JSON.stringify([organization, roleId, unassigned, q.trim()])
  const [paging, setPaging] = useState({ key: filterKey, page: 1 })
  const page = paging.key === filterKey ? paging.page : 1
  const requested: UsersRequest = {
    organization,
    q: q.trim(),
    page,
    pageSize: PAGE_SIZE,
    role: roleId === 'all' || unassigned ? undefined : roleId,
    unassigned,
  }
  const users = useGetAccessUsersQuery(requested)
  const pageData = users.currentData && usersRequestMatches(users.currentData.query, requested) ? users.currentData : null
  const failure = users.isError ? accessFailure(users.error) : null
  const selectionKey = JSON.stringify([filterKey, page, assignRole])
  const [selection, setSelection] = useState<{ key: string; ids: number[] }>({ key: '', ids: [] })
  const [batchOpen, setBatchOpen] = useState(false)
  const [notice, setNotice] = useState('')
  const selectedUsers = selection.key === selectionKey
    ? pageData?.users.filter((user) => selection.ids.includes(user.id)) ?? []
    : []
  const selectedIds = selectedUsers.map((user) => user.id).sort((a, b) => a - b)
  const options = useGetAccessBatchAssignmentOptionsQuery(selectedIds, { skip: !batchOpen || selectedIds.length === 0 })
  const [assignBatch] = useCreateAccessBatchAssignmentMutation()
  const directory = pageData ?? users.data
  const roleOptions = [...new Map([...roles, ...(directory?.roleOptions ?? [])].map((role) => [role.id, role])).values()]
  const knownRole = roleId === 'all' || roleOptions.some((role) => role.id === roleId)
  const assignRoleName = roleOptions.find((role) => role.id === assignRole)?.displayName
  const updateParam = (key: string, value: string) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next)
  }
  const openUser = (userId: number, assign = false) => {
    const next = new URLSearchParams(params)
    next.delete('tab')
    if (assign) next.set('assign', '1')
    const query = next.toString()
    return query ? `${userHref(userId)}?${query}` : userHref(userId)
  }
  const heading = area === 'corporation' ? t('access.users-heading-corporation') : t('access.users-heading')
  const from = pageData && pageData.count > 0 ? (page - 1) * PAGE_SIZE + 1 : 0
  const to = pageData ? Math.min(page * PAGE_SIZE, pageData.count) : 0

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex min-w-0 flex-col gap-2 lg:flex-row lg:items-center">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            value={q}
            className="pl-9"
            placeholder={t('access.users-search-placeholder')}
            aria-label={t('access.users-search')}
            maxLength={200}
            onChange={(event) => setQ(event.target.value)}
          />
        </div>
        <Select value={String(organization)} onValueChange={(next) => updateParam('organization', next === 'all' ? '' : next)}>
          <SelectTrigger className="w-full lg:w-48" aria-label={t('access.users-org')}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('access.users-all-orgs')}</SelectItem>
            {(directory?.organizations ?? []).map((item) => (
              <SelectItem key={item.id} value={String(item.id)}>{item.shortName}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={unassigned ? '__unassigned__' : roleId} onValueChange={(value) => {
          const next = new URLSearchParams(params)
          if (value === '__unassigned__') next.set('unassigned', '1')
          else next.delete('unassigned')
          if (value === 'all' || value === '__unassigned__') next.delete('role')
          else next.set('role', value)
          setParams(next)
        }}>
          <SelectTrigger className="w-full lg:w-48" aria-label={t('access.role')}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('access.users-all-roles')}</SelectItem>
            <SelectItem value="__unassigned__">
              {t(directory?.coverage === 'granted' ? 'access.users-ux-unassigned-here' : 'access.users-ux-unassigned')}
            </SelectItem>
            {!knownRole ? <SelectItem value={roleId}>{t('access.users-ux-role-filter')}</SelectItem> : null}
            {roleOptions.map((role) => <SelectItem key={role.id} value={role.id}>{role.displayName}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      {assignRole ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-4 py-2 text-sm">
          <p>{assignRoleName ? t('access.users-ux-select-for-role', { role: assignRoleName }) : t('access.users-ux-select-for-assignment')}</p>
          <Button type="button" variant="ghost" size="sm" onClick={() => updateParam('assignRole', '')}>{t('access.cancel')}</Button>
        </div>
      ) : null}
      {notice ? <p className="text-sm" role="status">{notice}</p> : null}
      {failure?.code === 'forbidden' ? (
        <PageState kind="error" title={t('access.users-denied-title')} description={t('access.users-denied')} />
      ) : null}
      {failure && failure.code !== 'forbidden' ? (
        <PageState kind="error" description={t(accessErrorKey(failure.code))} />
      ) : null}
      {!pageData && !failure ? <PageState kind="loading" description={t('access.loading')} /> : null}
      {pageData && pageData.count === 0 ? (
        <PageState kind="empty" title={t('access.users-empty-title')} description={t('access.users-empty')} />
      ) : null}
      {pageData && pageData.count > 0 ? (
        <section className="min-w-0 overflow-hidden rounded-xl border border-border bg-card">
          <div className="flex items-center gap-2 border-b border-border px-4 py-3">
            <Users className="size-4 text-muted-foreground" aria-hidden />
            <h2 className="text-base font-semibold">{heading}</h2>
            {selectedIds.length > 0 ? (
              <div className="ml-auto flex flex-wrap items-center gap-2">
                <span className="text-sm text-muted-foreground">{t('access.users-ux-selected', { count: selectedIds.length })}</span>
                <Button size="sm" type="button" onClick={() => { setNotice(''); setBatchOpen(true) }}>
                  <Plus /> {t('access.assign-title')}
                </Button>
              </div>
            ) : null}
          </div>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  {pageData.canAssign ? <TableHead className="w-10"><span className="sr-only">{t('access.users-ux-select-column')}</span></TableHead> : null}
                  <TableHead className="pl-4">{t('access.users-column-user')}</TableHead>
                  <TableHead>{t('access.users-column-org')}</TableHead>
                  <TableHead>{t('access.users-column-roles')}</TableHead>
                  <TableHead>{t('access.users-column-status')}</TableHead>
                  <TableHead className="pr-4">{t('access.row-actions')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pageData.users.map((user) => {
                  const assignments = user.assignments.filter(({ scope }) =>
                    organization === 'all' || scope.type === 'corporation'
                      || ((scope.type === 'organization' || scope.type === 'project') && scope.organizationId === organization),
                  )
                  const assigned = [...new Map(assignments.map((assignment) => [assignment.roleId, assignment])).values()]
                  const hasRoles = assigned.length > 0
                  return (
                    <TableRow key={user.id}>
                      {pageData.canAssign ? (
                        <TableCell className="pl-4">
                          <input
                            type="checkbox"
                            className="size-4 accent-primary"
                            aria-label={t('access.users-ux-select-user', { user: user.fullName })}
                            checked={selectedIds.includes(user.id)}
                            onChange={(event) => {
                              const ids = event.target.checked ? [...selectedIds, user.id] : selectedIds.filter((id) => id !== user.id)
                              setSelection({ key: selectionKey, ids })
                            }}
                          />
                        </TableCell>
                      ) : null}
                      <TableCell className="pl-4">
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary">
                            {initials(user.fullName)}
                          </span>
                          <span className="min-w-0">
                            <span className="flex min-w-0 flex-wrap items-center gap-2">
                              <Link to={openUser(user.id)} className="truncate font-medium text-primary underline-offset-4 hover:underline">{user.fullName}</Link>
                              {user.corporateSuperadmin ? <Badge variant="outline">{t('access.superadmin-badge')}</Badge> : null}
                            </span>
                            <span className="block truncate text-xs text-muted-foreground">{user.email}</span>
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="text-sm">
                        {user.organizations.length > 0
                          ? user.organizations.map((item) => item.shortName).join(', ')
                          : t('access.users-no-orgs')}
                      </TableCell>
                      <TableCell>
                        {hasRoles ? (
                          <div className="flex flex-wrap gap-1.5">
                            {assigned.slice(0, 2).map((assignment) => (
                              <Badge key={assignment.roleId} variant="secondary">
                                {assignment.roleArea ? (
                                  <Link to={assignment.roleArea === area ? roleHref(assignment.roleId) : accessRoleHref(assignment.roleId, assignment.roleArea)} className="underline-offset-2 hover:underline">
                                    {assignment.roleName}
                                  </Link>
                                ) : assignment.roleName}
                              </Badge>
                            ))}
                            {assigned.length > 2 ? (
                              <Badge variant="outline"><Link to={openUser(user.id)} aria-label={t('access.users-ux-more-roles', { count: assigned.length - 2 })}>+{assigned.length - 2}</Link></Badge>
                            ) : null}
                          </div>
                        ) : (
                          <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs text-muted-foreground">
                            {t(pageData.coverage === 'granted' ? 'access.users-ux-unassigned-here' : 'access.users-ux-unassigned')}
                          </span>
                        )}
                      </TableCell>
                      <TableCell>
                        <span className="inline-flex items-center gap-1.5 text-sm whitespace-nowrap">
                          <span className={cn('size-2 rounded-full', user.status === 'active' ? 'bg-emerald-500' : 'bg-muted-foreground/40')} aria-hidden />
                          {t(`access.users-status.${user.status}`)}
                        </span>
                      </TableCell>
                      <TableCell className="pr-4">
                        <Button asChild variant="outline" size="sm">
                          <Link to={openUser(user.id, Boolean(assignRole) || !hasRoles)}>
                            {assignRole || !hasRoles ? <Plus /> : null}
                            {assignRole || !hasRoles ? t('access.users-assign-short') : t('access.users-configure')}
                          </Link>
                        </Button>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3">
            <p className="text-sm text-muted-foreground">{t('access.users-shown', { from, to, count: pageData.count })}</p>
            <div className="flex items-center gap-1">
              <Button type="button" variant="outline" size="icon" className="size-8" disabled={page <= 1} aria-label={t('access.users-prev')} onClick={() => setPaging({ key: filterKey, page: page - 1 })}>
                <ChevronLeft />
              </Button>
              <span className="flex h-8 min-w-8 items-center justify-center rounded-md bg-primary px-2 text-sm font-medium text-primary-foreground">{page}</span>
              <Button type="button" variant="outline" size="icon" className="size-8" disabled={page * PAGE_SIZE >= pageData.count} aria-label={t('access.users-next')} onClick={() => setPaging({ key: filterKey, page: page + 1 })}>
                <ChevronRight />
              </Button>
            </div>
          </div>
        </section>
      ) : null}
      {batchOpen && selectedIds.length > 0 ? (
        options.currentData && !options.isError ? (
          <RoleAssignmentDialog
            target={selectedUsers.map((user) => user.fullName).join(', ')}
            roles={options.currentData.roleChoices}
            organizations={options.currentData.organizations}
            projects={options.currentData.projects}
            preferredOrganization={organization === 'all' ? undefined : organization}
            preferredRoleId={assignRole}
            corporationDesk={area === 'corporation'}
            onClose={() => setBatchOpen(false)}
            onAssign={async (id, scope) => {
              if (!options.currentData) return
              const result = await assignBatch({
                userIds: selectedIds,
                roleId: id,
                scope,
                expectedAccessVersion: options.currentData.accessVersion,
              }).unwrap()
              setSelection({ key: '', ids: [] })
              if (unassigned) setPaging({ key: filterKey, page: 1 })
              setNotice(t('access.users-ux-batch-result', { ...result }))
            }}
            onStale={() => void options.refetch()}
          />
        ) : (
          <Dialog open onOpenChange={(open) => { if (!open) setBatchOpen(false) }}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{t('access.assign-title')}</DialogTitle>
                <DialogDescription>
                  {t(options.isError ? accessErrorKey(accessFailure(options.error).code) : 'access.loading')}
                </DialogDescription>
              </DialogHeader>
            </DialogContent>
          </Dialog>
        )
      ) : null}
    </div>
  )
}

function initials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean)
  const letters = `${parts[0]?.[0] ?? ''}${parts[1]?.[0] ?? ''}`
  return letters.toLocaleUpperCase('ru')
}
