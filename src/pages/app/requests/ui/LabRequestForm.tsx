import { useMemo, useRef, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { useDispatch } from 'react-redux'
import { useNavigate } from 'react-router-dom'
import { adminApi } from '../../../../entities/admin/model/adminSlice'
import type { AdminPanelGroup } from '../../../../entities/admin/model/types'
import { useSaveLabRequestMutation } from '../../../../entities/request/model/lab-request-api'
import { labRequestClosed, labStageLabel, type LabDecision, automaticField, eligibleLabSamples, assignmentObjectIds, labObjectSamples, fieldTarget, labError, researchChoices, type LabAssignment, type LabObject, type LabObjectDraft, type LabRequest, type LabWorkspace } from '../../../../entities/request/model/lab-request'
import { Button } from '../../../../shared/ui/button'
import { Input } from '../../../../shared/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../../../shared/ui/dialog'
import { useLeaveGuard } from '../../forms/model/use-leave-guard'
import { useUnsavedSource } from '../../../../shared/session/unsaved-work'

import { LabAssignmentEditor } from './LabAssignmentEditor'
import { LabRequestObjects } from './LabRequestObjects'
import { LabRequestProgram } from './LabRequestProgram'
import { LabRequestActions } from './LabRequestActions'

const selectClass = 'h-9 min-w-0 w-full rounded-md border border-input bg-background px-2 text-sm'
const panelClass = 'rounded-xl border border-border bg-card p-4'

export function LabRequestForm({ data, request, onBack, onSaved }: { data: LabWorkspace; request?: LabRequest; onBack: () => void; onSaved: (row: LabRequest) => void }) {
  const config = request?.settings ?? data.settings
  const [values, setValues] = useState<Record<string, string>>(() => ({ priority: 'Обычный', ...request?.values }))
  const [objects, setObjects] = useState<LabObject[]>(request?.objects ?? [])
  const [drafts, setDrafts] = useState<LabObjectDraft[]>([])
  const nextDraftId = useRef(-1)
  const [lines, setLines] = useState<LabAssignment[]>(() => (request?.assignments ?? []).map(line => ({ ...line, objectIds: assignmentObjectIds(line, request?.objects ?? [], data) })))
  const [error, setError] = useState('')
  const [dirty, setDirty] = useState(false)
  const leave = useLeaveGuard(dirty)
  const navigate = useNavigate()
  useUnsavedSource('lab-request:' + (request?.id ?? 'new'), dirty)
  const [objectPicker, setObjectPicker] = useState(false)
  const [objectNode, setObjectNode] = useState(0)
  const [objectSearch, setObjectSearch] = useState('')
  const [editingDraft, setEditingDraft] = useState<LabObjectDraft | null>(null)
  const [assignment, setAssignment] = useState<LabAssignment | null>(null)

  const [save, saving] = useSaveLabRequestMutation()
  const dispatch = useDispatch()
  const stages = config.stages
  const closed = request ? labRequestClosed(request) : false
  const writable = !closed && (request ? data.permissions.update && (data.editableRequestIds?.includes(request.id) ?? true) : data.permissions.create)
  const objectNodes = data.nodes.filter(node => config.objects.nodeIds.includes(node.id) && !['Проба', 'Испытания', 'Результаты испытаний', 'Заготовки партии'].includes(node.name_ru))
  const selectedNode = objectNode || objectNodes[0]?.id || 0
  const availableResearch = researchChoices(config, data.nodes, data.fields)
  const eligible = useMemo(() => eligibleLabSamples(objects, data), [objects, data])
  const samplesByObject = useMemo(() => labObjectSamples(objects, data), [objects, data])
  function openAssignment(objectId?: number) {
    const tab = availableResearch[0]
    if (!tab) return
    setAssignment({ id: crypto.randomUUID(), tabId: tab.id, fieldIds: tab.fields.map(field => field.id), sampleIds: [], note: '', objectIds: objectId != null ? [objectId] : objects.filter(object => samplesByObject.get(object.recordId)?.length).map(object => object.recordId) })
  }
  function pruneLine(line: LabAssignment, nextObjects: LabObject[]) {
    const objectIds = assignmentObjectIds(line, objects, data).filter(id => nextObjects.some(object => object.recordId === id))
    const allowed = new Set(eligibleLabSamples(nextObjects.filter(object => objectIds.includes(object.recordId)), data).map(sample => sample.id))
    const sampleIds = line.sampleIds.filter(id => allowed.has(id))
    return { ...line, objectIds: objectIds.filter(id => samplesByObject.get(id)?.some(sample => sampleIds.includes(sample.id))), sampleIds }
  }
  function removeAssignmentObject(lineId: string, objectId: number) {
    setLines(lines.map(line => line.id === lineId ? pruneLine({ ...line, objectIds: (line.objectIds ?? []).filter(id => id !== objectId) }, objects) : line).filter(line => line.sampleIds.length && line.objectIds?.length))
    setDirty(true)
  }
  const directoryLabel = (raw: string) => Object.values(data.directories).flat().find(item => item.value === raw)?.label ?? raw
  const label = (object: LabObject) => {
    if (object.recordId > 0) return data.records.find(row => row.id === object.recordId)?.label ?? 'Объект недоступен'
    const draft = drafts.find(row => row.id === object.recordId)
    return draft ? data.fields.filter(field => field.group === draft.nodeId && !field.structure_element && !fieldTarget(field)).map(field => directoryLabel(draft.values[String(field.id)] ?? '')).filter(Boolean).slice(0, 2).join(' · ') || 'Новый объект' : 'Новый объект'
  }
  function removeObject(recordId: number) {
    if (drafts.some(draft => draft.id !== recordId && Object.values(draft.values).includes('@record:' + recordId))) { setError('Этот новый объект используется в связи другого объекта. Сначала измените или уберите связанную запись.'); return }
    const next = objects.filter(object => object.recordId !== recordId)

    setObjects(next); setDrafts(drafts.filter(row => row.id !== recordId)); setLines(lines.map(line => pruneLine(line, next)).filter(line => line.sampleIds.length && line.objectIds.length)); setDirty(true)
  }
  function objectFields(nodeId: number) { return data.fields.filter(field => field.group === nodeId && !field.structure_element && !automaticField(field) && field.type !== 'file' && (config.objects.fieldIds.includes(field.id) || fieldTarget(field))) }
  function fieldInput(field: AdminPanelGroup, draft: LabObjectDraft) {
    const value = draft.values[String(field.id)] ?? ''
    const change = (value: string) => setEditingDraft({ ...draft, values: { ...draft.values, [field.id]: value } })
    const target = fieldTarget(field), directory = field.directory_id ?? field.demo_directory_id
    if (target) return <select className={selectClass} aria-label={`Связь нового объекта ${field.name_ru}`} value={value} onChange={event => change(event.target.value)}><option value="">Выберите {data.nodes.find(node => node.id === target)?.name_ru ?? 'запись'}</option>{data.records.filter(row => row.nodeId === target && !row.tabId).map(row => <option key={row.id} value={'@record:' + row.id}>{row.label}</option>)}{drafts.filter(row => row.nodeId === target && row.id !== draft.id).map(row => <option key={row.id} value={'@record:' + row.id}>Новое: {label({ nodeId: row.nodeId, recordId: row.id })}</option>)}</select>
    if (directory || field.type === 'dropdown') return <select className={selectClass} aria-label={`Новое значение ${field.name_ru}`} value={value} onChange={event => change(event.target.value)}><option value="">Выберите значение</option>{(directory ? data.directories[directory] ?? [] : (field.dropdown_choices ?? []).map(value => ({ value, label: value }))).map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select>
    return <Input aria-label={`Новое значение ${field.name_ru}`} type={field.type === 'date' ? 'date' : ['integer', 'decimal'].includes(field.type) ? 'number' : 'text'} step={field.type === 'decimal' ? 'any' : undefined} value={value} onChange={event => change(event.target.value)} />
  }
  function addDraft() {
    if (!editingDraft) return
    if (!objectFields(editingDraft.nodeId).some(field => !fieldTarget(field) && editingDraft.values[String(field.id)]?.trim())) { setError('Введите номер или название нового объекта.'); return }
    const node = data.nodes.find(node => node.id === editingDraft.nodeId)
    if (node?.required_relation_field_ids?.some(id => !editingDraft.values[String(id)])) { setError('Выберите обязательные связи нового объекта.'); return }
    setDrafts([...drafts.filter(row => row.id !== editingDraft.id), editingDraft])
    if (!objects.some(row => row.recordId === editingDraft.id)) setObjects([...objects, { nodeId: editingDraft.nodeId, recordId: editingDraft.id }])
    setEditingDraft(null); setObjectPicker(false); setError(''); setDirty(true)
  }
  async function persist(advance = false, cancel = false) {
    setError('')
    try {
      const row = await save({ organizationId: data.organizationId!, command: { id: request?.id, revision: request?.revision, settingsRevision: config.revision, values, objects, drafts, assignments: lines, advance, cancel } }).unwrap()
      dispatch(adminApi.util.invalidateTags(['ConstructorRecords']))
      window.dispatchEvent(new Event('demo-constructor-records-changed'))
      setDirty(false); onSaved(row)
    } catch (cause) { setError(labError(cause)) }
  }
  async function decide(decision: LabDecision, reason: string): Promise<boolean> {
    if (!request) return false
    setError('')
    try {
      const row = await save({ organizationId: data.organizationId!, command: { id: request.id, revision: request.revision, settingsRevision: config.revision, values: request.values, objects: request.objects, drafts: [], assignments: request.assignments, decision, reason } }).unwrap()
      onSaved(row)
      return true
    } catch (cause) { setError(labError(cause)); return false }
  }
  const back = () => { if (!dirty || window.confirm('Закрыть заявку без сохранения последних изменений? Новые объекты в БД не появятся.')) onBack() }
  return <div className="space-y-4 p-4 md:p-6">
    <Dialog open={!!leave.nextUrl} onOpenChange={open => { if (!open) leave.dismiss() }}><DialogContent><DialogHeader><DialogTitle>Есть несохранённые изменения</DialogTitle><DialogDescription>При выходе изменения заявки и новые объекты черновика не сохранятся.</DialogDescription></DialogHeader><div className="flex justify-end gap-2"><Button variant="outline" onClick={() => leave.dismiss()}>Остаться</Button><Button onClick={() => { const url = leave.nextUrl; setDirty(false); leave.dismiss(); if (url) navigate(url) }}>Выйти без сохранения</Button></div></DialogContent></Dialog>
    <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><Button variant="ghost" size="icon" aria-label="Вернуться в реестр заявок" onClick={back}><ArrowLeft className="h-5 w-5" /></Button><div><h1 className="text-xl font-semibold">{request?.number ?? 'Новая заявка на испытания'}</h1><p className="text-sm text-muted-foreground">лаборатория · {request ? labStageLabel(request) : stages[0]?.label}</p></div></div>{writable && <Button disabled={saving.isLoading} onClick={() => void persist()}>{saving.isLoading ? 'Сохранение…' : request ? 'Сохранить изменения' : 'Сохранить заявку'}</Button>}</div>
    {error && <p role="alert" className="rounded-lg border border-destructive/30 p-3 text-sm text-destructive">{error}</p>}
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_18rem]"><main className="min-w-0 space-y-4">
      <section className={panelClass}><h2 className="mb-3 font-semibold">Общие сведения</h2><fieldset disabled={!writable || saving.isLoading} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{config.general.map(field => <label key={field.id} className="min-w-0 space-y-1 text-sm">{field.label}{field.required && <span className="ml-0.5 text-destructive">*</span>}{field.type === 'select' ? <select className={selectClass} aria-label={field.label} value={values[field.id] ?? ''} onChange={event => { setValues({ ...values, [field.id]: event.target.value }); setDirty(true) }}><option value="">Выберите значение</option>{field.options?.map(value => <option key={value}>{value}</option>)}</select> : <Input aria-label={field.label} type={field.type === 'date' ? 'date' : 'text'} value={values[field.id] ?? ''} onChange={event => { setValues({ ...values, [field.id]: event.target.value }); setDirty(true) }} />}</label>)}</fieldset></section>
      <LabRequestObjects data={data} objects={objects} lines={lines} samplesByObject={samplesByObject} label={label} writable={writable} onAdd={() => setObjectPicker(true)} onEdit={id => setEditingDraft(structuredClone(drafts.find(row => row.id === id)!))} onRemove={removeObject} onAssign={openAssignment} />
      <LabRequestProgram data={data} objects={objects} lines={lines} samplesByObject={samplesByObject} label={label} writable={writable} canAdd={eligible.length > 0 && availableResearch.length > 0} onAdd={() => openAssignment()} onEdit={line => setAssignment(structuredClone(line))} onRemove={removeAssignmentObject} />
    </main><aside className="space-y-4"><LabRequestActions request={request} config={config} data={data} writable={writable} dirty={dirty} saving={saving.isLoading} error={error} onAdvance={() => void persist(true)} onDecision={decide} /><section className={panelClass}><h2 className="mb-3 font-semibold">История</h2>{dirty && <p className="mb-3 text-xs text-muted-foreground">Есть несохранённые изменения</p>}{request?.history.length ? <ol className="space-y-3">{[...request.history].reverse().map((event, index) => <li key={index} className="text-sm"><p>{event.text}</p><p className="text-xs text-muted-foreground">{event.actor} · {new Date(event.at).toLocaleString('ru')}</p></li>)}</ol> : <p className="text-sm text-muted-foreground">История появится после сохранения.</p>}</section></aside></div>
    <Dialog open={objectPicker} onOpenChange={setObjectPicker}><DialogContent className="flex max-h-[88dvh] max-w-2xl flex-col overflow-hidden"><DialogHeader><DialogTitle>Добавить объект исследования</DialogTitle><DialogDescription>Выберите существующую запись или создайте новую вместе с заявкой.</DialogDescription></DialogHeader><div className="grid gap-2 sm:grid-cols-2"><select className={selectClass} aria-label="Тип объекта исследования" value={selectedNode} onChange={event => { setObjectNode(Number(event.target.value)); setObjectSearch('') }}>{objectNodes.map(node => <option key={node.id} value={node.id}>{node.name_ru}</option>)}</select><Input aria-label="Поиск объектов исследования" placeholder="Номер или название" value={objectSearch} onChange={event => setObjectSearch(event.target.value)} /></div><div className="min-h-20 flex-1 overflow-y-auto">{data.records.filter(row => row.nodeId === selectedNode && !row.tabId && row.label.toLocaleLowerCase('ru').includes(objectSearch.toLocaleLowerCase('ru'))).map(row => <label key={row.id} className="flex items-center gap-3 border-b p-3 text-sm"><input type="checkbox" checked={objects.some(object => object.recordId === row.id)} onChange={event => { if (event.target.checked) setObjects([...objects, { nodeId: row.nodeId, recordId: row.id }]); else removeObject(row.id); setDirty(true) }} />{row.label}</label>)}</div><footer className="flex flex-wrap justify-between gap-2">{data.permissions.createObjects && <Button variant="outline" disabled={!selectedNode} onClick={() => { setEditingDraft({ id: nextDraftId.current--, nodeId: selectedNode, values: {} }); setObjectPicker(false); setError('') }}>Создать новый объект</Button>}<Button onClick={() => setObjectPicker(false)}>Готово</Button></footer></DialogContent></Dialog>
    <Dialog open={!!editingDraft} onOpenChange={open => { if (!open) setEditingDraft(null) }}><DialogContent className="flex max-h-[88dvh] max-w-3xl flex-col overflow-hidden"><DialogHeader><DialogTitle>Новый объект · {data.nodes.find(node => node.id === editingDraft?.nodeId)?.name_ru}</DialogTitle><DialogDescription>Объект появится в БД только после сохранения заявки. ID присвоится автоматически.</DialogDescription></DialogHeader>{editingDraft && <div className="grid min-h-0 flex-1 gap-3 overflow-y-auto sm:grid-cols-2">{objectFields(editingDraft.nodeId).map(field => <label key={field.id} className="min-w-0 space-y-1 text-sm">{field.name_ru}{data.nodes.find(node => node.id === editingDraft.nodeId)?.required_relation_field_ids?.includes(field.id) ? ' *' : ''}{fieldInput(field, editingDraft)}</label>)}</div>}{error && <p role="alert" className="text-sm text-destructive">{error}</p>}<footer className="flex justify-end gap-2"><Button variant="ghost" onClick={() => { setEditingDraft(null); setError('') }}>Отмена</Button><Button onClick={addDraft}>Добавить в заявку</Button></footer></DialogContent></Dialog>
    {assignment && <LabAssignmentEditor initial={assignment} objects={objects} config={config} data={data} lines={lines} objectLabel={label} onClose={() => setAssignment(null)} onApply={line => { setLines([...lines.filter(item => item.id !== line.id), line]); setDirty(true); setAssignment(null) }} />}
  </div>
}
