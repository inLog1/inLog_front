import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Search } from 'lucide-react'
import { useLabWorkspaceQuery } from '../../../entities/request/model/lab-request-api'
import { Button } from '../../../shared/ui/button'
import { Input } from '../../../shared/ui/input'
import { Card } from '../../../shared/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../../shared/ui/table'
import { downloadReportXlsx } from './report-xlsx'
import { labAssignmentReport } from './lab-assignment-report'

export function LabAssignmentReport({ canGenerate, organizationId }: { canGenerate: boolean; organizationId: number }) {
  const query = useLabWorkspaceQuery(organizationId, { skip: !canGenerate, refetchOnMountOrArgChange: true })
  const [search, setSearch] = useState('')
  const [requestId, setRequestId] = useState('all')
  if (!canGenerate) return <p className="p-4">Нет права на формирование отчёта.</p>
  if (!query.data) return <div className="space-y-3 p-4">{query.isError ? <><p role="alert">Не удалось загрузить назначения заявок. Нужен доступ к заявкам, пробам и конструктору.</p><Button variant="outline" onClick={() => void query.refetch()}>Повторить</Button></> : <p role="status">Загрузка назначений…</p>}</div>
  const result = labAssignmentReport(query.data)
  const rows = result.rows.filter(row => (requestId === 'all' || row.requestId === requestId) && Object.values(row.values).some(cell => cell.value.toLocaleLowerCase('ru').includes(search.toLocaleLowerCase('ru'))))
  return <section className="min-w-0 space-y-3 p-4" aria-label="Отчёт по заявкам и испытаниям"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-base font-semibold">Заявки и испытания</h2><p className="text-xs text-muted-foreground">Одна строка — одно назначенное испытание для конкретной пробы. Это программа работ, а не результаты измерений.</p></div><div className="flex gap-2"><Button variant="outline" size="sm" onClick={() => void query.refetch()}>Обновить назначения</Button><Button variant="outline" size="sm" disabled={!rows.length} onClick={() => downloadReportXlsx({ ...result, rows }, 'inlog-заявки-испытания')}>Выгрузить XLSX</Button></div></div>
    <Card className="min-w-0 overflow-hidden shadow-sm"><div className="flex flex-wrap items-center gap-3 border-b border-border p-4"><div className="relative min-w-48 flex-1"><Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" /><Input className="bg-card pl-9" aria-label="Поиск по назначениям" placeholder="Заявка, испытание, проба или параметр" value={search} onChange={event => setSearch(event.target.value)} /></div><select aria-label="Заявка в отчёте" className="h-9 rounded-md border border-input bg-card px-2 text-sm" value={requestId} onChange={event => setRequestId(event.target.value)}><option value="all">Все заявки</option>{query.data.requests.map(request => <option key={request.id} value={request.id}>{request.number}</option>)}</select><span className="text-xs text-muted-foreground">Строк: {rows.length}</span></div>
      <Table className="min-w-[1500px]"><TableHeader><TableRow>{result.columns.map(column => <TableHead key={column.key} className="whitespace-nowrap px-3">{column.label}</TableHead>)}</TableRow></TableHeader><TableBody>{rows.map(row => <TableRow key={row.id}>{result.columns.map(column => <TableCell key={column.key} className="max-w-72 px-3 align-top">{column.key === 'request' ? <Link className="whitespace-nowrap font-medium text-foreground hover:underline" to={`/requests?org=${organizationId}&labRequest=${row.requestId}`}>{row.values.request.value}</Link> : column.key === 'sample' ? <Link className="font-medium text-foreground hover:underline" to={`/samples/${row.sampleId}?org=${organizationId}`}>{row.values.sample.value}</Link> : row.values[column.key]?.value || '—'}</TableCell>)}</TableRow>)}</TableBody></Table>{!rows.length && <p className="p-6 text-sm text-muted-foreground">Нет назначений по выбранным условиям.</p>}</Card>
  </section>
}
