import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ACCESS_PERMISSION_CATALOG, type AccessRoleView } from '../../../entities/access'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../../shared/ui/alert-dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../shared/ui/select'
import { planRoleDuplicate, type DuplicatePlan } from '../model/duplicate-plan'

type RoleTemplateFieldProps = {
  roles: readonly AccessRoleView[]
  delegableGrantIds: readonly string[]
  canDelegateFurther: boolean
  disabled: boolean
  onApply: (plan: DuplicatePlan) => void
}

export function RoleTemplateField({
  roles, delegableGrantIds, canDelegateFurther, disabled, onApply,
}: RoleTemplateFieldProps) {
  const { t } = useTranslation()
  const [templateId, setTemplateId] = useState<string | null>(null)
  const template = roles.find(({ id }) => id === templateId)
  const plan = template ? planRoleDuplicate(template, { delegableGrantIds, canDelegateFurther }) : null

  return (
    <>
      <label className="grid gap-1 text-sm">
        {t('access.role-template-label')}
        <Select value={templateId ?? ''} onValueChange={setTemplateId} disabled={disabled}>
          <SelectTrigger className="w-full">
            <SelectValue placeholder={t('access.role-template-placeholder')} />
          </SelectTrigger>
          <SelectContent>
            {roles.map((role) => (
              <SelectItem key={role.id} value={role.id}>{role.displayName}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </label>
      {template && plan ? (
        <AlertDialog open onOpenChange={(open) => { if (!open) setTemplateId(null) }}>
          <AlertDialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-y-auto rounded-lg">
            <AlertDialogHeader>
              <AlertDialogTitle>{t('access.role-template-title', { name: template.displayName })}</AlertDialogTitle>
              <AlertDialogDescription>{t('access.role-template-replace')}</AlertDialogDescription>
            </AlertDialogHeader>
            <div className="space-y-2 text-sm">
              <p>{t('access.duplicate-operational', { count: plan.operational.length })}</p>
              <p>{t('access.duplicate-delegation', { count: plan.delegation.length })}</p>
              {plan.blocked.length > 0 ? (
                <>
                  <p className="font-medium">{t('access.duplicate-blocked-title')}</p>
                  <ul className="max-h-40 list-disc space-y-1 overflow-y-auto pl-5 text-muted-foreground">
                    {plan.blocked.map((grant) => {
                      const permission = ACCESS_PERMISSION_CATALOG.find(({ resource, action }) =>
                        resource === grant.resource && action === grant.action,
                      )
                      return (
                        <li key={`${grant.kind}:${grant.id}`}>
                          {t('access.duplicate-blocked-item', {
                            kind: t(`access.duplicate-kind.${grant.kind}`),
                            label: permission ? t(permission.labelKey) : t('access.preserved-item'),
                            reason: t(`access.duplicate-blocked-reason.${grant.reason.replaceAll('_', '-')}`),
                          })}
                        </li>
                      )
                    })}
                  </ul>
                </>
              ) : null}
            </div>
            <AlertDialogFooter>
              <AlertDialogCancel>{t('access.cancel')}</AlertDialogCancel>
              <AlertDialogAction onClick={() => onApply(plan)}>{t('access.role-template-apply')}</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null}
    </>
  )
}
