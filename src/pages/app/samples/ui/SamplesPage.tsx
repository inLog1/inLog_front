import { useSelector } from 'react-redux'
import { selectSession } from '../../../../entities/session'
import { useEffect, useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDown, ChevronLeft, ChevronRight, Download, Filter, Plus, Search, Settings2, X } from 'lucide-react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import {
  ALL_SAMPLE_INSPECTIONS,
  ALL_SAMPLE_STAGES,
  ALL_SAMPLE_TYPES,
  SAMPLE_ROOT_PAGE_SIZES,
  SAMPLE_STAGES,
  sampleInspectionDirectoryId,
  sampleInspectionStoredValue,
  sampleStageDirectoryId,
  sampleStageStoredValue,
  displaySampleStage,
  sampleTypeOf,
  useDeleteSampleMutation,
  useGetSamplesQuery,
  type Sample,
  type SampleRootPageSize,
} from '../../../../entities/sample'
import { WorkspaceStatus } from '../../../../features/org-project-selector'
import { useWorkspaceHref } from '../../../../features/org-project-selector/model/useEnsureOrgProjectParams'
import { useHasOrganizationGrant, useWorkspaceSection } from '../../../../features/org-project-selector/model/useWorkspaceSection'
import { routes } from '../../../../shared/lib/routes'
import { Button } from '../../../../shared/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../../../../shared/ui/dropdown-menu'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../../../shared/ui/alert-dialog'
import { Card } from '../../../../shared/ui/card'
import { Input } from '../../../../shared/ui/input'
import { Label } from '../../../../shared/ui/label'
import { PageState, WorkPage } from '../../../../shared/ui/page'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../../shared/ui/select'
import { sampleFailureCode, sampleQueryStatus } from '../model/display'
import {
  emptyRegistryFilters,
  facetOptions,
  canonicalDirectoryFacet,
  directoryFilterRecordIds,
  inspectionFilterValues,
  isSampleRootPageSize,
  registryFiltersActive,
  registryPage,
  resolveDirectoryFilterValue,
  stageFilterValues,
  typeFilterValues,
  type RegistryFilters,
} from '../model/registry-view'
import { SAMPLE_INSPECTION_MESSAGE_KEY, SAMPLE_STAGE_MESSAGE_KEY, sampleTypeMessageKey } from '../model/labels'
import { SamplesBoundary } from './SamplesBoundary'
import { SampleTable, type RegistrySort } from './SampleTable'
import { SampleRegisterDialogs, type RegisterStep } from './SampleRegisterDialogs'
import { registryComparator, registryExportRows, registryCsv, registryXlsx, downloadRegistryFile } from '../model/registry-export'
import { RegistryFieldFilterInput } from './RegistryFieldFilter'
import { fieldFilterActive, matchesRegistryFieldFilter, type RegistryFieldFilter, type RegistryFieldFilters } from '../model/registry-field-filters'
import { orderedRegistryFields } from '../model/registry-columns'
import { useSampleDirectoryLabels } from '../model/useSampleDirectoryLabels'
import { displaySampleDirectoryValue } from '../model/catalog-fields'
import { sampleTypeDirectoryId } from '../../../../entities/sample'
import { useGetDirectoryQuery } from '../../../../entities/personnel/model/personnelApi'
import { allowedDirectoryQueryData } from '../../../../entities/personnel/model/directory-query'
import { useSampleSchema } from '../model/useSampleSchema'
import { readRegistryPreferences, writeRegistryPreferences } from '../model/registry-preferences'

export function SamplesPage() {
  return (
    <SamplesBoundary>
      <SamplesScreen />
    </SamplesBoundary>
  )
}

