import { Building2, Loader2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate } from 'react-router-dom'
import { registryRecordsResource, registrySchemaResource, SYSTEM_REGISTRIES } from '../../../entities/access'
import { routes } from '../../../shared/lib/routes'
import { hasUnsavedWork } from '../../../shared/session/unsaved-work'
import { LabeledIconSelect } from '../../../shared/ui/labeled-icon-select'
import { organizationOptionLabel } from '../model/request-organizations'
import { useRequestOrganizations, type OrganizationChoicePermission } from '../model/useRequestOrganizations'
import { isConstructorPath, isReportsPath, organizationModuleFromPath, selectOrganizationParams } from '../model/workspace-context'

const REQUESTS_READ: OrganizationChoicePermission = { resource: 'requests', action: 'read' }
const CONSTRUCTOR_READ: OrganizationChoicePermission = { resource: 'constructor.schema', action: 'read' }
const REPORTS_READ: OrganizationChoicePermission = { resource: 'reports', action: 'read' }
const PERSONNEL_READ: OrganizationChoicePermission = { resource: 'personnel', action: 'read' }
const ORG_STRUCTURE_READ: readonly OrganizationChoicePermission[] = [
  { resource: 'org-structure', action: 'read' },
  { resource: registryRecordsResource('departments'), action: 'read' },
]
const DIRECTORIES_READ: readonly OrganizationChoicePermission[] = [
  { resource: 'directories', action: 'read' },
  ...SYSTEM_REGISTRIES.flatMap((registry) => [
    { resource: registryRecordsResource(registry), action: 'read' },
    { resource: registrySchemaResource(registry), action: 'read' },
  ]),
]

export function OrganizationSwitcher() {
  const { t } = useTranslation()
  const location = useLocation()
  const navigate = useNavigate()
  const module = organizationModuleFromPath(location.pathname)
  const constructor = isConstructorPath(location.pathname)
  const reports = isReportsPath(location.pathname)
  const permission = module?.module === 'personnel'
    ? PERSONNEL_READ
    : module?.module === 'org-structure'
      ? ORG_STRUCTURE_READ
      : module?.module === 'reference'
        ? DIRECTORIES_READ
        : constructor
          ? CONSTRUCTOR_READ
          : reports
            ? REPORTS_READ
            : REQUESTS_READ
  const choice = useRequestOrganizations(permission, module ? { persist: false, autoSelect: false } : undefined)
  const options = choice.options.map((item) => ({
    value: String(item.id),
    label: organizationOptionLabel(item),
  }))

  const selectModule = (value: string) => {
    if (!module || !/^[1-9]\d*$/.test(value)) return
    const organizationId = Number(value)
    if (organizationId === module.organizationId) return
    if (hasUnsavedWork()) {
      const pending = new URLSearchParams(location.search)
      pending.set('org', String(organizationId))
      navigate({ pathname: location.pathname, search: pending.toString() }, { replace: true })
      return
    }
    const next = selectOrganizationParams(new URLSearchParams(location.search), organizationId)
    next.set('directoryOrg', String(organizationId))
    next.delete('employee')
    next.delete('directory')
    next.delete('catalog')
    const pathname = module.module === 'personnel'
      ? routes.settings.organizationPersonnel(organizationId)
      : module.module === 'org-structure'
        ? routes.settings.organizationOrgStructure(organizationId)
        : routes.settings.organizationReference(organizationId)
    navigate({ pathname, search: next.toString() }, { replace: true })
  }

  if (module) {
    if (choice.pending && options.length === 0) {
      return <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" aria-label={t('buttons.loading')} />
    }
    if (options.length === 0) return null
    const known = module.organizationId != null && options.some((item) => item.value === String(module.organizationId))
    return (
      <LabeledIconSelect
        label={t('shell.organization')}
        icon={Building2}
        value={known ? String(module.organizationId) : ''}
        placeholder={known ? undefined : t('home.choose-context')}
        options={options}
        onValueChange={selectModule}
        className="max-w-[14rem] sm:max-w-[20rem]"
      />
    )
  }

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
      options={options}
      onValueChange={(value) => {
        const organizationId = Number(value)
        if (!Number.isInteger(organizationId)) return
        choice.select(organizationId)
      }}
      className="max-w-[14rem] sm:max-w-[20rem]"
    />
  )
}
