import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useDispatch } from 'react-redux'
import { toast } from 'sonner'
import type { AppDispatch } from '../../../../app/store/store'
import { adminApi } from '../../../../entities/admin/model/adminSlice'
import {
  SAMPLE_BATCH_COLUMNS,
  constructorFillFields,
  countKnownMarkings,
  parseSampleBatchCsv,
  sampleBatchImportFields,
  useCreateSampleBatchMutation,
  useGetSamplesQuery,
  validateSampleBatchRows,
  type RegisterSampleInput,
  type SampleBatchContext,
  type SampleBatchInputRow,
  type SampleBatchResult,
} from '../../../../entities/sample'
import { personnelApi, type DirectoryDetailResponse } from '../../../../entities/personnel/model/personnelApi'
import { Button } from '../../../../shared/ui/button'
import { DirectoryRecordSelect } from '../../../../shared/ui/directory-record-select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../../../shared/ui/table'
import { downloadSampleBatchTemplate, parseSampleBatchFile } from '../model/batch-file'
import { useSampleDirectoryLabels } from '../model/useSampleDirectoryLabels'
import { useSampleSchema } from '../model/useSampleSchema'
import { SampleBatchConstructorChain } from './SampleBatchConstructorChain'

function directoryIdsOf(configFields: { directoryId?: string }[]): string[] {
  return [...new Set(configFields.flatMap((field) => field.directoryId ? [field.directoryId] : []))]
}

