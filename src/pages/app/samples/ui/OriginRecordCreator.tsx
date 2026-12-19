import { useState } from 'react'
import type { AdminPanelGroup, AdminPanelNode } from '../../../../entities/admin/model/types'
import { useHasOrganizationGrant } from '../../../../features/org-project-selector/model/useWorkspaceSection'
import { Button } from '../../../../shared/ui/button'
import { Input } from '../../../../shared/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../../../shared/ui/dialog'
import { batchBilletJunction, editableOriginFields, relationTarget, removeOriginDraft, parseOriginRecordRef, type OriginDraftRecord } from '../model/origin-record'

export type OriginRecordOption = { id: number; label: string; tabId: number | null; values: Record<string, string> }
type Frame = { nodeId: number; values: Record<string, string>; billetId: string; returnField?: string; editingId?: number }
type Props = {
  organizationId: number; disabled: boolean; nodes: AdminPanelNode[]; fields: AdminPanelGroup[];
  records: Record<number, OriginRecordOption[]>; directories: Record<string, Array<{ id: string; label: string }>>;
  drafts: OriginDraftRecord[]; onReplace: (drafts: OriginDraftRecord[]) => void; nextDraftId: number; onDrafts: (drafts: OriginDraftRecord[], root: boolean) => void;
}

