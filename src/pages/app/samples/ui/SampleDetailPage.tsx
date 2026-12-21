import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus, Settings2 } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import {
  displaySampleStage,
  sampleTypeOf,
  useGetSampleDocumentsQuery,
  useGetSampleHistoryQuery,
  useGetSampleQuery,
  useGetSamplesQuery,
  type Sample,
} from '../../../../entities/sample'
import { WorkspaceStatus } from '../../../../features/org-project-selector'
import { useWorkspaceHref } from '../../../../features/org-project-selector/model/useEnsureOrgProjectParams'
import { useHasOrganizationGrant, useWorkspaceSection } from '../../../../features/org-project-selector/model/useWorkspaceSection'
import { routes } from '../../../../shared/lib/routes'
import { Button } from '../../../../shared/ui/button'
import { Card } from '../../../../shared/ui/card'
import { PageHeader, PageState, WorkPage } from '../../../../shared/ui/page'
import { sampleQueryStatus } from '../model/display'
import { sampleTypeMessageKey } from '../model/labels'
import { registrationParentHref } from '../model/registration'
import { SampleStatusBadge } from './SampleBadges'
import { SampleDocuments } from './SampleDocuments'
import { SampleHistory } from './SampleHistory'
import { SamplesBoundary } from './SamplesBoundary'
import { SampleRegistrySettings } from './SampleRegistrySettings'
import { SampleSchemaCard } from './SampleSchemaCard'

export function SampleDetailPage() {
  return (
    <SamplesBoundary>
      <SampleScreen />
    </SamplesBoundary>
  )
}

function SampleScreen() {
  const { sampleId = '' } = useParams()
  const section = useWorkspaceSection('organization', { resource: 'samples', action: 'read' })
  if (!sampleId) return <MissingSample />
  if (section.kind !== 'ready') {
    return <WorkspaceStatus status={section.status} reason={section.reason} onRetry={section.refetch} />
  }
  return <SampleDesk key={`${section.organizationId}:${sampleId}`} organizationId={section.organizationId} sampleId={sampleId} />
}

