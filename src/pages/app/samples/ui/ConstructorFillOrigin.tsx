import { useEffect, useMemo, useState } from 'react'
import { useDispatch } from 'react-redux'
import { useTranslation } from 'react-i18next'
import type { AppDispatch } from '../../../../app/store/store'
import { adminApi, useGetAdminPanelGroupsQuery, useGetAdminPanelNodesQuery } from '../../../../entities/admin/model/adminSlice'
import type { AdminPanelGroup } from '../../../../entities/admin/model/types'
import {
  assignConstructorFillRecord,
  constructorFillCompatibleRecords,
  constructorFillDraftIds,
  constructorFillFields,
  constructorFillMissing,
  constructorFillReplaceChoice,
  constructorFillSlotLabel,
  constructorFillSlots,
  constructorFillSuggestMatches,
  type ConstructorFillState,
  type ConstructorReadSchema,
} from '../../../../entities/sample'
import type { ConstructorSyncRecord } from '../../../../entities/sample/model/constructor-sync'
import { useGetDirectoryQuery } from '../../../../entities/personnel/model/personnelApi'
import { useHasOrganizationGrant } from '../../../../features/org-project-selector/model/useWorkspaceSection'
import { Button } from '../../../../shared/ui/button'
import { Input } from '../../../../shared/ui/input'
import { Label } from '../../../../shared/ui/label'
import { RadioGroup, RadioGroupItem } from '../../../../shared/ui/radio-group'
import type { SampleRegistryConfig } from '../model/registry-config'
import { SampleSelect } from './SampleSelect'
import { SampleDateField } from './SampleDateField'

type Props = {
  organizationId: number
  config: SampleRegistryConfig
  disabled: boolean
  state: ConstructorFillState
  onChange: (state: ConstructorFillState) => void
}

