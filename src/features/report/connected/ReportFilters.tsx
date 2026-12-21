import { ListFilter, X } from 'lucide-react'
import { Button } from '../../../shared/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '../../../shared/ui/popover'
import type { ConnectedResult, ReportFilterKind } from './connected-report-model'
import { describeFilter, filterIsActive, rangeFilterError, reportFilterOptions, type FilterCriterion, type FilterPresence, type ReportFilters as Filters } from './report-filters'

type Props = { result: ConnectedResult; filters: Filters; onChange: (filters: Filters) => void; filteredCount: number }
const inputClass = 'h-9 w-full rounded-md border border-input bg-background px-2 text-sm disabled:opacity-50'

export function ReportFilterFields({ result, filters, onChange }: Omit<Props, 'filteredCount'>) {
  const update = (key: string, kind: ReportFilterKind, patch: Partial<FilterCriterion>) => {
    const current = filters[key]?.kind === kind ? filters[key] : { kind }
    const next = { ...current, ...patch, kind }
    const updated = { ...filters }
    if (filterIsActive(next)) updated[key] = next
    else delete updated[key]
    onChange(updated)
  }
  return <div className="max-h-[min(60vh,32rem)] space-y-4 overflow-y-auto p-4">
    {result.columns.map(column => {
      const kind = column.filterKind ?? 'text'
      const filter = filters[column.key]?.kind === kind ? filters[column.key] : { kind }
      const disabled = filter.presence === 'empty'
      const error = rangeFilterError(filter)
      const options = kind === 'choice' ? reportFilterOptions(result, filters, column.key) : []
      return <fieldset key={column.key} className="space-y-2 border-b border-border/60 pb-3 last:border-0 last:pb-0">
        <legend className="mb-1 text-xs font-semibold">{column.label}</legend>
        {kind === 'text' && <input type="search" className={inputClass} aria-label={`${column.label}: текст`} placeholder="Содержит текст" disabled={disabled} value={filter.text ?? ''} onChange={event => update(column.key, kind, { text: event.target.value })} />}
        {(kind === 'number' || kind === 'date') && <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1 text-xs text-muted-foreground"><span>От</span><input type={kind === 'date' ? 'date' : 'text'} inputMode={kind === 'number' ? 'decimal' : undefined} className={inputClass} aria-label={`${column.label}: от`} placeholder="От" disabled={disabled} value={filter.from ?? ''} onChange={event => update(column.key, kind, { from: event.target.value })} /></label>
          <label className="space-y-1 text-xs text-muted-foreground"><span>До</span><input type={kind === 'date' ? 'date' : 'text'} inputMode={kind === 'number' ? 'decimal' : undefined} className={inputClass} aria-label={`${column.label}: до`} placeholder="До" disabled={disabled} value={filter.to ?? ''} onChange={event => update(column.key, kind, { to: event.target.value })} /></label>
        </div>}
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        {kind === 'choice' && <div className="max-h-32 space-y-1 overflow-y-auto rounded-md border border-input px-2 py-1.5" aria-label={`${column.label}: варианты`}>
          {options.length === 0 && <p className="text-xs text-muted-foreground">Нет подходящих значений</p>}
          {options.map(value => <label key={value} className="flex min-h-7 items-center gap-2 text-sm">
            <input type="checkbox" disabled={disabled} checked={(filter.values ?? []).includes(value)} onChange={event => {
              const previous = filter.values ?? []
              update(column.key, kind, { values: event.target.checked ? [...previous, value] : previous.filter(item => item !== value) })
            }} />
            <span>{value}</span>
          </label>)}
        </div>}
        <select aria-label={`${column.label}: заполненность`} className={inputClass} value={filter.presence ?? ''} onChange={event => {
          const presence = (event.target.value || undefined) as FilterPresence | undefined
          if (presence === 'empty') update(column.key, kind, { presence, text: undefined, from: undefined, to: undefined, values: undefined })
          else update(column.key, kind, { presence })
        }}>
          <option value="">Любая заполненность</option>
          <option value="filled">Заполнено</option>
          <option value="empty">Не заполнено</option>
        </select>
      </fieldset>
    })}
  </div>
}

export default function ReportFilters({ result, filters, onChange, filteredCount }: Props) {
  const active = Object.keys(filters).length
  const remove = (key: string) => { const next = { ...filters }; delete next[key]; onChange(next) }
  return <div className="space-y-2">
    <div className="flex flex-wrap items-center gap-2">
      <Popover>
        <PopoverTrigger asChild><Button variant="outline" size="sm" disabled={!result.columns.length}><ListFilter className="mr-1.5 h-4 w-4" />Фильтры{active > 0 && ` (${active})`}</Button></PopoverTrigger>
        <PopoverContent align="start" className="w-[min(32rem,calc(100vw-2rem))] p-0">
          <div className="flex items-center justify-between gap-3 border-b px-4 py-3">
            <div><p className="text-sm font-semibold">Фильтры отчёта</p><p className="text-xs text-muted-foreground">По выбранным полям отчёта</p></div>
            {active > 0 && <button type="button" onClick={() => onChange({})} className="text-xs text-primary hover:underline">Сбросить все</button>}
          </div>
          <ReportFilterFields result={result} filters={filters} onChange={onChange} />
        </PopoverContent>
      </Popover>
      <span className="text-xs text-muted-foreground">Показано {filteredCount} из {result.rows.length}</span>
      {active > 0 && <button type="button" onClick={() => onChange({})} className="text-xs text-primary hover:underline">Сбросить фильтры</button>}
    </div>
    {active > 0 && <div className="flex flex-wrap gap-1.5" aria-label="Применённые фильтры">
      {result.columns.filter(column => filters[column.key]).map(column => <button key={column.key} type="button" onClick={() => remove(column.key)} aria-label={`Убрать фильтр ${column.label}`} className="inline-flex max-w-full items-center gap-1 rounded-md border bg-muted/50 px-2 py-1 text-xs hover:bg-accent">
        <span className="truncate">{column.label}: {describeFilter(filters[column.key])}</span><X aria-hidden="true" className="h-3 w-3 shrink-0" />
      </button>)}
    </div>}
  </div>
}