function SampleDesk({ organizationId, sampleId }: { organizationId: number; sampleId: string }) {
  const [photoTarget, setPhotoTarget] = useState<HTMLDivElement | null>(null)
  const { t } = useTranslation()
  const href = useWorkspaceHref()
  const canUpdate = useHasOrganizationGrant('samples', 'update', organizationId)
  const canCreate = useHasOrganizationGrant('samples', 'create', organizationId)
  const sampleQuery = useGetSampleQuery({ organizationId, sampleId }, {refetchOnMountOrArgChange:true, pollingInterval:5000})
  const sample = sampleQuery.currentData?.sample
  const readable = Boolean(sample && !sample.deletedAt)
  const historyQuery = useGetSampleHistoryQuery({ organizationId, sampleId }, { skip: !sampleQuery.isSuccess })
  const documentsQuery = useGetSampleDocumentsQuery({ organizationId, sampleId }, { skip: !readable })
  const canConfigure = useHasOrganizationGrant('constructor.schema', 'update', organizationId)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const listQuery = useGetSamplesQuery({ organizationId }, { skip: !readable })
  const listHref = href(routes.samples.list(), 'organization')
  const hrefFor = (id: string) => href(routes.samples.detail(id), 'organization')
  const status = sampleQueryStatus(sampleQuery.error)

  if (sampleQuery.isError && status === 403) return <DeniedSample listHref={listHref} />
  if (sampleQuery.isError && status === 404) return <MissingSample listHref={listHref} />
  if (sampleQuery.isError && !sample) {
    return (
      <WorkPage>
        <BackLink to={listHref} />
        <PageState
          kind="error"
          description={t('samples.load-error')}
          action={<Button type="button" variant="outline" onClick={() => void sampleQuery.refetch()}>{t('samples.retry')}</Button>}
        />
      </WorkPage>
    )
  }
  if (!sample) {
    return (
      <WorkPage>
        <PageState kind="loading" description={t('samples.card-loading')} />
      </WorkPage>
    )
  }
  if (sample.deletedAt) {
    return (
      <WorkPage width="form">
        <BackLink to={listHref} />
        <PageHeader title={t('samples.deleted-title', { code: sample.code })} description={t('samples.deleted')} />
        <Card className="shadow-sm">
          <SampleHistory
            events={historyQuery.currentData?.events ?? []}
            loading={!historyQuery.currentData && !historyQuery.isError}
            failed={historyQuery.isError && !historyQuery.currentData}
          />
        </Card>
      </WorkPage>
    )
  }

  const samples = (listQuery.currentData?.samples ?? []).filter((item) => !item.deletedAt)
  const parent = sample.parentId ? samples.find((item) => item.id === sample.parentId) : undefined
  const children = samples.filter((item) => item.parentId === sample.id).sort((left, right) => left.code.localeCompare(right.code, 'ru', { numeric: true }))

  return (
    <WorkPage>
      <PageHeader
        breadcrumbs={[{ label: t('samples.page-title'), to: listHref }, { label: sample.code }]}
        title={t('samples.card-title', { code: sample.code })}
        description={t('samples.card-lead')}
        actions={canConfigure ? <Button type="button" variant="outline" size="sm" onClick={() => setSettingsOpen(true)}><Settings2 aria-hidden />Настроить поля</Button> : undefined}
      />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,24rem)]">
        <div className="order-2 min-w-0 space-y-4 lg:order-1">
          <SampleSchemaCard sample={sample} organizationId={organizationId} editable={canUpdate} photoTarget={photoTarget} />
          <Card className="min-w-0 overflow-hidden shadow-sm">
            <section aria-labelledby="sample-relations-title">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4 sm:px-6">
                <h2 id="sample-relations-title" className="text-base font-semibold">{t('samples.relations.title')}</h2>
                {canCreate && displaySampleStage(sample.stage) !== 'Утилизирована' ? (
                  <Button type="button" variant="outline" size="sm" asChild>
                    <Link to={registrationParentHref(href(routes.samples.register(), 'organization'), sample.id)}>
                      <Plus aria-hidden />
                      {t('samples.relations.create')}
                    </Link>
                  </Button>
                ) : null}
              </div>
              <div className="space-y-4 px-5 py-4 text-sm sm:px-6">
                <div>
                  <p className="text-xs text-muted-foreground">{t('samples.relations.parent')}</p>
                  {parent ? (
                    <Link className="mt-1 inline-block font-medium text-primary underline-offset-4 hover:underline" to={hrefFor(parent.id)}>{parent.code}</Link>
                  ) : (
                    <p className="mt-1 text-muted-foreground">{sample.parentId ? t('samples.relations.parent-missing') : t('samples.relations.independent')}</p>
                  )}
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">{t('samples.relations.children', { total: children.length })}</p>
                  {listQuery.isError ? <p className="mt-1 text-destructive" role="alert">{t('samples.relations.error')}</p> : null}
                  {!listQuery.currentData && !listQuery.isError ? <p className="mt-1 text-muted-foreground">{t('samples.loading')}</p> : null}
                  {listQuery.currentData && children.length === 0 ? <p className="mt-1 text-muted-foreground">{t('samples.relations.none')}</p> : null}
                  {children.length > 0 ? (
                    <ul className="mt-2 divide-y divide-border">
                      {children.map((child) => (
                        <li key={child.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                          <Link className="font-medium text-primary underline-offset-4 hover:underline" to={hrefFor(child.id)}>{child.code}</Link>
                          <span className="flex items-center gap-2 text-xs text-muted-foreground">
                            {typeLabel(t, child)}
                            <SampleStatusBadge value={displaySampleStage(child.stage)} />
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </div>
            </section>
          </Card>
          <Card className="min-w-0 overflow-hidden shadow-sm">
            <SampleDocuments
              organizationId={organizationId}
              sampleId={sample.id}
              documents={documentsQuery.currentData?.documents ?? []}
              loading={!documentsQuery.currentData && !documentsQuery.isError}
              failed={documentsQuery.isError && !documentsQuery.currentData}
              samples={samples}
              hrefFor={hrefFor}
            />
          </Card>
        </div>
        <div className="order-2 min-w-0 space-y-3 lg:sticky lg:top-4">
          <div ref={setPhotoTarget} />
          <Card className="shadow-sm">
            <SampleHistory
              compact
              events={historyQuery.currentData?.events ?? []}
              loading={!historyQuery.currentData && !historyQuery.isError}
              failed={historyQuery.isError && !historyQuery.currentData}
            />
          </Card>
        </div>
      </div>
      <SampleRegistrySettings organizationId={organizationId} open={settingsOpen} onOpenChange={setSettingsOpen} />
    </WorkPage>
  )
}

function typeLabel(t: (key: string) => string, sample: Sample): string {
  const type = sampleTypeOf(sample)
  const key = sampleTypeMessageKey(type)
  return key ? t(key) : type
}

function BackLink({ to }: { to: string }) {
  const { t } = useTranslation()
  return <Link className="text-sm text-primary underline-offset-4 hover:underline" to={to}>{t('samples.back')}</Link>
}

function MissingSample({ listHref }: { listHref?: string }) {
  const { t } = useTranslation()
  const href = useWorkspaceHref()
  const to = listHref ?? href(routes.samples.list(), 'organization')
  return (
    <WorkPage width="form">
      <BackLink to={to} />
      <PageHeader title={t('samples.not-found-title')} description={t('samples.not-found')} />
    </WorkPage>
  )
}

function DeniedSample({ listHref }: { listHref: string }) {
  const { t } = useTranslation()
  return (
    <WorkPage width="form">
      <BackLink to={listHref} />
      <h1 className="text-lg font-semibold">{t('samples.forbidden-title')}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{t('samples.forbidden')}</p>
    </WorkPage>
  )
}