function SamplesScreen() {
  const section = useWorkspaceSection('organization', { resource: 'samples', action: 'read' })
  const [search, setSearch] = useSearchParams()
  const [registerStep, setRegisterStep] = useState<RegisterStep>('closed')
  const [lockedOrg, setLockedOrg] = useState<number | null>(null)
  const [urlConsumed, setUrlConsumed] = useState(false)
  const registerParam = search.get('register')
  const urlStep: RegisterStep | null = registerParam === 'manual' ? 'manual' : registerParam === 'choose' || registerParam === '1' ? 'choose' : null
  const step = registerStep !== 'closed' ? registerStep : (!urlConsumed && urlStep ? urlStep : 'closed')
  if (section.kind !== 'ready') {
    return <WorkspaceStatus status={section.status} reason={section.reason} onRetry={section.refetch} />
  }
  const organizationId = section.organizationId
  const formOrg = lockedOrg ?? organizationId
  function changeRegisterStep(next: RegisterStep) {
    setRegisterStep(next)
    if (next === 'closed') {
      setLockedOrg(null)
      setUrlConsumed(true)
      if (search.get('register') || search.get('parent')) {
        setSearch((prev) => {
          const params = new URLSearchParams(prev)
          params.delete('register')
          params.delete('parent')
          return params
        }, { replace: true })
      }
      return
    }
    setLockedOrg((current) => current ?? organizationId)
  }
  return (
    <>
      <SamplesDesk
        key={organizationId}
        organizationId={organizationId}
        onRegister={() => changeRegisterStep('choose')}
      />
      {step !== 'closed' ? (
        <SampleRegisterDialogs
          organizationId={formOrg}
          urlOrganizationId={organizationId}
          parentId={search.get('parent')}
          step={step}
          onStepChange={changeRegisterStep}
        />
      ) : null}
    </>
  )
}

