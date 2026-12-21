import { useMemo, useState } from 'react'
import { useGetAdminPanelGroupsQuery } from '../../../entities/admin/model/adminSlice'
import type { AdminPanelNode } from '../../../entities/admin/model/types'
import { ConstructorNodeProvider } from '../../constructor/constructor-node-details/model/ConstructorNodeContext'
import ConstructorTableWrapper from '../../constructor/constructor-node-details/ui/ConstructorTableWrapper'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../../shared/ui/dialog'

type Access = { recordsRead: boolean; recordsCreate: boolean; recordsUpdate: boolean; recordsDelete: boolean }
type Choice = { key: string; label: string; node: AdminPanelNode; tabId?: number }

export function ReportDataEditor({ open, onOpenChange, organizationId, nodes, access, onRecordsChanged }: { open: boolean; onOpenChange: (open: boolean) => void; organizationId: number; nodes: AdminPanelNode[]; access: Access; onRecordsChanged?: () => void }) {
  const [choice, setChoice] = useState('')
  const [search, setSearch] = useState('')
  const choices = useMemo(() => nodes.flatMap(node => [
    { key: `node:${node.id}`, label: node.name_ru || node.name_en, node },
    ...(node.pre_made_structure_elements ?? []).flatMap(tab => tab.id ? [{ key: `tab:${tab.id}`, label: `${node.name_ru || node.name_en} → ${tab.name_ru || tab.name_en}`, node, tabId: tab.id }] : []),
  ]), [nodes])
  const selected: Choice | undefined = choices.find(item => item.key === choice) ?? choices[0]
  const query = useGetAdminPanelGroupsQuery({ organizationId, ...(selected?.tabId ? { structure_element: selected.tabId } : { group: selected?.node.id ?? 0 }) }, { skip: !open || !selected || !access.recordsRead })
  const groups = (query.currentData ?? []).filter(field => selected?.tabId ? field.structure_element === selected.tabId : !field.structure_element)
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="flex h-[min(90vh,900px)] max-w-[min(96vw,1560px)] flex-col overflow-hidden">
    <DialogHeader><DialogTitle>Данные отчёта</DialogTitle><p className="text-sm text-muted-foreground">Выберите узел или вкладку. Изменения сохраняются в конструкторе БД.</p></DialogHeader>
    <div className="flex min-h-0 flex-1 flex-col gap-4 md:flex-row">
      <aside className="flex max-h-48 w-full shrink-0 flex-col gap-2 overflow-hidden md:max-h-none md:w-64"><input aria-label="Найти таблицу" placeholder="Найти узел или вкладку" className="h-9 rounded border bg-background px-2 text-sm" value={search} onChange={event => setSearch(event.target.value)} /><nav aria-label="Выбор таблицы" className="overflow-auto">{choices.filter(item => item.label.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())).map(item => <button key={item.key} type="button" aria-current={selected?.key === item.key ? 'page' : undefined} onClick={() => setChoice(item.key)} className={`block w-full rounded p-2 text-left text-sm ${selected?.key === item.key ? 'bg-primary/10 text-primary' : 'hover:bg-muted'}`}>{item.label}</button>)}</nav></aside>
      <section aria-label="Выбранная таблица" className="min-h-0 min-w-0 flex-1 overflow-auto"><h3 className="mb-3 font-semibold">{selected?.label}</h3>{!access.recordsRead ? <p>Нет прав на просмотр записей конструктора.</p> : query.isLoading || query.isFetching ? <p>Загрузка таблицы…</p> : query.isError ? <p role="alert">Не удалось загрузить таблицу.</p> : selected && groups.length ? <ConstructorNodeProvider key={`${organizationId}:${selected.key}`} nodeId={selected.node.id} tabId={selected.tabId} groups={groups} organizationId={organizationId} canReadRecords={access.recordsRead}><ConstructorTableWrapper groups={groups} isShowTitle={false} onRecordsChanged={onRecordsChanged} access={{ ...access, schemaCreate: false, schemaUpdate: false, schemaDelete: false }} data={{ entityId: selected.tabId ?? selected.node.id, name_en: selected.node.name_en, name_ru: selected.label, organizationId, type: selected.tabId ? 'structure_element' : 'group' }} /></ConstructorNodeProvider> : <p className="text-sm text-muted-foreground">У этой таблицы пока нет полей.</p>}</section>
    </div>
  </DialogContent></Dialog>
}
