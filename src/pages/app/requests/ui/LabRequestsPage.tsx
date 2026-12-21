import { useEffect, useState } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import { Plus, Settings2, RefreshCw, Search, ChevronLeft, ChevronRight } from 'lucide-react'
import { useLabWorkspaceQuery } from '../../../../entities/request/model/lab-request-api'
import { useGetRequestsQuery } from '../../../../entities/request'
import { labStageLabel, type LabRequest } from '../../../../entities/request/model/lab-request'
import { WorkspaceStatus } from '../../../../features/org-project-selector'
import { Button } from '../../../../shared/ui/button'
import { Input } from '../../../../shared/ui/input'
import { LabRequestSettings } from './LabRequestSettings'
import { labColumnNames } from '../model/lab-column-names'
import { LabRequestForm } from './LabRequestForm'
import { Card } from '../../../../shared/ui/card'
import { Badge } from '../../../../shared/ui/badge'
import { WorkPage } from '../../../../shared/ui/page'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../../../shared/ui/table'

export function LabRequestsPage({organizationId}: {organizationId: number}) {
  const query = useLabWorkspaceQuery(organizationId, { refetchOnMountOrArgChange: true })
  const legacy = useGetRequestsQuery({ organizationId })
  const [params, setParams] = useSearchParams()
  const selectedId = params.get('labRequest')
  const [opened, setOpened] = useState<LabRequest | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [stage, setStage] = useState('all')
  const [sort, setSort] = useState({ key: 'updatedAt', descending: true })
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(15)
  const refetch = query.refetch
  useEffect(() => {
    const refresh = () => { void refetch() }
    window.addEventListener('demo-constructor-records-changed', refresh)
    window.addEventListener('focus', refresh)
    return () => { window.removeEventListener('demo-constructor-records-changed', refresh); window.removeEventListener('focus', refresh) }
  }, [refetch])
  const data = query.currentData
  const changePage = (row?: LabRequest | 'new') => { const next = new URLSearchParams(params); if (row) next.set('labRequest', row === 'new' ? 'new' : row.id); else next.delete('labRequest'); setOpened(row && row !== 'new' ? row : null); setParams(next) }
  if (!data) return <div className="space-y-3 p-6">{query.isError ? <><p role="alert">Не удалось загрузить заявки лаборатория. Проверьте доступ к пробам и конструктору БД.</p><Button variant="outline" onClick={() => void query.refetch()}>Повторить</Button></> : <p role="status">Загрузка заявок…</p>}</div>
  const selected = data.requests.find(row => row.id === selectedId) ?? (opened?.id === selectedId ? opened : undefined)
  if (selectedId) {
    if (selectedId === 'new' && !data.permissions.create) return <WorkspaceStatus status="forbidden" reason="missing-permission" />
    if (selectedId !== 'new' && !selected) return <div className="space-y-3 p-6"><p>Заявка недоступна или не найдена.</p><Button onClick={() => changePage()}>Вернуться в реестр</Button></div>
    return <LabRequestForm key={selected ? `${selected.id}:${selected.revision}` : 'new'} data={data} request={selected} onBack={() => changePage()} onSaved={row => changePage(row)} />
  }
  function cell(row: LabRequest, key: string): string {
    if (!data) return ''
    if (key === 'number') return row.number
    if (key === 'stage') return labStageLabel(row)
    if (key === 'objects') return row.objects.map(object => data.records.find(record => record.id === object.recordId)?.label ?? 'Объект недоступен').join('; ')
    if (key === 'samples') return [...new Set(row.assignments.flatMap(line => line.sampleIds))].map(id => data.samples.find(sample => sample.id === id)?.code ?? 'Проба недоступна').join(', ')
    if (key === 'updatedAt') return new Date(row.updatedAt).toLocaleString('ru')
    return row.values[key] ?? ''
  }
  const rows = data.requests.filter(row => stage === 'all' || row.stageId === stage).filter(row => [row.number, ...Object.values(row.values), cell(row, 'objects'), cell(row, 'samples')].join(' ').toLocaleLowerCase('ru').includes(search.toLocaleLowerCase('ru'))).sort((a, b) => {
    const value = sort.key === 'updatedAt' ? a.updatedAt.localeCompare(b.updatedAt) : cell(a, sort.key).localeCompare(cell(b, sort.key), 'ru', { numeric: true })
    return value * (sort.descending ? -1 : 1)
  })
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize))
  const currentPage = Math.min(page, pageCount)
  const widths: Record<string, number> = { number: 160, title: 300, stage: 240, customer: 260, due: 150, objects: 300, samples: 280, updatedAt: 180 }
  const stageClass = (row: LabRequest) => row.stageId === row.settings.stages.at(-1)?.id ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200' : ['cancelled', 'withdrawn', 'rejected'].includes(row.stageId) ? 'border-border bg-muted text-muted-foreground' : row.stageId === row.settings.stages[0]?.id ? 'border-border bg-muted/60 text-muted-foreground' : 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950 dark:text-sky-200'
  return <WorkPage><h1 className="sr-only">Заявки на испытания</h1><div className="flex flex-wrap justify-end gap-2"><Button variant="outline" size="icon" aria-label="Обновить заявки" onClick={() => void query.refetch()}><RefreshCw className="h-4 w-4" /></Button>{data.permissions.configure && <Button variant="outline" onClick={() => setSettingsOpen(true)}><Settings2 className="mr-1.5 h-4 w-4" />Настроить заявки</Button>}{data.permissions.create && <Button onClick={() => changePage('new')}><Plus className="mr-1.5 h-4 w-4" />Создать заявку</Button>}</div>
    {query.isError && <p role="alert" className="text-sm text-destructive">Не удалось обновить данные. Показана последняя загруженная версия.</p>}
    <Card className="min-w-0 overflow-hidden shadow-sm"><div className="flex flex-wrap items-center gap-3 border-b border-border p-4"><div className="relative min-w-48 flex-1"><Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" /><Input className="bg-card pl-9" aria-label="Поиск заявок лаборатория" placeholder="Номер, заказчик, объект или проба" value={search} onChange={event => { setSearch(event.target.value); setPage(1) }} /></div><select className="h-9 rounded-md border border-input bg-card px-2 text-sm" aria-label="Фильтр по этапу заявки" value={stage} onChange={event => { setStage(event.target.value); setPage(1) }}><option value="all">Все этапы</option>{[...new Map([...data.settings.stages, ...data.requests.flatMap(row => row.settings.stages), { id: 'cancelled', label: 'Отменена' }, { id: 'withdrawn', label: 'Отозвана инициатором' }, { id: 'rejected', label: 'Отклонена лабораторией' }, { id: 'rework', label: 'На доработке' }].map(step => [step.id, step])).values()].map(step => <option key={step.id} value={step.id}>{step.label}</option>)}</select><span className="text-xs text-muted-foreground">Найдено: {rows.length}</span></div>
    <Table className="table-fixed" style={{ width: data.settings.columns.reduce((sum, key) => sum + (widths[key] ?? 180), 0) }}><colgroup>{data.settings.columns.map(key => <col key={key} style={{ width: widths[key] ?? 180 }} />)}</colgroup><TableHeader><TableRow>{data.settings.columns.map(key => <TableHead key={key} className="px-3"><button type="button" className="inline-flex items-center gap-1 font-medium hover:text-foreground" onClick={() => setSort({ key, descending: sort.key === key ? !sort.descending : false })}>{labColumnNames[key] ?? key}{sort.key === key ? sort.descending ? ' ↓' : ' ↑' : ''}</button></TableHead>)}</TableRow></TableHeader><TableBody>{rows.slice((currentPage - 1) * pageSize, currentPage * pageSize).map(row => <TableRow key={row.id} className="cursor-pointer" onClick={event => { if (!(event.target instanceof Element) || !event.target.closest('button, a')) changePage(row) }}>{data.settings.columns.map(key => <TableCell key={key} className="truncate px-3" title={cell(row, key)}>{key === 'number' ? <button type="button" className="font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => changePage(row)}>{row.number}</button> : key === 'stage' ? <Badge variant="outline" className={`max-w-full px-2 py-0 font-medium shadow-none ${stageClass(row)}`}><span className="truncate">{cell(row, key)}</span></Badge> : cell(row, key) || '—'}</TableCell>)}</TableRow>)}</TableBody></Table>{!rows.length && <p className="p-8 text-center text-sm text-muted-foreground">{data.requests.length ? 'По заданным условиям заявки не найдены.' : 'Заявок пока нет. Добавьте объект и назначьте исследования его пробам.'}</p>}
    <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border p-3 text-sm"><label className="flex items-center gap-2 text-muted-foreground">Заявок на странице<select className="h-8 rounded-md border border-input bg-card px-2 text-foreground" aria-label="Заявок на странице" value={pageSize} onChange={event => { setPageSize(Number(event.target.value)); setPage(1) }}>{[15, 30, 50, 100].map(value => <option key={value}>{value}</option>)}</select></label><Button size="icon" variant="outline" aria-label="Предыдущая страница заявок" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}><ChevronLeft className="h-4 w-4" /></Button><span>{currentPage} / {pageCount}</span><Button size="icon" variant="outline" aria-label="Следующая страница заявок" disabled={currentPage >= pageCount} onClick={() => setPage(currentPage + 1)}><ChevronRight className="h-4 w-4" /></Button></div></Card>
    {!!legacy.data?.requests.length && <section className="rounded-lg border p-4"><h2 className="mb-2 font-semibold">Ранее созданные заявки</h2><div className="space-y-2">{legacy.data.requests.map(row => <p key={row.id}><Link className="text-sm text-primary underline" to={`/requests/${row.id}?org=${organizationId}`}>{row.number} · {row.title}</Link></p>)}</div></section>}
    {settingsOpen && <LabRequestSettings data={data} onClose={() => setSettingsOpen(false)} />}
  </WorkPage>
}
