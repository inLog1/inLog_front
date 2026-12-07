import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { useWorkspaceHref } from '../../../features/org-project-selector/model/useEnsureOrgProjectParams'
import { useHasOrganizationGrant } from '../../../features/org-project-selector/model/useWorkspaceSection'
import { routes } from '../../../shared/lib/routes'
import { cn } from '../../../shared/lib/utils'
import { buttonVariants } from '../../../shared/ui/button'

export function SchemaWorkspaceBar({
  active,
  organizationId,
  actions,
}: {
  active: 'constructor' | 'reports'
  organizationId: number
  actions?: ReactNode
}) {
  const { t } = useTranslation()
  const href = useWorkspaceHref()
  const canReports = useHasOrganizationGrant('reports', 'read', organizationId)
  const canConstructor = useHasOrganizationGrant('constructor.schema', 'read', organizationId)
  const tabClass = (current: boolean) => cn(
    buttonVariants({ variant: current ? 'default' : 'outline', size: 'sm' }),
    !current && 'cursor-pointer',
  )

  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
      <nav className="flex flex-wrap items-center gap-2">
        {canReports ? (
          active === 'reports' ? (
            <span className={tabClass(true)} aria-current="page">{t('nav.reports')}</span>
          ) : (
            <Link to={href(routes.admin.reports(), 'organization')} className={tabClass(false)}>
              {t('nav.reports')}
            </Link>
          )
        ) : null}
        {canConstructor ? (
          active === 'constructor' ? (
            <span className={tabClass(true)} aria-current="page">{t('nav.constructor')}</span>
          ) : (
            <Link to={href(routes.admin.constructor(), 'organization')} className={tabClass(false)}>
              {t('nav.constructor')}
            </Link>
          )
        ) : null}
      </nav>
      {actions ? <div className="flex flex-wrap items-center justify-end gap-2">{actions}</div> : null}
    </div>
  )
}
