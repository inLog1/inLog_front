import { useEffect, useState, type MouseEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useBeforeUnload, useLocation, useNavigate } from 'react-router-dom'
import { Plus, Users } from 'lucide-react'
import { toast } from 'sonner'
import { setUnsavedSource, useUnsavedSource } from '../../../shared/session/unsaved-work'
import {
  useCreateAccessRoleMutation,
  useDeleteAccessRoleMutation,
  useGetAccessDirectoryQuery,
  useGetAccessRoleQuery,
  useUpdateAccessRoleMutation,
  type AccessCreatableScope,
  type AccessGrantView,
  type AccessRoleView,
} from '../../../entities/access'
import { routes } from '../../../shared/lib/routes'
import { Button } from '../../../shared/ui/button'
import { Input } from '../../../shared/ui/input'
import { Textarea } from '../../../shared/ui/textarea'
import { PageHeader, PageState, WorkPage } from '../../../shared/ui/page'
import { accessErrorKey, accessFailure } from '../model/errors'
import { ACCESS_SECTIONS, sectionAccessLevel } from '../model/section-access'
import { AccessLevelBadge } from './AccessLevelBadge'
import { PermissionSets } from './PermissionSets'
import { RoleAvailabilityField } from './RoleAvailabilityField'
import { RoleDeleteDialog } from './RoleDeleteDialog'
import { RoleDuplicateDialog } from './RoleDuplicateDialog'
import { RoleImpactDialog } from './RoleImpactDialog'
import { RoleTemplateField } from './RoleTemplateField'
import { availabilityLimits, areaFromOwner, areaKey, preferredArea, writeArea, type RoleArea } from './role-area'
import { roleDefinitionLabel, scopeKey, scopeLabel } from './scope-label'

type RoleEditorProps = {
  roleId: string | null
  owner: 'organization' | 'corporation'
  organizationId: number | null
  listHref: string
  usersHref: string
  assignHref?: string
}

export function RoleEditor({ roleId, owner, organizationId, listHref, usersHref, assignHref }: RoleEditorProps) {
  if (roleId) return <ExistingRole roleId={roleId} organizationId={organizationId} listHref={listHref} usersHref={usersHref} assignHref={assignHref} />
  return <NewRole owner={owner} organizationId={organizationId} listHref={listHref} usersHref={usersHref} />
}

function NewRole({ owner, organizationId, listHref, usersHref }: { owner: 'organization' | 'corporation'; organizationId: number | null; listHref: string; usersHref: string }) {
  const { t } = useTranslation()
  const skip = owner === 'organization' && organizationId == null
  const directory = useGetAccessDirectoryQuery(
    owner === 'corporation' ? { scope: 'corporation' } : { scope: 'organization', organizationId: organizationId ?? 0 },
    { skip },
  )
  if (directory.isError && !directory.data) return <EditorStatus error={directory.error} />
  if (directory.isLoading || !directory.data) {
    return <WorkPage><PageState kind="loading" description={t('access.loading')} /></WorkPage>
  }
  const initialArea = preferredArea(directory.data.creatableScopes, owner, organizationId)
  if (!initialArea) return <CreateDenied listHref={listHref} />
  return (
    <RoleForm
      listHref={listHref}
      usersHref={usersHref}
      initialArea={initialArea}
      organizationId={organizationId}
      scopeLocked={false}
      creatableScopes={directory.data.creatableScopes}
      accessVersion={directory.data.accessVersion}
      templates={directory.data.roles.filter((role) => role.canDuplicate)}
      organizations={directory.data.organizations}
      projects={directory.data.projects}
      offered={directory.data.offeredGrants}
      delegableIds={directory.data.delegableGrantIds}
      canDelegateFurther={directory.data.canDelegateFurther}
      canEdit
      initial={null}
    />
  )
}

