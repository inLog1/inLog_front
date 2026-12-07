import { Building2, Loader2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router-dom'
import { LabeledIconSelect } from '../../../shared/ui/labeled-icon-select'
import { organizationOptionLabel } from '../model/request-organizations'
import { useRequestOrganizations, type OrganizationChoicePermission } from '../model/useRequestOrganizations'
import { isConstructorPath, isReportsPath } from '../model/workspace-context'

const REQUESTS_READ: OrganizationChoicePermission = { resource: 'requests', action: 'read' }
const CONSTRUCTOR_READ: OrganizationChoicePermission = { resource: 'constructor.schema', action: 'read' }
const REPORTS_READ: OrganizationChoicePermission = { resource: 'reports', action: 'read' }

export function OrganizationSwitcher() {
  const { t } = useTranslation()
  const location = useLocation()
  const constructor = isConstructorPath(location.pathname)
  const reports = isReportsPath(location.pathname)
  const permission = constructor ? CONSTRUCTOR_READ : reports ? REPORTS_READ : REQUESTS_READ
  const choice = useRequestOrganizations(permission)
  if (!choice.selected) {
    if (choice.pending || choice.options.length > 0) {
      return <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" aria-label={t(constructor || reports ? 'buttons.loading' : 'requests.loading')} />
    }
    return null
  }

  return (
    <LabeledIconSelect
      label={t('shell.organization')}
      icon={Building2}
      value={String(choice.selected.id)}
      options={choice.options.map((item) => ({
        value: String(item.id),
        label: organizationOptionLabel(item),
      }))}
      onValueChange={(value) => {
        const organizationId = Number(value)
        if (!Number.isInteger(organizationId)) return
        choice.select(organizationId)
      }}
      className="max-w-[14rem] sm:max-w-[20rem]"
    />
  )
}
