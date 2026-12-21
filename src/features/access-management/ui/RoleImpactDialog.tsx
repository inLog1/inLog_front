import { useTranslation } from 'react-i18next'
import { ACCESS_PERMISSION_CATALOG, type AccessGrantView } from '../../../entities/access'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../../shared/ui/alert-dialog'
import { Button } from '../../../shared/ui/button'
import { ACCESS_SECTIONS, sectionAccessLevel } from '../model/section-access'
import { AccessLevelBadge } from './AccessLevelBadge'

type RoleImpactDialogProps = {
  open: boolean
  pending: boolean
  users: number
  assignments: number
  before: readonly AccessGrantView[]
  after: readonly AccessGrantView[]
  delegationChanged: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: () => void
}

export function RoleImpactDialog({
  open, pending, users, assignments, before, after, delegationChanged, onOpenChange, onConfirm,
}: RoleImpactDialogProps) {
  const { t } = useTranslation()
  const beforeIds = new Set(before.map(({ id }) => id))
  const afterIds = new Set(after.map(({ id }) => id))
  const added = after.filter(({ id }) => !beforeIds.has(id))
  const removed = before.filter(({ id }) => !afterIds.has(id))
  const label = (grant: AccessGrantView) => {
    const permission = ACCESS_PERMISSION_CATALOG.find(({ resource, action }) =>
      resource === grant.resource && action === grant.action,
    )
    return permission ? t(permission.labelKey) : `${grant.resource}.${grant.action}`
  }
  const changed = ACCESS_SECTIONS.flatMap((section) => {
    const previous = sectionAccessLevel(section, before)
    const next = sectionAccessLevel(section, after)
    return previous === next ? [] : [{ section, previous, next }]
  })

  return (
    <AlertDialog open={open} onOpenChange={(next) => { if (!pending) onOpenChange(next) }}>
      <AlertDialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-y-auto rounded-lg">
        <AlertDialogHeader>
          <AlertDialogTitle>{t('access.role-impact-title')}</AlertDialogTitle>
          <AlertDialogDescription>
            {t('access.role-impact-lead', { users, assignments })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {changed.length > 0 ? (
          <ul className="divide-y rounded-lg border bg-card">
            {changed.map(({ section, previous, next }) => (
              <li key={section.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <span className="text-sm font-medium">{t(section.labelKey)}</span>
                <span className="flex items-center gap-1.5">
                  <AccessLevelBadge level={previous} />
                  <span aria-hidden>→</span>
                  <AccessLevelBadge level={next} />
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="space-y-2 text-sm">
          {added.length > 0 ? <p><strong>{t('access.role-impact-added')}</strong> {added.map(label).join(', ')}</p> : null}
          {removed.length > 0 ? <p><strong>{t('access.role-impact-removed')}</strong> {removed.map(label).join(', ')}</p> : null}
          {delegationChanged ? <p>{t('access.role-impact-delegation')}</p> : null}
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>{t('access.cancel')}</AlertDialogCancel>
          <Button type="button" disabled={pending} onClick={onConfirm}>{t('access.save-changes')}</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