export function SampleBatchImport({
  organizationId,
  onDirty,
  onBack,
  onCancel,
  onFinish,
}: {
  organizationId: number
  onDirty: (dirty: boolean) => void
  onBack: () => void
  onCancel: () => void
  onFinish: () => void
}) {
  const { t } = useTranslation()
  const dispatch = useDispatch<AppDispatch>()
  const config = useSampleSchema(organizationId)
  useSampleDirectoryLabels(organizationId, config.fields)
  const samplesQuery = useGetSamplesQuery({ organizationId }, { refetchOnMountOrArgChange: true })
  const [createBatch, batchState] = useCreateSampleBatchMutation()
  const input = useRef<HTMLInputElement>(null)
  const [fileName, setFileName] = useState('')
  const [inputRows, setInputRows] = useState<SampleBatchInputRow[] | null>(null)
  const [choices, setChoices] = useState<Record<number, Record<string, string>>>({})
  const [fileError, setFileError] = useState('')
  const [submitError, setSubmitError] = useState('')
  const [submitRows, setSubmitRows] = useState<Array<{ line: number; errors: string[] }>>([])
  const [origin, setOrigin] = useState<RegisterSampleInput['constructorOrigin']>()
  const [originProblem, setOriginProblem] = useState('')
  const fillRequired = constructorFillFields(config).length > 0
  const directoryKey = directoryIdsOf(config.fields).join('|')
  const directoryIds = useMemo(() => directoryKey ? directoryKey.split('|') : [], [directoryKey])
  const [directoryData, setDirectoryData] = useState<Record<string, DirectoryDetailResponse>>({})
  useEffect(() => {
    if (!directoryIds.length) return
    let active = true
    const requests = directoryIds.map((directoryId) => dispatch(personnelApi.endpoints.getDirectory.initiate({ organizationId, directoryId }, { forceRefetch: true })))
    void Promise.allSettled(requests.map((request) => request.unwrap())).then((results) => {
      if (!active) return
      const next: Record<string, DirectoryDetailResponse> = {}
      results.forEach((result, index) => {
        if (result.status === 'fulfilled') next[directoryIds[index]] = result.value
      })
      setDirectoryData(next)
    })
    return () => { active = false; requests.forEach((request) => request.unsubscribe()) }
  }, [dispatch, directoryIds, organizationId])
  const context: SampleBatchContext = useMemo(() => ({
    config,
    directories: Object.fromEntries(directoryIds.map((directoryId) => {
      const data = directoryData[directoryId]
      return [directoryId, (data?.records ?? []).map((record) => ({ id: record.id, label: record.label, archived: record.archived || data?.directory.archived }))]
    })),
  }), [config, directoryData, directoryIds])
  const samples = useMemo(() => samplesQuery.currentData?.samples ?? [], [samplesQuery.currentData?.samples])
  const preview: SampleBatchResult | null = useMemo(() => {
    if (!inputRows) return null
    const applied = inputRows.map((row, index) => {
      if (index === 0) return row
      const selected = choices[row.line]
      if (!selected) return row
      const header = inputRows[0]?.cells ?? []
      const cells = [...row.cells]
      for (const [key, value] of Object.entries(selected)) {
        const label = SAMPLE_BATCH_COLUMNS.find(([column]) => column === key)?.[1]
          ?? sampleBatchImportFields(config).find((field) => field.id === key)?.label
          ?? config.fields.find((field) => field.id === (key === 'kind' ? 'sampleType' : key))?.label
        const column = header.findIndex((item) => item === label || item === key)
        if (column >= 0) cells[column] = value
      }
      return { ...row, cells }
    })
    return validateSampleBatchRows(applied, samples, organizationId, context)
  }, [choices, config, context, inputRows, organizationId, samples])
  const dirty = Boolean(fileName || inputRows)
  useEffect(() => { onDirty(dirty) }, [dirty, onDirty])
  const rowErrors = preview?.rows.filter((row) => row.errors.length) ?? []
  const ready = Boolean(preview && !preview.error && preview.rows.length && !rowErrors.length && (!fillRequired || origin) && !batchState.isLoading)
  const known = preview ? countKnownMarkings(preview.rows, samples, organizationId) : 0

  const onOrigin = useCallback((next: RegisterSampleInput['constructorOrigin'] | undefined, problem?: string) => {
    setOrigin(next)
    setOriginProblem(problem ?? '')
  }, [])

  async function choose(file: File | undefined) {
    setFileError('')
    setSubmitError('')
    setSubmitRows([])
    setChoices({})
    if (!file) return
    const parsed = await parseSampleBatchFile(file, samples, organizationId, context)
    setFileName(file.name)
    if (parsed.error) {
      setInputRows(null)
      setFileError(parsed.error)
      return
    }
    setInputRows(parsed.inputRows ?? parseSampleBatchCsv(parsed.csv ?? ''))
  }

  function csvFromPreview(): string {
    if (!inputRows) return ''
    const header = inputRows[0]?.cells ?? []
    const escape = (value: string) => `"${value.replaceAll('"', '""')}"`
    const lines = [header, ...preview!.rows.map((row) => header.map((label) => {
      const column = SAMPLE_BATCH_COLUMNS.find(([, item]) => item === label)
      if (column) return row.fields[column[0]] ?? ''
      const extra = sampleBatchImportFields(config).find((field) => field.label === label || field.id === label)
      if (extra) return row.fields[extra.id] ?? ''
      const system = config.fields.find((field) => field.label === label)
      if (system?.id === 'sampleType') return row.fields.kind
      if (system?.id === 'externalCode') return row.fields.code
      return row.fields[system?.id ?? ''] ?? ''
    }))]
    return `\uFEFF${lines.map((line) => line.map(escape).join(';')).join('\r\n')}`
  }

  async function confirm() {
    if (!ready || !preview) return
    setSubmitError('')
    setSubmitRows([])
    try {
      const saved = await createBatch({
        organizationId,
        csv: csvFromPreview(),
        ...(fillRequired && origin ? { constructorOrigin: origin } : {}),
      }).unwrap()
      if (origin) dispatch(adminApi.util.invalidateTags(['ConstructorRecords']))
      toast.success(t('samples.registration.import.saved', { count: saved.samples.length }))
      onFinish()
    } catch (caught) {
      const data = (caught as { data?: { detail?: string; rows?: Array<{ line: number; errors: string[] }>; code?: string } }).data
      setSubmitRows(data?.rows ?? [])
      setSubmitError(data?.detail || t('samples.registration.import.save-error'))
    }
  }

  const directoryLabel = (value: string) => {
    const directoryId = config.fields.find((field) => field.id === 'sampleType')?.directoryId
    const recordId = value.startsWith('@directory:') ? value.slice('@directory:'.length) : value
    return context.directories?.[directoryId ?? '']?.find((item) => item.id === recordId)?.label ?? value
  }
  const directoryFields = [
    { key: 'kind', label: t('samples.registration.fields.type'), directoryId: config.fields.find((field) => field.id === 'sampleType')?.directoryId },
    ...sampleBatchImportFields(config).filter((field) => field.directoryId).map((field) => ({ key: field.id, label: field.label, directoryId: field.directoryId })),
  ].filter((field) => field.directoryId)

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
        <p className="text-sm text-muted-foreground">{t('samples.registration.import.lead')}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => void downloadSampleBatchTemplate(config, 'csv')}>{t('samples.registration.import.template-csv')}</Button>
          <Button type="button" variant="outline" onClick={() => void downloadSampleBatchTemplate(config, 'xlsx')}>{t('samples.registration.import.template-xlsx')}</Button>
          <Button type="button" onClick={() => input.current?.click()}>{t('samples.registration.import.choose-file')}</Button>
          <input
            ref={input}
            className="sr-only"
            type="file"
            accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            aria-label={t('samples.registration.import.choose-file')}
            onChange={(event) => { void choose(event.target.files?.[0]); event.target.value = '' }}
          />
        </div>
        {fileName ? <p className="text-sm">{fileName}</p> : null}
        {fileError ? <p role="alert" className="text-sm text-destructive">{fileError}</p> : null}
        {preview?.error ? <p role="alert" className="text-sm text-destructive">{preview.error}</p> : null}
        {known ? <p className="text-sm text-muted-foreground">{t('samples.registration.import.known-markings', { count: known })}</p> : null}
        {fillRequired ? <SampleBatchConstructorChain organizationId={organizationId} config={config} disabled={batchState.isLoading} onOrigin={onOrigin} /> : (
          <p className="text-sm text-muted-foreground">{t('samples.registration.import.no-constructor')}</p>
        )}
        {fillRequired && originProblem ? <p role="status" className="text-sm text-muted-foreground">{originProblem}</p> : null}
        {preview && !preview.error ? (
          <div className="space-y-3">
            <p className="text-sm font-medium">{t('samples.registration.import.preview', { count: preview.rows.length })}</p>
            {directoryFields.map((field) => {
              const ambiguous = preview.rows.filter((row) => row.errors.some((error) => error.includes('неоднозначна')) && (row.fields[field.key] || row.fields.kind))
              if (!ambiguous.length || !field.directoryId) return null
              const records = context.directories?.[field.directoryId] ?? []
              return (
                <div key={field.key} className="space-y-2 rounded-md border border-border p-3">
                  <p className="text-sm font-medium">{t('samples.registration.import.choose-id', { name: field.label })}</p>
                  {ambiguous.map((row) => (
                    <div key={`${field.key}-${row.line}`} className="grid gap-1.5" data-field={`batch-${row.line}-${field.key}`}>
                      <DirectoryRecordSelect
                        label={t('samples.registration.import.row-id', { line: row.line, name: field.label })}
                        emptyLabel={t('samples.registration.import.choose-record')}
                        value={choices[row.line]?.[field.key] ?? ''}
                        items={records.filter((item) => !item.archived).map((item) => ({ id: `@directory:${item.id}`, label: `${item.label} · ${item.id}` }))}
                        onChange={(value) => setChoices((current) => ({ ...current, [row.line]: { ...current[row.line], [field.key]: value } }))}
                      />
                    </div>
                  ))}
                </div>
              )
            })}
            <Table wrapperClassName="max-h-72 rounded-md border border-border">
              <TableHeader>
                <TableRow>
                  <TableHead>{t('samples.registration.import.line')}</TableHead>
                  <TableHead>{t('samples.registration.fields.external')}</TableHead>
                  <TableHead>{t('samples.registration.fields.type')}</TableHead>
                  <TableHead>{t('samples.registration.import.parent')}</TableHead>
                  <TableHead>{t('samples.registration.import.errors')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {preview.rows.map((row) => (
                  <TableRow key={row.line}>
                    <TableCell>{row.line}</TableCell>
                    <TableCell>{row.fields.code || t('samples.dash')}</TableCell>
                    <TableCell>{directoryLabel(row.fields.kind) || t('samples.dash')}</TableCell>
                    <TableCell>{row.fields.parentCode || t('samples.dash')}</TableCell>
                    <TableCell className={row.errors.length ? 'text-destructive' : 'text-muted-foreground'}>
                      {row.errors.join(' ') || t('samples.registration.import.row-ok')}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : null}
        {submitError ? <p role="alert" className="text-sm text-destructive">{submitError}</p> : null}
        {submitRows.length ? (
          <ul className="space-y-1 text-sm text-destructive">
            {submitRows.map((row) => <li key={row.line}>{t('samples.registration.import.row-error', { line: row.line, detail: row.errors.join(' ') })}</li>)}
          </ul>
        ) : null}
      </div>
      <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-border px-6 py-4">
        <Button type="button" variant="outline" onClick={onBack}>{t('samples.registration.back-choice')}</Button>
        <Button type="button" variant="outline" onClick={onCancel}>{t('samples.registration.cancel')}</Button>
        <Button type="button" disabled={!ready} onClick={() => void confirm()}>{batchState.isLoading ? t('samples.registration.saving') : t('samples.registration.import.confirm')}</Button>
      </div>
    </div>
  )
}
