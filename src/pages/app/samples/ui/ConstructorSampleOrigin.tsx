import { useEffect, useState } from 'react'
import { useDispatch } from 'react-redux'
import type { AppDispatch } from '../../../../app/store/store'
import { adminApi, useGetAdminPanelNodesQuery, useGetAdminPanelGroupsQuery } from '../../../../entities/admin/model/adminSlice'
import { parseDirectoryRef } from '../../../../entities/admin/model/constructor-refs'
import { personnelApi } from '../../../../entities/personnel/model/personnelApi'
import { parseOriginRecordRef, type OriginDraftRecord } from '../model/origin-record'
import { OriginRecordCreator } from './OriginRecordCreator'
import { Button } from '../../../../shared/ui/button'
import { useSampleSchema } from '../model/useSampleSchema'
import { constructorFilterBinding } from '../model/constructor-filter-fields'

type RecordOption = { id: number; label: string; tabId: number | null; values: Record<string, string> }
type Props = { organizationId: number; disabled: boolean; drafts: OriginDraftRecord[]; onDrafts: (drafts: OriginDraftRecord[]) => void; onApply: (values: Record<string, string>, origin: { field: string; well: string; formation: string; material: string }) => void }

export function ConstructorSampleOrigin({ organizationId, disabled, drafts, onDrafts, onApply }: Props) {
  const dispatch = useDispatch<AppDispatch>()
  const nodesQuery = useGetAdminPanelNodesQuery({ organizationId })
  const fieldsQuery = useGetAdminPanelGroupsQuery({ organizationId })
  const [storedRecords, setRecords] = useState<Record<number, RecordOption[]>>({})
  const [loadedKey, setLoadedKey] = useState('')
  const [directoryOptions, setDirectoryOptions] = useState<Record<string, Array<{ id: string; label: string }>>>({})
  const [directoryLabels, setDirectoryLabels] = useState<Record<string, string>>({})
  const [error, setError] = useState(false)
  const [retry, setRetry] = useState(0)
  const [nodeId, setNodeId] = useState('')
  const [recordId, setRecordId] = useState('')
  const [newSampleType, setNewSampleType] = useState('')
  const config = useSampleSchema(organizationId)
  const [selected, setSelected] = useState<number[]>(() => config.fields.flatMap(field => field.constructorFieldId ? [field.constructorFieldId] : []))
  const nodes = nodesQuery.data ?? []
  const fields = fieldsQuery.data ?? []
  const records = { ...storedRecords }
  for (const draft of drafts) {
    const own = fields.filter(field => field.group === draft.nodeId && !field.structure_element)
    const title = own.find(field => /название|наименование|номер/i.test(field.name_ru) && !field.relation_target_id && !field.demo_relation_target_id && draft.values[String(field.id)])
    const row = { id: draft.id, tabId: null, label: 'Новая · ' + (title ? draft.values[String(title.id)] : nodes.find(node => node.id === draft.nodeId)?.name_ru ?? ''), values: draft.values }
    records[draft.nodeId] = [...(records[draft.nodeId] ?? []), row]
  }
  const loadKey = organizationId + ':' + retry + ':' + nodes.map(node => node.id).join(',')
  const loading = loadedKey !== loadKey
  const currentNode = nodeId || String(nodes.find(node => node.template_key ? node.template_key === 'steel-node-7' : /^проба$/i.test(node.name_ru))?.id ?? '')

  useEffect(() => {
    if (!fieldsQuery.data) return
    let active = true
    const ids = [...new Set(fieldsQuery.data.flatMap(field => field.directory_id ? [field.directory_id] : []))]
    const requests = ids.map(directoryId => dispatch(personnelApi.endpoints.getDirectory.initiate({ organizationId, directoryId })))
    void Promise.allSettled(requests.map(request => request.unwrap())).then(results => {
      if (active) {
        setDirectoryLabels(Object.fromEntries(results.flatMap(result => result.status === 'fulfilled' ? result.value.records.map(row => [row.id, row.label]) : [])))
        setDirectoryOptions(Object.fromEntries(results.map((result, index) => [ids[index], result.status === 'fulfilled' ? result.value.records : []])))
      }
    })
    return () => { active = false; requests.forEach(request => request.unsubscribe()) }
  }, [dispatch, fieldsQuery.data, organizationId])

  function displayValue(raw: string) {
    const directoryId = parseDirectoryRef(raw)
    if (directoryId) return directoryLabels[directoryId] ?? 'Значение справочника недоступно'
    const ref = parseOriginRecordRef(raw)
    return ref == null ? raw : Object.values(records).flat().find(item => item.id === ref)?.label ?? 'Связанная запись недоступна'
  }

  useEffect(() => {
    if (!nodesQuery.data) return
    let active = true
    const requests = nodesQuery.data.map(node => dispatch(adminApi.endpoints.listConstructorRecordOptions.initiate({ organizationId, nodeId: node.id }, { forceRefetch: true })))
    void Promise.all(requests.map(async (request, index) => [nodesQuery.data![index].id, await request.unwrap()] as const))
      .then(entries => { if (active) {setRecords(Object.fromEntries(entries));setError(false)} })
      .catch(() => { if (active) setError(true) })
      .finally(() => { if (active) setLoadedKey(loadKey) })
    return () => { active = false; requests.forEach(request => request.unsubscribe()) }
  }, [dispatch, nodesQuery.data, organizationId, loadKey])

  const linked = (() => {
    const result = new Map<number, RecordOption>()
    const root = records[Number(currentNode)]?.find(row => row.id === Number(recordId))
    if (!root) return result
    const all = Object.entries(records).flatMap(([group, rows]) => rows.map(row => ({ group: Number(group), row })))
    const visit = (group: number, row: RecordOption) => {
      if (result.has(group)) return
      result.set(group, row)
      for (const field of fields.filter(field => field.group === group)) {
        const raw = row.values[String(field.id)] ?? ''
        const target = field.relation_target_id ?? field.demo_relation_target_id
        const id = parseOriginRecordRef(raw) ?? (target && /^\d+$/.test(raw) ? Number(raw) : null)
        const next = all.find(item => item.row.id === id && (!target || item.group === target))
        if (next) visit(next.group, next.row)
      }
    }
    visit(Number(currentNode), root)
    return result
  })()

  const sampleNode = nodes.find(node => node.template_key ? node.template_key === 'steel-node-7' : /^проба$/i.test(node.name_ru))
  const productNode = nodes.find(node => node.template_key ? node.template_key === 'steel-node-6' : node.name_ru.toLowerCase() === 'изделие / заготовка')
  const creatingSample = Number(currentNode) === productNode?.id
  const typeField = fields.find(field => field.group === sampleNode?.id && !field.structure_element && field.name_ru === 'Тип пробы')
  const modeField = fields.find(field => field.group === sampleNode?.id && !field.structure_element && field.name_ru === 'Вид пробы')
  const initialTypes = (directoryOptions[typeField?.directory_id ?? typeField?.demo_directory_id ?? ''] ?? []).filter(row => ['Патрубок', 'Фрагмент / темплет', 'Планки'].includes(row.label))
  const initialMode = (directoryOptions[modeField?.directory_id ?? modeField?.demo_directory_id ?? ''] ?? []).find(row => row.label === 'Первичная')
  const chosenType = initialTypes.find(row => row.id === newSampleType) ?? initialTypes[0]

  function apply() {
    const values: Record<string, string> = {}
    if (creatingSample && typeField && modeField && chosenType && initialMode) {
      values[`constructor-value-${typeField.id}`] = `@directory:${chosenType.id}`
      values[`constructor-value-${modeField.id}`] = `@directory:${initialMode.id}`
      values[`custom-constructor-${typeField.id}`] = chosenType.label
      values[`custom-constructor-${modeField.id}`] = initialMode.label
    }
    fields.filter(field => selected.includes(field.id) && linked.has(field.group)).map(field => {
      const node = nodes.find(node => node.id === field.group)
      const row = linked.get(field.group)
      const raw = row?.values[String(field.id)] ?? ''
      const display = displayValue(raw)
      const id = `custom-constructor-${field.id}`
      values[id] = display
      values[`constructor-value-${field.id}`] = raw
      return { id, label: `${node?.name_ru ?? ''} · ${field.name_ru}`, type: 'constructor' as const, section: 'origin' as const, source: 'constructor' as const, sourceLabel: `${node?.name_ru} → ${field.name_ru}`, constructorFieldId: field.id, constructorNodeId: field.group, ...constructorFilterBinding(field), visible: true, filterable: true, sortable: true }
    })
    for (const [group, row] of linked) values[`constructor-record-${group}`] = String(row.id)
    values['constructor-root-node'] = currentNode
    values['constructor-root-record'] = recordId
    const originFields = fields.filter(field => linked.has(field.group))
    const findValue = (pattern: RegExp) => {
      const field = originFields.find(field => pattern.test(field.name_ru) && !field.relation_target_id && !field.demo_relation_target_id)
      return field ? displayValue(linked.get(field.group)?.values[String(field.id)] ?? '') : ''
    }
    const plant = nodes.find(node => /завод|заказчик/i.test(node.name_ru) && linked.has(node.id))
    const product = nodes.find(node => /труб|изделие|заготовка/i.test(node.name_ru) && linked.has(node.id))
    const material = findValue(/марка.*стал|материал/i)
    onApply(values, {
      field: plant ? linked.get(plant.id)!.label : 'Трубное производство',
      well: product ? linked.get(product.id)!.label : linked.get(Number(currentNode))?.label ?? '',
      formation: material,
      material,
    })
  }

  return <div className="mb-5 space-y-3 rounded-lg border border-border bg-muted/20 p-4">
    <div><h3 className="text-sm font-semibold">Заполнить из конструктора БД</h3><p className="text-xs text-muted-foreground">Выберите запись пробы или изделия. Связанные записи подставятся по связям конструктора. Отметьте поля для карточки.</p></div>
    {nodesQuery.isError || fieldsQuery.isError || error ? <p role="alert" className="text-sm text-destructive">Не удалось получить данные конструктора. <Button type="button" variant="link" onClick={() => { void nodesQuery.refetch(); void fieldsQuery.refetch(); setRetry(value => value + 1) }}>Повторить</Button></p> : null}
    {loading || nodesQuery.isLoading || fieldsQuery.isLoading ? <p role="status" className="text-sm text-muted-foreground">Загрузка структуры и записей…</p> : null}
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="space-y-1 text-sm">Сущность<select aria-label="Сущность конструктора" className="h-9 w-full rounded-md border border-input bg-card px-2" value={currentNode} disabled={disabled || loading} onChange={event => { setNodeId(event.target.value); setRecordId('') }}><option value="">Выберите сущность</option>{nodes.map(node => <option key={node.id} value={node.id}>{node.name_ru}</option>)}</select></label>
      <label className="space-y-1 text-sm">Запись<select aria-label="Запись конструктора" className="h-9 w-full rounded-md border border-input bg-card px-2" value={recordId} disabled={disabled || loading || !currentNode} onChange={event => setRecordId(event.target.value)}><option value="">Выберите запись</option>{(records[Number(currentNode)] ?? []).map(row => <option key={row.id} value={row.id}>{row.label}</option>)}</select></label>
    </div>
    {currentNode && !loading && !error && !(records[Number(currentNode)]?.length) ? <p className="text-xs text-muted-foreground">В этой сущности пока нет записей. Создайте нужные записи ниже.</p> : null}
    <OriginRecordCreator organizationId={organizationId} disabled={disabled || loading || error} nodes={nodes} fields={fields} records={records} directories={directoryOptions} drafts={drafts} onReplace={next => { onDrafts(next); if (Number(recordId) < 0 && !next.some(draft => draft.id === Number(recordId))) setRecordId('') }} nextDraftId={Math.min(0, ...drafts.map(draft => draft.id)) - 1} onDrafts={(created, root) => {
      onDrafts([...drafts, ...created])
      const first = created[0]
      if (root && nodes.find(node => node.id === first.nodeId)?.name_ru === 'Изделие / заготовка') { setNodeId(String(first.nodeId)); setRecordId(String(first.id)) }
    }} />
    {[...linked].map(([group, row]) => (
      <div key={group} className="rounded-md border border-border bg-card p-3">
        <h4 className="mb-2 text-sm font-medium">{nodes.find(node => node.id === group)?.name_ru} → {row.label}</h4>
        <div className="grid gap-2 sm:grid-cols-2">
          {fields.filter(field => field.group === group && (field.structure_element || null) === row.tabId).map(field => (
            <label key={field.id} className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" disabled={disabled} checked={selected.includes(field.id)} onChange={event => setSelected(current => event.target.checked ? [...current, field.id] : current.filter(id => id !== field.id))} />
              <span>{field.name_ru}<span className="block text-xs text-muted-foreground">{displayValue(row.values[String(field.id)] ?? '') || '—'}</span></span>
            </label>
          ))}
        </div>
      </div>
    ))}
    {creatingSample && linked.size > 0 && typeField && <div className="rounded-md border border-border bg-card p-3"><p className="mb-2 text-sm font-medium">Новая проба из изделия</p><label className="space-y-1 text-sm">Тип новой пробы<select aria-label="Тип новой пробы" className="h-9 w-full rounded-md border border-input bg-card px-2" value={chosenType?.id ?? ''} disabled={disabled} onChange={event => setNewSampleType(event.target.value)}>{initialTypes.map(row => <option key={row.id} value={row.id}>{row.label}</option>)}</select></label><p className="mt-2 text-xs text-muted-foreground">Вид пробы: первичная. Общий ID будет присвоен при регистрации.</p></div>}
    <Button type="button" variant="outline" size="sm" disabled={disabled || creatingSample && (!chosenType || !initialMode) || !linked.size || !selected.length || loading || error} onClick={apply}>Использовать выбранные поля</Button>
  </div>
}
