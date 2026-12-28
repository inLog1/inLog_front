import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { useGetSessionAccessQuery } from '../../../../entities/access'
import { WorkspaceStatus } from '../../../../features/org-project-selector'
import { useWorkspaceHref } from '../../../../features/org-project-selector/model/useEnsureOrgProjectParams'
import { useHasOrganizationGrant, useWorkspaceSection } from '../../../../features/org-project-selector/model/useWorkspaceSection'
import { routes } from '../../../../shared/lib/routes'
import { Button } from '../../../../shared/ui/button'
import { PageState, WorkPage } from '../../../../shared/ui/page'
import { SamplesBoundary } from './SamplesBoundary'
import { SampleRegistrySettings } from './SampleRegistrySettings'

export function SampleRegistrySettingsPage() {
  return (
    <SamplesBoundary>
      <SampleRegistrySettingsScreen />
    </SamplesBoundary>
  )
}

function SampleRegistrySettingsScreen() {
  const href = useWorkspaceHref()
  const section = useWorkspaceSection('organization', { resource: 'samples', action: 'read' })
  if (section.kind !== 'ready') {
    return <WorkspaceStatus status={section.status} reason={section.reason} onRetry={section.refetch} />
  }
  return <SampleRegistrySettingsGate organizationId={section.organizationId} listHref={href(routes.samples.list(), 'organization')} />
}

function SampleRegistrySettingsGate({ organizationId, listHref }: { organizationId: number; listHref: string }) {
  const { t } = useTranslation()
  const access = useGetSessionAccessQuery(undefined, { skip: import.meta.env.VITE_API_MODE !== 'mock' })
  const canConfigure = useHasOrganizationGrant('constructor.schema', 'update', organizationId)
  if (import.meta.env.VITE_API_MODE === 'mock' && (access.isLoading || access.isUninitialized || !access.data)) {
    return (
      <WorkPage>
        <PageState kind="loading" description={t('samples.settings.loading')} />
      </WorkPage>
    )
  }
  if (!canConfigure) {
    return (
      <WorkPage>
        <PageState
          kind="empty"
          title={t('samples.settings.forbidden-title')}
          description={t('samples.settings.forbidden')}
          action={<Button type="button" variant="outline" asChild><Link to={listHref}>{t('samples.back')}</Link></Button>}
        />
      </WorkPage>
    )
  }
  return <SampleRegistrySettings organizationId={organizationId} />
}