export function OriginRecordCreator({ organizationId, disabled, nodes, fields, records, directories, drafts, onReplace, nextDraftId, onDrafts }: Props) {
  const propsDrafts = drafts
  const canCreate = useHasOrganizationGrant('constructor.records', 'create', organizationId)
  const [frames, setFrames] = useState<Frame[]>([])
  const [recent, setRecent] = useState<Record<number, number>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const frame = frames.at(-1)
  const node = nodes.find(node => node.id === frame?.nodeId)
  const own = frame ? editableOriginFields(fields, frame.nodeId) : []
  const junction = node && /^партия труб$/i.test(node.name_ru) ? batchBilletJunction(nodes, fields, node.id) : null
  const available = nodes.filter(node => /^(Завод-заказчик|Плавка|Заготовка или слиток|Партия труб|Изделие \/ заготовка)$/i.test(node.name_ru))
  if (!canCreate || !available.length) return null

  function push(nodeId: number, returnField?: string) {
    setError('')
    const values = Object.fromEntries(editableOriginFields(fields, nodeId).flatMap(field => {
      const target = relationTarget(field)
      return target && recent[target] && records[target]?.some(row => row.id === recent[target]) ? [[String(field.id), `@record:${recent[target]}`]] : []
    }))
    setFrames(current => [...current, { nodeId, values, billetId: '', returnField }])
  }
  function change(update: Partial<Frame>) {
    setError('')
    setFrames(current => current.map((item, index) => index === current.length - 1 ? { ...item, ...update } : item))
  }
  async function create() {
    if (!frame || !node || busy) return
    const required = node.required_relation_field_ids ?? []
    const missing = own.find(field => required.includes(field.id) && !frame.values[String(field.id)])
    if (missing) { setError(`Выберите значение поля «${missing.name_ru}».`); return }
    if (!own.some(field => !relationTarget(field) && (frame.values[String(field.id)] ?? '').trim())) {
      setError('Заполните название, номер или другое поле новой записи.'); return
    }
    setBusy(true); setError('')
    try {
      const savedId = frame.editingId ?? nextDraftId
      const drafts: OriginDraftRecord[] = [{ id: savedId, nodeId: node.id, values: frame.values }]
      if (junction && frame.billetId) drafts.push({ id: savedId - 1, nodeId: junction.node.id, values: {
        [junction.batchLink.id]: '@record:' + savedId,
        [junction.billetLink.id]: '@record:' + frame.billetId,
      } })
      if (frame.editingId) {
        const composition = junction ? records[junction.node.id]?.find(row => row.id < 0 && parseOriginRecordRef(row.values[String(junction.batchLink.id)] ?? '') === savedId) : undefined
        if (drafts[1]) drafts[1].id = composition?.id ?? nextDraftId
        onReplace([...propsDrafts.filter(draft => draft.id !== savedId && draft.id !== composition?.id), ...drafts])
      } else onDrafts(drafts, frames.length === 1)
      setRecent(current => ({ ...current, [node.id]: savedId }))
      setFrames(current => {
        const next = current.slice(0, -1)
        const parent = next.at(-1)
        if (parent && frame.returnField) {
          next[next.length - 1] = frame.returnField === 'billet' ? { ...parent, billetId: String(savedId) }
            : { ...parent, values: { ...parent.values, [frame.returnField]: `@record:${savedId}` } }
        }
        return next
      })
    } catch (failure) {
      const detail = (failure as { data?: { detail?: string } })?.data?.detail
      setError(detail || 'Не удалось сохранить запись. Проверьте поля и повторите попытку. Введённые значения сохранены в форме.')
    } finally { setBusy(false) }
  }
  function editDraft(draft: OriginDraftRecord) {
    if (draft.id >= 0) return
    const batch = batchBilletJunction(nodes, fields, draft.nodeId)
    const composition = batch ? propsDrafts.find(row => row.nodeId === batch.node.id && parseOriginRecordRef(row.values[String(batch.batchLink.id)] ?? '') === draft.id) : undefined
    setFrames([{ nodeId: draft.nodeId, values: { ...draft.values }, billetId: composition && batch ? String(parseOriginRecordRef(composition.values[String(batch.billetLink.id)] ?? '') ?? '') : '', editingId: draft.id }])
    setError('')
  }
  const selectClass = 'h-9 w-full rounded-md border border-input bg-card px-2 text-sm'
  return <>
    <div className="space-y-2 rounded-md border border-dashed border-border p-3">
      <p className="text-sm font-medium">Нет нужной записи? Создайте здесь</p>
      <div className="flex flex-wrap gap-2">{available.map(item => <Button key={item.id} type="button" size="sm" variant="outline" disabled={disabled} onClick={() => push(item.id)}>+ {item.name_ru}</Button>)}</div>
      <p className="text-xs text-muted-foreground">Новые записи сохранятся вместе с пробой. При отмене регистрации они не попадут в БД. Созданное изделие выбирается автоматически.</p>
    </div>
    {propsDrafts.length > 0 && <div className="space-y-2 rounded-md border border-border bg-card p-3"><h4 className="text-sm font-medium">Новые записи в черновике</h4><p className="text-xs text-muted-foreground">Можно исправить или удалить до регистрации. При удалении ссылки на запись очищаются.</p>{propsDrafts.filter(draft => available.some(node => node.id === draft.nodeId)).map(draft => <div key={draft.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2"><span className="min-w-0 text-sm">{nodes.find(node => node.id === draft.nodeId)?.name_ru}: {records[draft.nodeId]?.find(row => row.id === draft.id)?.label.replace('Новая · ', '')}</span><div className="flex gap-1"><Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={() => editDraft(draft)} aria-label={'Изменить черновик ' + draft.id}>Изменить</Button><Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={() => onReplace(removeOriginDraft(propsDrafts, draft.id, fields))} aria-label={'Удалить черновик ' + draft.id}>Удалить</Button></div></div>)}</div>}
    <Dialog open={!!frame} onOpenChange={open => { if (!open && !busy) { setFrames([]); setError('') } }}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl" onInteractOutside={event => event.preventDefault()}>
        <DialogHeader><DialogTitle>{frame?.editingId ? 'Изменить' : 'Создать'}: {node?.name_ru}</DialogTitle><DialogDescription>Заполните данные. Для связей выберите существующие записи или создайте новые.</DialogDescription></DialogHeader>
        {frames.length > 1 && <p className="text-xs text-muted-foreground">{frames.map(item => nodes.find(node => node.id === item.nodeId)?.name_ru).join(' → ')}</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          {own.map(field => {
            const targetId = relationTarget(field)
            const target = nodes.find(node => node.id === targetId)
            const directoryId = field.directory_id ?? field.demo_directory_id
            const value = frame?.values[String(field.id)] ?? ''
            const label = `Новая запись: ${field.name_ru}`
            const setValue = (value: string) => change({ values: { ...frame!.values, [field.id]: value } })
            return <div key={field.id} className="space-y-1"><label htmlFor={`origin-create-${field.id}`} className="text-sm">{field.name_ru}{node?.required_relation_field_ids?.includes(field.id) ? ' *' : ''}</label>
              {targetId ? <div className="flex items-start gap-1"><select id={`origin-create-${field.id}`} aria-label={label} className={selectClass} value={value} disabled={busy} onChange={event => setValue(event.target.value)}><option value="">Выберите запись</option>{(records[targetId] ?? []).filter(row => row.tabId == null).map(row => <option key={row.id} value={`@record:${row.id}`}>{row.label}</option>)}</select>{target && !frames.some(item => item.nodeId === target.id) && <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => push(target.id, String(field.id))} aria-label={`Создать связанную запись: ${target.name_ru}`}>Создать</Button>}</div>
                : directoryId || field.type === 'dropdown' ? <select id={`origin-create-${field.id}`} aria-label={label} className={selectClass} value={value} disabled={busy} onChange={event => setValue(event.target.value)}><option value="">Выберите значение</option>{directoryId ? (directories[directoryId] ?? []).map(row => <option key={row.id} value={`@directory:${row.id}`}>{row.label}</option>) : field.dropdown_choices?.map(value => <option key={value}>{value}</option>)}</select>
                  : field.type === 'file' ? <p className="text-xs text-muted-foreground">Документ пробы добавляется на этапе «Документы».</p>
                    : <Input id={`origin-create-${field.id}`} aria-label={label} type={field.type === 'date' ? 'date' : field.type === 'integer' || field.type === 'decimal' ? 'number' : 'text'} step={field.type === 'decimal' ? 'any' : undefined} value={value} disabled={busy} onChange={event => setValue(event.target.value)} />}
            </div>
          })}
          {junction && <div className="space-y-1 sm:col-span-2"><label htmlFor="origin-billet" className="text-sm">Заготовка партии</label><div className="flex gap-1"><select id="origin-billet" aria-label="Заготовка партии" className={selectClass} value={frame?.billetId} disabled={busy} onChange={event => change({ billetId: event.target.value })}><option value="">Добавить позже</option>{(records[junction.billet.id] ?? []).filter(row => row.tabId == null).map(row => <option key={row.id} value={row.id}>{row.label}</option>)}</select><Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => push(junction.billet.id, 'billet')}>Создать заготовку</Button></div><p className="text-xs text-muted-foreground">Связь сохранится в составе партии и будет доступна в отчёте.</p></div>}
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={busy} onClick={() => { setFrames(current => current.slice(0, -1)); setError('') }}>{frames.length > 1 ? 'Назад' : 'Отмена'}</Button><Button type="button" disabled={busy} onClick={() => void create()}>{busy ? 'Сохранение…' : frame?.editingId ? 'Сохранить черновик' : 'Добавить в регистрацию'}</Button></div>
      </DialogContent>
    </Dialog>
  </>
}
