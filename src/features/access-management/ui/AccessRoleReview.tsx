import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { visibleNavigation } from '../../../app/navigation/catalog'
import { ACCESS_PERMISSION_CATALOG } from '../../../entities/access/model/permission-catalog'
import type { AccessChangeView, AccessRoleView } from '../../../entities/access/model/directory'
import { Button } from '../../../shared/ui/button'
import { ACCESS_SECTIONS, permissionKey, sectionAccessLevel } from '../model/section-access'
import { AccessLevelBadge } from './AccessLevelBadge'

export function AccessRoleReview({ roles, changes }: {
  roles: readonly AccessRoleView[]
  changes: readonly AccessChangeView[]
}) {
  const { t, i18n } = useTranslation()
  const [open, setOpen] = useState(false)
  const [all, setAll] = useState(false)
  const [onlyDifferences, setOnlyDifferences] = useState(false)
  const [firstId, setFirstId] = useState('')
  const [secondId, setSecondId] = useState('')
  const readable = roles.filter((role) => role.canRead)
  const first = readable.find((role) => role.id === firstId) ?? readable[0]
  const secondOptions = readable.filter((role) => role.id !== first?.id)
  const second = secondOptions.find((role) => role.id === secondId) ?? secondOptions[0]
  const columns = all ? readable : [first, second].filter((role) => role != null)
  const distinctSections = ACCESS_SECTIONS.filter((section) => {
    const resourceKeys = section.permissions.map(permissionKey)
    const signatures = columns.map((role) => role.operational.map(permissionKey)
      .filter((key) => resourceKeys.includes(key)).sort().join(','))
    return new Set(signatures).size > 1
  })
  const sections = onlyDifferences && columns.length > 1 ? distinctSections : ACCESS_SECTIONS
  const navigation = first ? visibleNavigation({
    enforceGrants: true,
    grantsPending: false,
    grants: first.operational.map((grant) => ({ ...grant, scope: first.ownerScope })),
    systemCapabilities: [],
    organizationId: first.ownerScope.type === 'organization' || first.ownerScope.type === 'project'
      ? first.ownerScope.organizationId
      : null,
    projectId: first.ownerScope.type === 'project' ? first.ownerScope.projectId : null,
    hasOrganizations: true,
  }) : []
  const dateFormat = new Intl.DateTimeFormat(i18n.resolvedLanguage, { dateStyle: 'medium', timeStyle: 'short' })

  return (
    <div className="space-y-3">
      {readable.length > 0 && (
        <details className="rounded-lg border border-border bg-card p-3" onToggle={(event) => setOpen(event.currentTarget.open)}>
          <summary className="cursor-pointer text-sm font-medium">{t('access.review.title')}</summary>
          {open && (
            <div className="mt-3 space-y-4">
              <div className="flex flex-wrap items-end gap-3">
                <RoleSelect label={t('access.review.role')} roles={readable} value={first?.id ?? ''} onSelect={setFirstId} />
                {!all && second && (
                  <RoleSelect label={t('access.review.compare')} roles={secondOptions} value={second.id} onSelect={setSecondId} />
                )}
                {readable.length > 2 && (
                  <Button type="button" size="sm" variant="outline" aria-pressed={all} onClick={() => setAll(!all)}>
                    {t('access.review.all')}
                  </Button>
                )}
                {columns.length > 1 && (
                  <label className="flex min-h-8 items-center gap-2 text-sm">
                    <input type="checkbox" checked={onlyDifferences} onChange={(event) => setOnlyDifferences(event.target.checked)} />
                    {t('access.review.differences')}
                  </label>
                )}
              </div>
              {sections.length > 0 ? (
                <div className="overflow-x-auto rounded-md border border-border">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead className="bg-muted">
                      <tr>
                        <th scope="col" className="px-3 py-2">{t('access.review.section')}</th>
                        {columns.map((role) => <th key={role.id} scope="col" className="min-w-36 px-3 py-2">{role.displayName}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {sections.map((section) => (
                        <tr key={section.id} className="border-t border-border">
                          <th scope="row" className="min-w-40 px-3 py-2 font-medium">{t(section.labelKey)}</th>
                          {columns.map((role) => (
                            <td key={role.id} className="px-3 py-2">
                              <AccessLevelBadge level={sectionAccessLevel(section, role.operational)} />
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <p className="text-sm text-muted-foreground">{t('access.review.same')}</p>}
              {first && (
                <section className="space-y-2">
                  <h3 className="text-sm font-medium">{t('access.review.preview', { role: first.displayName })}</h3>
                  <p className="text-xs text-muted-foreground">{t('access.review.preview-hint')}</p>
                  <ul className="flex flex-wrap gap-2">
                    {navigation.map((section) => (
                      <li key={section.id} className="rounded-md bg-muted px-2 py-1 text-xs">{t(section.labelKey)}</li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          )}
        </details>
      )}
      {changes.length > 0 && (
        <details className="rounded-lg border border-border bg-card p-3">
          <summary className="cursor-pointer text-sm font-medium">{t('access.review.history')}</summary>
          <ul className="mt-2 divide-y divide-border text-sm">
            {changes.map((change) => (
              <li key={change.id} className="py-2">
                <div className="flex flex-wrap justify-between gap-x-3">
                  <span>
                    <span className="font-medium">{change.actorName}</span>
                    {' · '}{t(`access.actions.${change.action}`)}
                    {change.roleName && ` · ${change.roleName}`}
                  </span>
                  <time className="text-muted-foreground" dateTime={change.at}>{dateFormat.format(new Date(change.at))}</time>
                </div>
                {change.permissionChanges && change.permissionChanges.length > 0 && (
                  <ul className="mt-1.5 space-y-1 text-xs text-muted-foreground">
                    {change.permissionChanges.map(({ kind, change: direction, grant }) => {
                      const key = permissionKey(grant)
                      const item = ACCESS_PERMISSION_CATALOG.find((permission) => permissionKey(permission) === key)
                      return (
                        <li key={`${kind}-${direction}-${grant.id}`}>
                          {t(`access.review.${direction}`)} · {t(kind === 'operational' ? 'access.matrix.perform' : 'access.matrix.grant')}
                          {' · '}{item ? t(item.labelKey) : key}
                        </li>
                      )
                    })}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}

function RoleSelect({ label, roles, value, onSelect }: {
  label: string
  roles: readonly AccessRoleView[]
  value: string
  onSelect: (id: string) => void
}) {
  return (
    <label className="grid gap-1 text-sm">
      {label}
      <select className="h-8 max-w-60 rounded-md border border-input bg-background px-2" value={value} onChange={(event) => onSelect(event.target.value)}>
        {roles.map((role) => <option key={role.id} value={role.id}>{role.displayName}</option>)}
      </select>
    </label>
  )
}