function ExistingRole({ roleId, organizationId, listHref, usersHref, assignHref }: Omit<RoleEditorProps, 'owner' | 'roleId'> & { roleId: string }) {
  const role = useGetAccessRoleQuery(roleId)
  const detail = role.currentData
  if (!detail) {
    return <EditorStatus error={role.isError ? role.error : null} />
  }
  return (
    <RoleForm
      key={roleId}
      listHref={listHref}
      usersHref={usersHref}
      assignHref={assignHref}
      onRefresh={() => void role.refetch()}
      initialArea={areaFromOwner(detail.role.ownerScope, detail.role.organizationIds)}
      organizationId={organizationId}
      scopeLocked={detail.role.assignmentCount > 0}
      creatableScopes={detail.creatableScopes}
      accessVersion={detail.accessVersion}
      organizations={detail.organizations}
      projects={detail.projects}
      offered={detail.offeredGrants}
      delegableIds={detail.delegableGrantIds}
      canDelegateFurther={detail.canDelegateFurther}
      canEdit={detail.role.canEdit}
      initial={detail.role}
    />
  )
}

function CreateDenied({ listHref }: { listHref: string }) {
  const { t } = useTranslation()
  return (
    <WorkPage>
      <PageHeader
        title={t('access.edit-title')}
        breadcrumbs={[{ label: t('nav.access'), to: listHref }, { label: t('access.create-role') }]}
      />
      <PageState kind="empty" description={t('access.create-denied')} />
      <p className="text-sm text-muted-foreground">{t('access.installation-superadmin-note')}</p>
    </WorkPage>
  )
}

function EditorStatus({ error }: { error: unknown }) {
  const { t } = useTranslation()
  if (!error) return <WorkPage><PageState kind="loading" description={t('access.loading')} /></WorkPage>
  return <WorkPage><PageState kind="error" description={t(accessErrorKey(accessFailure(error).code))} /></WorkPage>
}