export function ConstructorFillOrigin({ organizationId, config, disabled, state, onChange }: Props) {
  const { t } = useTranslation()
  const dispatch = useDispatch<AppDispatch>()
  const nodes = useGetAdminPanelNodesQuery({ organizationId })
  const fields = useGetAdminPanelGroupsQuery({ organizationId })
  const canCreate = useHasOrganizationGrant('constructor.records', 'create', organizationId)
  const schema: ConstructorReadSchema = useMemo(() => ({ nodes: nodes.data ?? [], fields: fields.data ?? [] }), [nodes.data, fields.data])
  const slots = useMemo(() => constructorFillSlots(schema, config), [schema, config])
  const drafts = useMemo(() => constructorFillDraftIds(slots), [slots])
  const [records, setRecords] = useState<Record<number, ConstructorSyncRecord[]>>({})
  const [loadError, setLoadError] = useState(false)
  const fill = constructorFillFields(config)

  useEffect(() => {
    if (!nodes.data || !fill.length) return
    let active = true
    const nodeIds = [...new Set(slots.map(slot => slot.nodeId))]
    const requests = nodeIds.map(nodeId => dispatch(adminApi.endpoints.listConstructorRecordOptions.initiate({ organizationId, nodeId }, { forceRefetch: true })))
    void Promise.all(requests.map(async (request, index) => [nodeIds[index], await request.unwrap()] as const))
      .then(entries => { if (active) { setRecords(Object.fromEntries(entries)); setLoadError(false) } })
      .catch(() => { if (active) setLoadError(true) })
    return () => { active = false; requests.forEach(request => request.unsubscribe()) }
  }, [dispatch, fill.length, nodes.data, organizationId, slots])

  if (!fill.length) return null
  if (nodes.isError || fields.isError || loadError) return <p role="alert" className="text-sm text-destructive">{t('samples.constructor-fill.load-error')}</p>
  if (!nodes.data || !fields.data) return <p role="status" className="text-sm text-muted-foreground">{t('samples.constructor-fill.loading')}</p>
  if (!slots.length) return <p role="alert" className="text-sm text-destructive">{t('samples.constructor-fill.invalid-path')}</p>

  const missing = constructorFillMissing(schema, slots, state)
  return <div className="space-y-3 rounded-lg border border-border bg-card p-4">
    <div>
      <h2 className="text-base font-semibold">{t('samples.constructor-fill.title')}</h2>
      <p className="text-sm text-muted-foreground">{t('samples.constructor-fill.lead')}</p>
    </div>
    {!canCreate && <p role="status" className="text-sm text-muted-foreground">{t('samples.constructor-fill.no-create')}</p>}
    {slots.map((slot, index) => {
      const choice = state[slot.key] ?? { mode: slot.depth === 0 ? 'create' : 'existing', values: {} }
      const parentReady = slot.links.every(link => state[link.targetKey]?.recordId != null)
      const compatible = constructorFillCompatibleRecords(slot, records[slot.nodeId] ?? [], state)
      const matches = constructorFillSuggestMatches(slot, records[slot.nodeId] ?? [], state)
      const locked = disabled || (!parentReady && slot.depth > 0)
      const schemaFields = schema.fields.filter(field => field.group === slot.nodeId && (field.structure_element || null) === slot.tabId)
      return <fieldset key={slot.key} className="space-y-3 rounded-md border border-border p-3" disabled={locked}>
        <legend className="px-1 text-sm font-semibold">{index + 1}. {constructorFillSlotLabel(schema, slot)}</legend>
        {slot.depth > 0 && <RadioGroup className="flex flex-wrap gap-4" value={choice.mode} onValueChange={mode => {
          if (mode === 'create' && !canCreate) return
          onChange(constructorFillReplaceChoice(slots, state, slot.key, mode === 'create' ? { mode: 'create', recordId: drafts[slot.key], values: choice.values } : { mode: 'existing', values: {} }, records))
        }}>
          <label className="flex items-center gap-2 text-sm"><RadioGroupItem value="existing" id={slot.key + '-existing'} />{t('samples.constructor-fill.existing')}</label>
          <label className="flex items-center gap-2 text-sm"><RadioGroupItem value="create" id={slot.key + '-create'} disabled={!canCreate} />{t('samples.constructor-fill.create')}</label>
        </RadioGroup>}
        {slot.depth > 0 && choice.mode === 'existing' ? <label className="grid gap-1.5 text-sm font-medium">{t('samples.constructor-fill.choose-record')}
          <SampleSelect aria-label={t('samples.constructor-fill.choose-record')} value={choice.recordId != null ? String(choice.recordId) : ''} disabled={locked} emptyLabel={parentReady ? t('samples.constructor-fill.choose-record') : t('samples.constructor-fill.need-parent')} options={compatible.map(row => ({ value: String(row.id), label: row.label || '#' + row.id }))} onChange={id => onChange(assignConstructorFillRecord(slots, state, slot.key, id ? Number(id) : undefined, records))} />
        </label> : <div className="grid gap-3 sm:grid-cols-2">
          {slot.extraFieldIds.map(id => {
            const field = schemaFields.find(item => item.id === id)
            const inputId = 'constructor-fill-' + slot.key + '-' + id
            const value = choice.values[String(id)] ?? ''
            const write = (next: string) => onChange(constructorFillReplaceChoice(slots, state, slot.key, { ...choice, mode: 'create', recordId: choice.recordId ?? drafts[slot.key], values: { ...choice.values, [String(id)]: next } }, records))
            return <FillExtraField key={id} organizationId={organizationId} field={field} inputId={inputId} value={value} disabled={locked} requiredLabel={t('samples.required')} onChange={write} />
          })}
          {slot.attributes.length > 0 && <p className="text-sm text-muted-foreground">{t('samples.constructor-fill.fields-in-card')}</p>}
          {!slot.attributes.length && !slot.extraFieldIds.length && slot.depth === 0 && <p className="text-sm text-muted-foreground">{t('samples.constructor-fill.root-auto')}</p>}
        </div>}
        {matches.length > 0 && <div className="rounded-md border border-border bg-muted/30 p-3 text-sm">
          <p>{t('samples.constructor-fill.match-found')}</p>
          <div className="mt-2 flex flex-wrap gap-2">{matches.map(row => <Button key={row.id} type="button" size="sm" variant="outline" onClick={() => onChange(assignConstructorFillRecord(slots, state, slot.key, row.id, records))}>{row.label || '#' + row.id}</Button>)}</div>
        </div>}
      </fieldset>
    })}
    {missing && <p role="status" className="text-sm text-muted-foreground">{t('samples.constructor-fill.incomplete')}</p>}
  </div>
}

function FillExtraField({ organizationId, field, inputId, value, disabled, requiredLabel, onChange }: { organizationId: number; field?: AdminPanelGroup; inputId: string; value: string; disabled: boolean; requiredLabel: string; onChange: (value: string) => void }) {
  const directoryId = field?.directory_id ?? field?.demo_directory_id ?? ''
  const directory = useGetDirectoryQuery({ organizationId, directoryId }, { skip: !directoryId })
  const choices = field?.dropdown_choices ?? []
  const label = field?.name_ru || inputId
  return <div className="grid gap-1.5" data-field={inputId}>
    <Label htmlFor={inputId}>{label}<span className="ml-1 text-destructive" aria-hidden="true">*</span><span className="sr-only">{requiredLabel}</span></Label>
    {directoryId
      ? <SampleSelect id={inputId} value={value} disabled={disabled || directory.isLoading || directory.isError} emptyLabel="Выберите значение" options={(directory.data?.records ?? []).filter(row => !row.archived || '@directory:' + row.id === value).map(row => ({ value: '@directory:' + row.id, label: row.label, disabled: row.archived }))} onChange={onChange} />
      : field?.type === 'dropdown' || choices.length
        ? <SampleSelect id={inputId} value={value} disabled={disabled} emptyLabel="Выберите значение" options={choices.map(choice => ({ value: choice, label: choice }))} onChange={onChange} />
        : field?.type === 'date'
          ? <SampleDateField id={inputId} value={value} disabled={disabled} onChange={onChange} />
          : <Input id={inputId} value={value} disabled={disabled} type={field?.type === 'integer' || field?.type === 'decimal' ? 'number' : 'text'} onChange={event => onChange(event.target.value)} />}
  </div>
}