function SamplesDesk({ organizationId, onRegister }: { organizationId: number; onRegister: () => void }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const href = useWorkspaceHref()
  const canCreate = useHasOrganizationGrant('samples', 'create', organizationId)
  const canUpdate = useHasOrganizationGrant('samples', 'update', organizationId)
  const query = useGetSamplesQuery({ organizationId }, {refetchOnMountOrArgChange:true, pollingInterval:5000})
  const [deleteSample, deleteState] = useDeleteSampleMutation()
  const [pendingDelete, setPendingDelete] = useState<Sample | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const userId = useSelector(selectSession).subjectId ?? 0
  const [savedPreferences] = useState(() => readRegistryPreferences(organizationId, userId))
  const [filters, setFilters] = useState<RegistryFilters>(savedPreferences.filters)
  const [page, setPage] = useState(savedPreferences.page)
  const [pageSize, setPageSize] = useState<SampleRootPageSize>(savedPreferences.pageSize)
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set())
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [sort, setSort] = useState<RegistrySort | null>(savedPreferences.sort)
  const [exporting, setExporting] = useState(false)
  const [customFilters, setCustomFilters] = useState<RegistryFieldFilters>(savedPreferences.customFilters)
  useEffect(() => {
    writeRegistryPreferences(organizationId, { filters, customFilters, sort, page, pageSize }, userId)
  }, [organizationId, userId, filters, customFilters, sort, page, pageSize])
  const config = useSampleSchema(organizationId)
  const canConfigure = useHasOrganizationGrant('constructor.schema', 'update', organizationId)
  const registryFields = useMemo(() => orderedRegistryFields(config.fields.filter(field => !field.archived), config.columnOrder), [config])
  const data = query.currentData
  const directoryRevision = useSampleDirectoryLabels(organizationId, registryFields)
  const sampleTypeDirectory = useGetDirectoryQuery({ organizationId, directoryId: sampleTypeDirectoryId(organizationId) }, { refetchOnMountOrArgChange: true })
  const sampleStageDirectory = useGetDirectoryQuery({ organizationId, directoryId: sampleStageDirectoryId(organizationId) }, { refetchOnMountOrArgChange: true })
  const sampleInspectionDirectory = useGetDirectoryQuery({ organizationId, directoryId: sampleInspectionDirectoryId(organizationId) }, { refetchOnMountOrArgChange: true })
  const sampleTypeDirectoryData = allowedDirectoryQueryData(sampleTypeDirectory, { organizationId, directoryId: sampleTypeDirectoryId(organizationId) })
  const sampleStageDirectoryData = allowedDirectoryQueryData(sampleStageDirectory, { organizationId, directoryId: sampleStageDirectoryId(organizationId) })
  const sampleInspectionDirectoryData = allowedDirectoryQueryData(sampleInspectionDirectory, { organizationId, directoryId: sampleInspectionDirectoryId(organizationId) })
  const samples = useMemo(() => (data?.samples ?? []).filter((item) => !item.deletedAt), [data, directoryRevision])
  const filterableFields = useMemo(() => registryFields.filter(field => field.filterable && !['sampleType', 'stage', 'inspection'].includes(field.id)), [registryFields])
  const filteredSamples = useMemo(
    () => samples.filter(sample => filterableFields.every(field => matchesRegistryFieldFilter(sample, field, customFilters[field.id]))),
    [customFilters, filterableFields, samples],
  )
  const sampleTypeLabel = useMemo(() => {
    const records = sampleTypeDirectoryData?.records ?? []
    return (sample: Sample) => {
      const stored = sampleTypeOf(sample)
      if (!stored || stored === 'Не указан') return 'Не указан'
      const record = records.find(row => `@directory:${row.id}` === stored || row.id === stored || row.label === stored)
      return record?.label ?? stored
    }
  }, [sampleTypeDirectoryData])
  const effectiveFilters = useMemo(() => {
    const rawType = registryFields.some(field => field.id === 'sampleType' && field.filterable) ? filters.sampleType : ALL_SAMPLE_TYPES
    const rawStage = registryFields.some(field => field.id === 'stage' && field.filterable) ? filters.stage : ALL_SAMPLE_STAGES
    const rawInspection = registryFields.some(field => field.id === 'inspection' && field.filterable) ? filters.inspection : ALL_SAMPLE_INSPECTIONS
    return { ...filters,
      sampleType: resolveDirectoryFilterValue(rawType, sampleTypeDirectoryData?.records ?? []),
      stage: resolveDirectoryFilterValue(rawStage, sampleStageDirectoryData?.records ?? []),
      inspection: resolveDirectoryFilterValue(rawInspection, sampleInspectionDirectoryData?.records ?? []),
    }
  }, [filters, registryFields, sampleInspectionDirectoryData, sampleStageDirectoryData, sampleTypeDirectoryData])
  const stageKey = useMemo(() => {
    const records = sampleStageDirectoryData?.records ?? []
    return (sample: Sample) => canonicalDirectoryFacet(displaySampleStage(sampleStageStoredValue(sample) as Sample['stage'] | undefined) ?? 'Не указан', records)
  }, [sampleStageDirectoryData])
  const inspectionKey = useMemo(() => {
    const records = sampleInspectionDirectoryData?.records ?? []
    return (sample: Sample) => canonicalDirectoryFacet(sampleInspectionStoredValue(sample), records)
  }, [sampleInspectionDirectoryData])
  const view = useMemo(
    () => registryPage(filteredSamples, effectiveFilters, page, pageSize, expanded, collapsed, registryComparator(registryFields, sort, t), sample => sampleTypeLabel(sample), stageKey, inspectionKey),
    [collapsed, expanded, filteredSamples, effectiveFilters, inspectionKey, page, pageSize, registryFields, sampleTypeLabel, sort, stageKey, t],
  )
  const customFiltersActive = filterableFields.some(field => fieldFilterActive(customFilters[field.id]))
  const active = registryFiltersActive(effectiveFilters) || customFiltersActive
  const activeFilterCount = Number(effectiveFilters.sampleType !== ALL_SAMPLE_TYPES) + Number(effectiveFilters.stage !== ALL_SAMPLE_STAGES) + Number(effectiveFilters.inspection !== ALL_SAMPLE_INSPECTIONS) + filterableFields.filter(field => fieldFilterActive(customFilters[field.id])).length
  const openSample = (sampleId: string) => navigate(href(routes.samples.detail(sampleId), 'organization'))
  const hrefFor = (sampleId: string) => href(routes.samples.detail(sampleId), 'organization')

  function requestDelete(sample: Sample) {
    setDeleteError(null)
    setPendingDelete(sample)
  }

  async function confirmDelete() {
    if (!pendingDelete || deleteState.isLoading) return
    setDeleteError(null)
    try {
      await deleteSample({ organizationId, sampleId: pendingDelete.id }).unwrap()
      toast.success(t('samples.actions.deleted', { code: pendingDelete.code }))
      setPendingDelete(null)
    } catch (error) {
      const code = sampleFailureCode(error)
      if (code === 'has_children') setDeleteError(t('samples.actions.delete-has-children'))
      else if (code === 'forbidden') setDeleteError(t('samples.actions.delete-forbidden'))
      else if (code === 'not_found') setDeleteError(t('samples.actions.delete-missing'))
      else setDeleteError(t('samples.actions.delete-error'))
    }
  }

  function updateFilters(patch: Partial<RegistryFilters>) {
    setFilters((current) => ({ ...current, ...patch }))
    setPage(1)
    setExpanded(new Set())
    setCollapsed(new Set())
  }

  function resetFilters() {
    setFilters(emptyRegistryFilters())
    setCustomFilters({})
    setPage(1)
    setExpanded(new Set())
    setCollapsed(new Set())
  }

  function updateCustomFilter(fieldId: string, value: RegistryFieldFilter) {
    setCustomFilters(current => ({ ...current, [fieldId]: value }))
    setPage(1)
    setExpanded(new Set())
    setCollapsed(new Set())
  }

  function updateSort(fieldId: string) {
    setPage(1)
    setSort((current) => current?.fieldId === fieldId
      ? { fieldId, direction: current.direction === 'asc' ? 'desc' : 'asc' }
      : { fieldId, direction: 'asc' })
  }

  function toggleTree(sampleId: string, isOpen: boolean) {
    setExpanded((previous) => {
      const next = new Set(previous)
      if (isOpen) next.delete(sampleId)
      else next.add(sampleId)
      return next
    })
    setCollapsed((previous) => {
      const next = new Set(previous)
      if (isOpen) next.add(sampleId)
      else next.delete(sampleId)
      return next
    })
  }

  const status = sampleQueryStatus(query.error)
  if (status === 403) {
    return (
      <WorkPage width="form">
        <h1 className="text-lg font-semibold">{t('samples.forbidden-title')}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{t('samples.forbidden')}</p>
      </WorkPage>
    )
  }
  if (query.isError && !data) {
    return (
      <WorkPage>
        <h1 className="sr-only">{t('samples.page-title')}</h1>
        <PageState
          kind="error"
          description={t('samples.load-error')}
          action={<Button type="button" variant="outline" onClick={() => void query.refetch()}>{t('samples.retry')}</Button>}
        />
      </WorkPage>
    )
  }
  if (!data) {
    return (
      <WorkPage>
        <h1 className="sr-only">{t('samples.page-title')}</h1>
        <PageState kind="loading" description={t('samples.loading')} />
      </WorkPage>
    )
  }

  const typeFilterIds = [...new Set([
    ...directoryFilterRecordIds(sampleTypeDirectoryData?.records ?? []),
    ...samples.map(sample => sample.sampleType).filter((value): value is string => Boolean(value)),
  ])]
  const stageFilterIds = directoryFilterRecordIds(sampleStageDirectoryData?.records ?? [])
  const inspectionFilterIds = directoryFilterRecordIds(sampleInspectionDirectoryData?.records ?? [])
  const typeOptions = facetOptions(view.counts.sampleType, typeFilterValues(typeFilterIds)).map((option) => ({
    ...option,
    label: option.value === ALL_SAMPLE_TYPES ? t('samples.filter.all') : messageLabel(t, sampleTypeMessageKey(displaySampleDirectoryValue(sampleTypeDirectoryId(organizationId), option.value)), displaySampleDirectoryValue(sampleTypeDirectoryId(organizationId), option.value)),
  }))
  const stageOptions = facetOptions(view.counts.stage, stageFilterValues(samples, stageFilterIds, sampleStageDirectoryData?.records ?? [])).map((option) => ({
    ...option,
    label: stageOptionLabel(t, option.value, sampleStageDirectoryId(organizationId)),
  }))
  const inspectionOptions = facetOptions(view.counts.inspection, inspectionFilterValues(inspectionFilterIds, samples, sampleInspectionDirectoryData?.records ?? [])).map((option) => ({
    ...option,
    label: inspectionOptionLabel(t, option.value, sampleInspectionDirectoryId(organizationId)),
  }))

  async function exportRegistry(format: 'csv' | 'xlsx') {
    setExporting(true)
    try {
      const rows = registryExportRows(view.allRows.map(row => row.sample), registryFields, t)
      const blob = format === 'xlsx' ? await registryXlsx(rows) : new Blob([registryCsv(rows)], { type: 'text/csv;charset=utf-8' })
      downloadRegistryFile(blob, format)
    } catch {
      toast.error('Не удалось выгрузить реестр. Попробуйте ещё раз.')
    } finally {
      setExporting(false)
    }
  }

  return (
    <WorkPage>
      <h1 className="sr-only">{t('samples.page-title')}</h1>
      <div className="flex flex-wrap justify-end gap-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="outline" disabled={exporting || !registryFields.some(field => field.visible)} title="Все строки таблицы со всех страниц с текущими фильтрами и сортировкой">
              <Download aria-hidden />
              {exporting ? 'Выгрузка…' : 'Выгрузить'}
              <ChevronDown aria-hidden className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => void exportRegistry('csv')}>CSV</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => void exportRegistry('xlsx')}>Excel (XLSX)</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button type="button" variant="outline" disabled={!canConfigure} onClick={() => {
          const settingsHref = href(routes.samples.settings(), 'organization')
          navigate(`${settingsHref}${settingsHref.includes('?') ? '&' : '?'}section=view`)
        }}>
          <Settings2 aria-hidden />
          {t('samples.settings.open')}
        </Button>
        {canCreate ? (
          <Button type="button" onClick={onRegister}>
            <Plus aria-hidden />
            {t('samples.register')}
          </Button>
        ) : null}
      </div>
      <Card className="min-w-0 overflow-hidden shadow-sm">
        <div className="space-y-4 border-b border-border p-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-48 flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" aria-hidden />
              <Input className="bg-card pl-9" aria-label={t('samples.search-label')} placeholder={t('samples.search')} value={filters.search} onChange={event => updateFilters({ search: event.target.value })} />
            </div>
            <Button type="button" variant={filtersOpen ? 'secondary' : 'outline'} aria-expanded={filtersOpen} aria-controls="sample-registry-filters" onClick={() => setFiltersOpen(open => !open)}><Filter aria-hidden />Фильтры{activeFilterCount ? <span className="rounded bg-primary/10 px-1.5 text-xs tabular-nums">{activeFilterCount}</span> : null}<ChevronDown aria-hidden className={filtersOpen ? 'h-4 w-4 rotate-180' : 'h-4 w-4'} /></Button>
            {active ? <Button type="button" variant="ghost" size="sm" onClick={resetFilters}><X aria-hidden />{t('samples.reset')}</Button> : null}
          </div>
          {filtersOpen ? <section id="sample-registry-filters" aria-label="Фильтры реестра проб" className="grid items-start gap-4 rounded-lg border border-border bg-muted/10 p-4 sm:grid-cols-2 xl:grid-cols-3">
            {registryFields.some(field => field.id === 'sampleType' && field.filterable) ? <CountedFilter label={t('samples.filter.type')} value={filters.sampleType} options={typeOptions} onChange={value => updateFilters({ sampleType: value })} /> : null}
            {registryFields.some(field => field.id === 'stage' && field.filterable) ? <CountedFilter label={t('samples.filter.stage')} value={filters.stage} options={stageOptions} onChange={value => updateFilters({ stage: value })} /> : null}
            {registryFields.some(field => field.id === 'inspection' && field.filterable) ? <CountedFilter label={t('samples.filter.inspection')} value={filters.inspection} options={inspectionOptions} onChange={value => updateFilters({ inspection: value })} /> : null}
            {filterableFields.map(field => <RegistryFieldFilterInput key={field.id} field={field} value={customFilters[field.id]} organizationId={organizationId} samples={samples} onChange={value => updateCustomFilter(field.id, value)} />)}
          </section> : null}
        </div>
        {view.filteredCount === 0 ? (
          <div className="p-4">
            <PageState
              kind="empty"
              title={active ? t('samples.empty-filter-title') : t('samples.empty-title')}
              description={active ? t('samples.empty-filter') : t('samples.empty')}
              action={active ? <Button type="button" variant="outline" size="sm" onClick={resetFilters}>{t('samples.reset')}</Button> : undefined}
            />
          </div>
        ) : (
          <SampleTable rows={view.rows} samples={samples} registryFields={registryFields} sort={sort} onSortChange={updateSort} hrefFor={hrefFor} onOpen={openSample} onToggle={toggleTree} canUpdate={canUpdate} onEdit={openSample} onDelete={requestDelete} />
        )}
        {view.rootCount > 0 ? (
          <div className="flex flex-col gap-3 border-t border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <span id="samples-page-size-label">{t('samples.page-size')}</span>
              <Select
                value={String(pageSize)}
                onValueChange={(value) => {
                  const next = Number(value)
                  if (!isSampleRootPageSize(next)) return
                  setPageSize(next)
                  setPage(1)
                }}
              >
                <SelectTrigger className="h-8 w-[4.5rem]" aria-labelledby="samples-page-size-label">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SAMPLE_ROOT_PAGE_SIZES.map((size) => <SelectItem key={size} value={String(size)}>{size}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" size="sm" disabled={view.page <= 1} aria-label={t('samples.previous')} onClick={() => setPage(view.page - 1)}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="text-sm tabular-nums text-muted-foreground">{t('samples.page-status', { page: view.page, pages: view.pages })}</span>
              <Button type="button" variant="outline" size="sm" disabled={view.page >= view.pages} aria-label={t('samples.next')} onClick={() => setPage(view.page + 1)}>
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        ) : null}
      </Card>
      <AlertDialog open={pendingDelete != null} onOpenChange={(open) => {
        if (!open && !deleteState.isLoading) {
          setPendingDelete(null)
          setDeleteError(null)
        }
      }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('samples.actions.delete-title')}</AlertDialogTitle>
            <AlertDialogDescription>{t('samples.actions.delete-lead', { code: pendingDelete?.code ?? '' })}</AlertDialogDescription>
          </AlertDialogHeader>
          {deleteError ? <p className="text-sm text-destructive" role="alert">{deleteError}</p> : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteState.isLoading}>{t('samples.actions.cancel')}</AlertDialogCancel>
            <Button type="button" variant="destructive" disabled={deleteState.isLoading} onClick={() => void confirmDelete()}>
              {deleteState.isLoading ? t('samples.actions.deleting') : t('samples.actions.delete-confirm')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </WorkPage>
  )
}