function RoleForm({
  listHref,
  usersHref,
  assignHref,
  onRefresh,
  initialArea,
  organizationId,
  scopeLocked,
  creatableScopes,
  accessVersion,
  templates = [],
  organizations,
  projects,
  offered,
  delegableIds,
  canDelegateFurther,
  canEdit,
  initial,
}: {
  listHref: string
  usersHref: string
  assignHref?: string
  onRefresh?: () => void
  initialArea: RoleArea
  organizationId: number | null
  scopeLocked: boolean
  creatableScopes: readonly AccessCreatableScope[]
  accessVersion: number
  templates?: readonly AccessRoleView[]
  organizations: Array<{ id: number; shortName: string }>
  projects: Array<{ id: number; name: string; organizationId: number }>
  offered: AccessGrantView[]
  delegableIds: string[]
  canDelegateFurther: boolean
  canEdit: boolean
  initial: AccessRoleView | null
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { hash } = useLocation()
  const [name, setName] = useState(initial?.displayName ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [area, setArea] = useState(initialArea)
  const [duplicateOpen, setDuplicateOpen] = useState(false)
  const [operationalIds, setOperationalIds] = useState(initial?.operational.map((item) => item.id) ?? [])
  const [delegationIds, setDelegationIds] = useState(initial?.delegation.map((item) => item.id) ?? [])
  const [failure, setFailure] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [confirmImpact, setConfirmImpact] = useState(false)
  const [conflict, setConflict] = useState(false)
  const [leaveClean, setLeaveClean] = useState(false)
  const [createRole, createState] = useCreateAccessRoleMutation()
  const [updateRole, updateState] = useUpdateAccessRoleMutation()
  const [deleteRole, deleteState] = useDeleteAccessRoleMutation()
  const initialOperational = initial?.operational.map((item) => item.id) ?? []
  const initialDelegation = initial?.delegation.map((item) => item.id) ?? []
  const operationalChanged = !sameIds(operationalIds, initialOperational)
  const delegationChanged = !sameIds(delegationIds, initialDelegation)
  const dirty = !leaveClean && (
    name !== (initial?.displayName ?? '')
    || description !== (initial?.description ?? '')
    || areaKey(area) !== areaKey(initialArea)
    || operationalChanged
    || delegationChanged
  )
  useUnsavedSource(initial ? `role-editor:${initial.id}` : 'role-editor:new', dirty)
  useBeforeUnload((event) => {
    if (!dirty) return
    event.preventDefault()
    event.returnValue = ''
  })
  const confirmLeave = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    if (dirty && !window.confirm(t('access.role-discard-confirm'))) event.preventDefault()
  }
  const pending = createState.isLoading || updateState.isLoading || deleteState.isLoading
  const returnToList = () => {
    setLeaveClean(true)
    setUnsavedSource(initial ? `role-editor:${initial.id}` : 'role-editor:new', false)
    navigate(listHref, { replace: true })
  }
  useEffect(() => {
    if (hash !== '#role-permissions') return
    document.getElementById('role-permissions')?.scrollIntoView({ block: 'start' })
  }, [hash])
  const offeredIds = new Set(offered.map((item) => item.id))
  const preservedOperational = (initial?.operational ?? []).filter((item) => !item.offered && !offeredIds.has(item.id))
  const preservedDelegation = (initial?.delegation ?? []).filter((item) => !item.offered && !offeredIds.has(item.id))

  const save = async (confirmed = false) => {
    if (!canEdit || pending || !dirty) return
    setFailure(null)
    setNotice(null)
    const displayName = name.trim()
    if (displayName.length < 1) {
      const message = t('access.errors.invalid-name')
      setFailure(message)
      toast.error(message)
      return
    }
    const written = writeArea(area)
    if (!written) {
      const message = t('access.availability.choose-at-least-one')
      setFailure(message)
      toast.error(message)
      return
    }
    if (!confirmed && initial && initial.assignmentCount > 0 && (operationalChanged || delegationChanged)) {
      setConfirmImpact(true)
      return
    }
    const body = {
      displayName,
      description,
      grantIds: operationalIds,
      delegationGrantIds: delegationIds,
      ownerScope: written.ownerScope,
      ...(written.organizationIds ? { organizationIds: written.organizationIds } : {}),
      expectedAccessVersion: accessVersion,
    }
    try {
      if (initial) await updateRole({ roleId: initial.id, body }).unwrap()
      else await createRole(body).unwrap()
      toast.success(t('access.role-saved'))
      returnToList()
    } catch (error) {
      setConfirmImpact(false)
      const parsed = accessFailure(error)
      const message = t(accessErrorKey(parsed.code), { count: parsed.assignmentCount ?? 0 })
      setFailure(message)
      toast.error(message)
    }
  }

  const remove = async () => {
    if (!initial || pending || conflict || initial.assignmentCount > 0) return
    setFailure(null)
    setNotice(null)
    try {
      await deleteRole({ roleId: initial.id }).unwrap()
      toast.success(t('access.role-deleted'))
      setConfirmDelete(false)
      returnToList()
    } catch (error) {
      const parsed = accessFailure(error)
      if (parsed.code === 'role_in_use') {
        setConflict(true)
        onRefresh?.()
      }
      const message = t(accessErrorKey(parsed.code), { count: parsed.assignmentCount ?? 0 })
      setFailure(message)
      toast.error(message)
    }
  }

  const scopeText = area.kind === 'corporation'
    ? roleDefinitionLabel(area.scope, organizations, t)
    : area.scopes.length === 0
      ? t('access.availability.none')
      : roleDefinitionLabel(
        area.scopes[0] ?? { type: 'organization', organizationId: 0, corporationId: 0 },
        organizations,
        t,
        area.scopes.flatMap((scope) => scope.type === 'organization' ? [scope.organizationId] : []),
      )
  const limitsFor = (next: RoleArea) => areaKey(next) === areaKey(initialArea)
    ? { delegableGrantIds: delegableIds, canDelegateFurther }
    : availabilityLimits(next, creatableScopes)
  const limits = limitsFor(area)
  const activeDelegable = limits.delegableGrantIds
  const activeFurther = limits.canDelegateFurther
  const preservedOperationalIds = new Set(preservedOperational.map((item) => item.id))
  const preservedDelegationIds = new Set(preservedDelegation.map((item) => item.id))
  const applyArea = (next: RoleArea) => {
    const nextLimits = limitsFor(next)
    const allowed = new Set(nextLimits.delegableGrantIds)
    const operational = operationalIds.filter((id) => preservedOperationalIds.has(id) || allowed.has(id))
    const delegation = delegationIds.filter((id) => preservedDelegationIds.has(id) || (nextLimits.canDelegateFurther && allowed.has(id)))
    if (operational.length !== operationalIds.length || delegation.length !== delegationIds.length) {
      setNotice(t('access.availability.grants-trimmed'))
    }
    setOperationalIds(operational)
    setDelegationIds(delegation)
    setArea(next)
  }
  const busy = !canEdit || pending
  const knownInUse = (initial?.assignmentCount ?? 0) > 0 || conflict
  const operationalById = new Map([...offered, ...(initial?.operational ?? [])].map((grant) => [grant.id, grant]))
  const changedOperational = operationalIds.flatMap((id) => {
    const grant = operationalById.get(id)
    return grant ? [grant] : []
  })
  const affectedScopes = [...new Map(initial?.affectedScopes.map((scope) => [scopeKey(scope), scope])).values()]
  const actionButtons = () => (
    <>
      {initial ? (
        <Button asChild variant="outline">
          <Link to={usersHref} onClick={confirmLeave}>
            <Users />
            {t('access.role-users-action', { count: initial.affectedUserCount })}
          </Link>
        </Button>
      ) : null}
      {initial?.canAssign && assignHref ? (
        <Button asChild variant="outline">
          <Link to={assignHref} onClick={confirmLeave}><Plus />{t('access.assign-title')}</Link>
        </Button>
      ) : null}
      {initial?.canDelete ? (
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          onClick={() => {
            setConflict(false)
            setConfirmDelete(true)
          }}
        >
          {t('access.delete-role')}
        </Button>
      ) : null}
    </>
  )
  return (
    <WorkPage>
      <PageHeader
        title={initial?.displayName ?? t('access.create-role')}
        description={t(canEdit ? 'access.edit-lead' : 'access.edit-denied')}
        breadcrumbs={[
          { label: t('nav.access'), to: listHref, onClick: confirmLeave },
          { label: initial ? initial.displayName : t('access.create-role') },
        ]}
        actions={actionButtons()}
      />
      {initial && knownInUse && initial.canDelete ? <p className="text-sm text-foreground">{t('access.delete-blocked')}</p> : null}
      {notice ? <p className="text-sm" role="status">{notice}</p> : null}
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_16rem]">
        <PermissionSets
          offered={offered}
          delegableIds={activeDelegable}
          canDelegateFurther={activeFurther}
          operationalIds={operationalIds}
          delegationIds={delegationIds}
          initialOperationalIds={initialOperational}
          initialDelegationIds={initialDelegation}
          preservedOperational={preservedOperational}
          preservedDelegation={preservedDelegation}
          editable={!busy}
          onOperational={setOperationalIds}
          onDelegation={setDelegationIds}
          generalPanel={canEdit ? (
            <div className="max-w-xl rounded-lg border border-border bg-card p-4">
              <div className="grid gap-3">
                <label className="grid min-w-0 gap-1 text-sm">
                  {t('access.name')}
                  <Input
                    value={name}
                    disabled={busy}
                    onChange={(event) => setName(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
                      event.preventDefault()
                      void save()
                    }}
                    maxLength={80}
                  />
                </label>
                <RoleAvailabilityField
                  scopes={creatableScopes}
                  organizations={organizations}
                  value={area}
                  preferredOrganizationId={organizationId}
                  onChange={applyArea}
                  disabled={busy}
                  locked={scopeLocked}
                />
                {scopeLocked && initial?.canDuplicate && creatableScopes.length > 0 ? (
                  <Button type="button" variant="outline" disabled={busy || dirty} onClick={() => setDuplicateOpen(true)}>
                    {t('access.duplicate')}
                  </Button>
                ) : null}
                <label className="grid min-w-0 gap-1 text-sm">
                  {t('access.description')}
                  <Textarea value={description} disabled={busy} onChange={(event) => setDescription(event.target.value)} maxLength={500} />
                </label>
                {templates.length > 0 ? (
                  <RoleTemplateField
                    roles={templates}
                    delegableGrantIds={activeDelegable}
                    canDelegateFurther={activeFurther}
                    disabled={busy}
                    onApply={(plan) => {
                      setOperationalIds(plan.operational)
                      setDelegationIds(plan.delegation)
                      setNotice(t('access.role-template-applied'))
                    }}
                  />
                ) : null}
              </div>
            </div>
          ) : (
            <dl className="space-y-2 rounded-lg border border-border bg-card p-4 text-sm">
              <div>
                <dt className="font-medium">{t('access.availability.title')}</dt>
                <dd className="text-muted-foreground">{scopeText}</dd>
              </div>
              {description ? (
                <div>
                  <dt className="font-medium">{t('access.description')}</dt>
                  <dd className="whitespace-pre-wrap text-muted-foreground">{description}</dd>
                </div>
              ) : null}
            </dl>
          )}
        />
        <RoleSummary
          scopeText={scopeText}
          operational={changedOperational}
          delegationCount={delegationIds.length}
          people={initial?.affectedUserCount ?? 0}
          assigned={initial != null}
        />
      </div>
      {initial && initial.assignmentCount > 0 ? (
        <div className="rounded-lg border border-border bg-card p-4 text-sm" role="status">
          <p>{t('access.impact', { users: initial.affectedUserCount, count: initial.assignmentCount })}</p>
          <ul className="mt-2 list-disc pl-5">
            {affectedScopes.map((scope) => (
              <li key={scopeKey(scope)}>{scopeLabel(scope, organizations, projects, t)}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {canEdit ? (
        <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-end gap-2 rounded-t-lg border border-border bg-card px-3 py-3 shadow-sm">
          {failure ? <p className="mr-auto text-sm text-destructive" role="alert">{failure}</p> : null}
          <Button asChild variant="outline">
            <Link to={listHref} onClick={confirmLeave}>{t('access.cancel')}</Link>
          </Button>
          <Button type="button" disabled={busy || !dirty} onClick={() => void save()}>
            {t('access.save-changes')}
          </Button>
        </div>
      ) : null}
      {initial && duplicateOpen ? (
        <RoleDuplicateDialog
          open
          role={initial}
          creatableScopes={creatableScopes}
          organizations={organizations}
          preferredOrganizationId={organizationId}
          accessVersion={accessVersion}
          onOpenChange={setDuplicateOpen}
          onCreated={(roleId) => {
            const query = listHref.includes('?') ? listHref.slice(listHref.indexOf('?')) : ''
            setLeaveClean(true)
            setUnsavedSource(initial ? `role-editor:${initial.id}` : 'role-editor:new', false)
            navigate(`${routes.settings.accessRole(roleId)}${query}`)
          }}
        />
      ) : null}
      {initial ? (
        <RoleDeleteDialog
          open={confirmDelete}
          name={initial.displayName}
          pending={deleteState.isLoading}
          blocked={knownInUse}
          usersHref={usersHref}
          onOpenChange={(open) => {
            if (open) return
            setConfirmDelete(false)
            setConflict(false)
          }}
          onConfirm={() => void remove()}
        />
      ) : null}
      {initial && confirmImpact ? (
        <RoleImpactDialog
          open
          pending={pending}
          users={initial.affectedUserCount}
          assignments={initial.assignmentCount}
          before={initial.operational}
          after={changedOperational}
          delegationChanged={delegationChanged}
          onOpenChange={setConfirmImpact}
          onConfirm={() => void save(true)}
        />
      ) : null}
    </WorkPage>
  )
}

function sameIds(left: readonly string[], right: readonly string[]): boolean {
  const selected = new Set(left)
  return left.length === right.length && right.every((id) => selected.has(id))
}

function RoleSummary({
  scopeText,
  operational,
  delegationCount,
  people,
  assigned,
}: {
  scopeText: string
  operational: readonly AccessGrantView[]
  delegationCount: number
  people: number
  assigned: boolean
}) {
  const { t } = useTranslation()
  const levels = ACCESS_SECTIONS.map((section) => sectionAccessLevel(section, operational))
  const body = (
    <div className="space-y-3 text-sm">
      <p><span className="text-muted-foreground">{t('access.availability.title')}: </span>{scopeText}</p>
      <div className="flex flex-wrap gap-1.5">
        {(['full', 'read', 'custom', 'none'] as const).map((level) => {
          const count = levels.filter((item) => item === level).length
          return count > 0 ? <AccessLevelBadge key={level} level={level} count={count} /> : null
        })}
      </div>
      <p>{delegationCount > 0 ? t('access.summary-delegation', { count: delegationCount }) : t('access.summary-none-delegation')}</p>
      <p>{assigned ? t('access.summary-people', { count: people }) : t('access.summary-unassigned')}</p>
      <p className="text-muted-foreground">{t('access.summary-role-note')}</p>
    </div>
  )
  return (
    <>
      <details className="rounded-lg border border-border bg-card p-3 xl:hidden">
        <summary className="cursor-pointer text-sm font-medium">{t('access.summary')}</summary>
        <div className="mt-3">{body}</div>
      </details>
      <aside className="sticky top-4 hidden rounded-lg border border-border bg-card p-4 xl:block">
        <h2 className="text-sm font-semibold">{t('access.summary')}</h2>
        <div className="mt-3">{body}</div>
      </aside>
    </>
  )
}
