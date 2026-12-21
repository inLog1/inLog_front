import type { ConnectedResult } from './connected-report-model'
import { reportDate, reportFile } from '../../../../shared/lib/report-cell'
import { useRef } from 'react'

function displayCell(value: string, type: string) {
  if (!value) return '—'
  if (type === 'date') return reportDate(value)
  if (type !== 'file') return value
  const file = reportFile(value)
  return file ? <a className="text-primary underline" href={file.href} download={file.name} target="_blank" rel="noopener noreferrer">{file.name || 'Файл'}</a> : 'Файл'
}

/** Three schema-derived header levels, keeping tab columns visually distinct. */
export default function GroupedReportTable({ result }: { result: ConnectedResult }) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const paths = result.columns.map(column => column.headers ?? [column.label.split(' · ')[0], '', column.label.split(' · ').slice(1).join(' · ') || column.label])
  const spans = (level: number) => {
    const groups: { key: string; label: string; count: number; hasTabs: boolean }[] = []
    const groupedHeadings = new Set(paths.filter(path => path[1]).map(path => path[0]))
    paths.forEach(path => {
      const key = path.slice(0, level + 1).join('\u0000')
      const last = groups[groups.length - 1]
      if (last?.key === key) { last.count++; last.hasTabs ||= Boolean(path[1]) }
      else groups.push({ key, label: path[level] || '', count: 1, hasTabs: groupedHeadings.has(path[0]) })
    })
    return groups
  }
  const topGroups=spans(0)
  const jumpToGroup=(index:number)=>{
    const viewport=scrollRef.current
    const heading=viewport?.querySelector<HTMLElement>(`[data-report-group-index="${index}"]`)
    const table=viewport?.querySelector('table')
    if(viewport&&heading&&table)viewport.scrollTo({left:heading.offsetLeft-table.offsetLeft,behavior:'smooth'})
  }
  return <div className="rounded-lg border border-border bg-background">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2 text-sm text-muted-foreground">
      <span>Всего записей: {result.rows.length}</span>
      {topGroups.length>1&&<label className="flex items-center gap-2">Перейти к разделу
        <select aria-label="Перейти к разделу отчёта" className="max-w-56 rounded border border-border bg-background px-2 py-1 text-foreground" value="" onChange={event=>jumpToGroup(Number(event.target.value))}>
          <option value="" disabled>Выберите раздел</option>
          {topGroups.map((group,index)=><option key={group.key} value={index}>{group.label}</option>)}
        </select>
      </label>}
    </div>
    <div ref={scrollRef} className="overflow-x-auto"><table className="w-full border-collapse text-sm">
      <thead>
        <tr className="bg-muted/40"><th rowSpan={3} className="border-b border-r px-3 py-2 text-left align-bottom">#</th>{topGroups.map((group, index) => <th key={index} data-report-group-index={index} colSpan={group.count} rowSpan={group.hasTabs ? 1 : 2} scope="colgroup" className="border-b border-r px-3 py-2 text-left font-medium">{group.label}</th>)}</tr>
        <tr className="bg-muted/25">{spans(1).filter(group => group.hasTabs).map((group, index) => <th key={index} colSpan={group.count} scope="colgroup" className="border-b border-r px-3 py-1 text-left font-medium text-muted-foreground">{group.label || '\u00a0'}</th>)}</tr>
        <tr>{paths.map((path, index) => <th key={result.columns[index].key} scope="col" className="min-w-[135px] border-b border-r px-3 py-2 text-left font-medium">{path[2]}</th>)}</tr>
      </thead>
      <tbody>{result.rows.map((row, index) => <tr key={row.id} className="hover:bg-muted/20"><td className="border-b border-r px-3 py-1.5 align-top">{index + 1}</td>{result.columns.map(column => {
        const cell = row.values[column.key]
        const items = cell?.items
        return <td key={column.key} className="border-b border-r px-3 py-1.5 align-top">{items && items.length > 1 ? <ol className="space-y-1">{items.map((item, number) => <li key={item.id}>{number + 1}. {displayCell(item.value, cell.type)}</li>)}</ol> : displayCell(cell?.value ?? '', cell?.type ?? 'string')}</td>
      })}</tr>)}</tbody>
    </table></div>
    {!result.rows.length && <p className="px-4 py-8 text-center text-sm text-muted-foreground">Нет данных для выбранных условий.</p>}
  </div>
}


