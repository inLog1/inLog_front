import { useEffect, useMemo, useState } from 'react'
import { useDispatch } from 'react-redux'
import { useTranslation } from 'react-i18next'
import type { AppDispatch } from '../../../../app/store/store'
import { adminApi, useGetAdminPanelGroupsQuery, useGetAdminPanelNodesQuery } from '../../../../entities/admin/model/adminSlice'
import {
  assignConstructorFillRecord,
  buildBatchConstructorFillOrigin,
  constructorFillCompatibleRecords,
  constructorFillRootProblem,
  constructorFillSlotLabel,
  constructorFillSlots,
  emptyConstructorFillState,
  type ConstructorFillState,
  type ConstructorReadSchema,
  type RegisterSampleInput,
} from '../../../../entities/sample'
import type { ConstructorSyncRecord } from '../../../../entities/sample/model/constructor-sync'
import { useHasOrganizationGrant } from '../../../../features/org-project-selector/model/useWorkspaceSection'
import type { SampleRegistryConfig } from '../model/registry-config'
import { SampleSelect } from './SampleSelect'

export function SampleBatchConstructorChain({
  organizationId,
  config,
  disabled,
  onOrigin,
}: {
  organizationId: number
  config: SampleRegistryConfig
  disabled: boolean
  onOrigin: (origin: RegisterSampleInput['constructorOrigin'] | undefined, problem?: string) => void
}) {
  const { t } = useTranslation()
  const dispatch = useDispatch<AppDispatch>()
  const nodes = useGetAdminPanelNodesQuery({ organizationId })
  const fields = useGetAdminPanelGroupsQuery({ organizationId })
  const canCreate = useHasOrganizationGrant('constructor.records', 'create', organizationId)
  const schema: ConstructorReadSchema = useMemo(() => ({ nodes: nodes.data ?? [], fields: fields.data ?? [] }), [nodes.data, fields.data])
  const slots = useMemo(() => constructorFillSlots(schema, config), [schema, config])
  const [selected, setSelected] = useState<ConstructorFillState>({})
  const fillState = useMemo(() => ({ ...emptyConstructorFillState(slots, { canCreate: false }), ...selected }), [selected, slots])
  const [records, setRecords] = useState<Record<number, ConstructorSyncRecord[]>>({})
  const [loadError, setLoadError] = useState(false)

  useEffect(() => {
    if (!nodes.data || !slots.length) return
    let active = true
    const nodeIds = [...new Set(slots.map((slot) => slot.nodeId))]
    const requests = nodeIds.map((nodeId) => dispatch(adminApi.endpoints.listConstructorRecordOptions.initiate({ organizationId, nodeId }, { forceRefetch: true })))
    void Promise.all(requests.map(async (request, index) => [nodeIds[index], await request.unwrap()] as const))
      .then((entries) => { if (active) { setRecords(Object.fromEntries(entries)); setLoadError(false) } })
      .catch(() => { if (active) setLoadError(true) })
    return () => { active = false; requests.forEach((request) => request.unsubscribe()) }
  }, [dispatch, nodes.data, organizationId, slots])

  useEffect(() => {
    if (!slots.length) {
      onOrigin(undefined, t('samples.registration.import.constructor-missing'))
      return
    }
    if (!canCreate) {
      onOrigin(undefined, t('samples.registration.import.constructor-rights'))
      return
    }
    if (slots.some((slot) => slot.depth > 0 && fillState[slot.key]?.recordId == null)) {
      onOrigin(undefined, t('samples.registration.import.constructor-choose'))
      return
    }
    try {
      onOrigin(buildBatchConstructorFillOrigin(schema, config, fillState))
    } catch {
      onOrigin(undefined, t('samples.registration.import.constructor-choose'))
    }
  }, [canCreate, config, fillState, onOrigin, schema, slots, t])

  if (nodes.isError || fields.isError || loadError) return <p role="alert" className="text-sm text-destructive">{t('samples.constructor-fill.load-error')}</p>
  if (!nodes.data || !fields.data) return <p role="status" className="text-sm text-muted-foreground">{t('samples.constructor-fill.loading')}</p>
  const rootProblem = constructorFillRootProblem(config, schema)
  if (rootProblem) return <p role="alert" className="text-sm text-destructive">{t('samples.constructor-fill.root-' + rootProblem)}</p>

  return (
    <div className="space-y-3 rounded-lg border border-border p-4">
      <div>
        <h3 className="text-sm font-semibold">{t('samples.registration.import.constructor-title')}</h3>
        <p className="text-sm text-muted-foreground">{t('samples.registration.import.constructor-lead')}</p>
      </div>
      {!canCreate ? <p role="status" className="text-sm text-muted-foreground">{t('samples.constructor-fill.no-create')}</p> : null}
      {slots.filter((slot) => slot.depth > 0).sort((left, right) => right.depth - left.depth).map((slot) => {
        const choice = fillState[slot.key]
        const compatible = constructorFillCompatibleRecords(slot, records[slot.nodeId] ?? [], fillState)
        const waiting = slot.links.some((link) => fillState[link.targetKey]?.recordId == null)
        return (
          <label key={slot.key} className="grid gap-1.5 text-sm font-medium" data-field={'batch-constructor-' + slot.key}>
            {constructorFillSlotLabel(schema, slot)}
            <SampleSelect
              aria-label={constructorFillSlotLabel(schema, slot)}
              value={choice?.recordId != null ? String(choice.recordId) : ''}
              disabled={disabled || waiting}
              emptyLabel={waiting ? t('samples.constructor-fill.need-links', { names: '' }) : t('samples.constructor-fill.choose-record')}
              options={compatible.map((row) => ({ value: String(row.id), label: row.label || '#' + row.id }))}
              onChange={(id) => setSelected((current) => assignConstructorFillRecord(slots, { ...emptyConstructorFillState(slots, { canCreate: false }), ...current }, slot.key, id ? Number(id) : undefined, records))}
            />
          </label>
        )
      })}
    </div>
  )
}