function CountedFilter({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: { value: string; label: string; count: number }[]
  onChange: (value: string) => void
}) {
  const id = useId()
  const { t } = useTranslation()
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={id} className="text-xs font-normal text-muted-foreground">{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="w-full bg-card">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem
              key={option.value}
              value={option.value}
              className="pr-2 data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground focus:data-[state=checked]:bg-primary focus:data-[state=checked]:text-primary-foreground [&>span:first-child]:hidden"
            >
              {t('samples.filter-counted', { label: option.label, total: option.count })}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

function messageLabel(t: (key: string) => string, key: string | null | undefined, fallback: string): string {
  return key ? t(key) : fallback
}

function directoryFacetLabel(directoryId: string, value: string): string {
  return displaySampleDirectoryValue(directoryId, value)
}

function stageOptionLabel(t: (key: string, options?: { label: string }) => string, value: string, directoryId: string): string {
  if (value === ALL_SAMPLE_STAGES) return t('samples.filter.all')
  const displayed = value.startsWith('@directory:') ? directoryFacetLabel(directoryId, value) : value
  const key = SAMPLE_STAGE_MESSAGE_KEY[displayed]
  const label = key ? t(key) : displayed
  if (displayed === 'Не указан' || (SAMPLE_STAGES as readonly string[]).includes(displayed) || value.startsWith('@directory:')) return label
  return t('samples.stage.legacy', { label })
}

function inspectionOptionLabel(t: (key: string) => string, value: string, directoryId: string): string {
  if (value === ALL_SAMPLE_INSPECTIONS) return t('samples.filter.all')
  const displayed = value.startsWith('@directory:') ? directoryFacetLabel(directoryId, value) : value
  return messageLabel(t, SAMPLE_INSPECTION_MESSAGE_KEY[displayed], displayed)
}
