import type { ReactNode } from 'react'
import { ChevronDown, Search } from 'lucide-react'
import { cn } from '../../../../shared/lib/utils'
import { Input } from '../../../../shared/ui/input'

export function textOf(row: Record<string, unknown>, keys: string[]): string {
  return keys.map((key) => String(row[key] ?? '')).join(' ').toLowerCase()
}

/** A missing date does not fall inside a chosen range. */
export function inDateRange(value: string, from: string, to: string): boolean {
  if (!from && !to) return true
  if (!value) return false
  if (from && value < from) return false
  if (to && value > to) return false
  return true
}

const controlClass =
  'h-9 w-full min-w-0 rounded-md border border-border bg-transparent px-3 text-sm text-foreground shadow-sm outline-none focus-visible:ring-1 focus-visible:ring-ring'

export function RecordField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid min-w-0 gap-1 text-xs text-muted-foreground">
      <span className="block h-4 truncate leading-4">{label}</span>
      {children}
    </label>
  )
}

export function RecordSelect({
  label,
  value,
  onChange,
  children,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  children: ReactNode
}) {
  return (
    <RecordField label={label}>
      <div className="relative">
        <select
          className={cn(controlClass, 'cursor-pointer appearance-none pr-8')}
          value={value}
          aria-label={label}
          onChange={(event) => onChange(event.target.value)}
        >
          {children}
        </select>
        <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      </div>
    </RecordField>
  )
}

export const recordFilterGridClass =
  'grid w-full min-w-0 grid-cols-1 items-end gap-2 sm:grid-cols-[repeat(auto-fill,minmax(12.75rem,16rem))]'

export function RecordFilters({
  search,
  selects,
  period,
  extra,
}: {
  search?: { value: string; onChange: (value: string) => void; label: string }
  selects: Array<{ id: string; label: string; value: string; onChange: (value: string) => void; options: Array<{ id: string; label: string }>; all: string }>
  period?: { from: string; to: string; onFrom: (value: string) => void; onTo: (value: string) => void; fromLabel: string; toLabel: string }
  extra?: ReactNode
}) {
  return (
    <div className={recordFilterGridClass}>
      {search ? (
        <div className="relative min-w-0">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={search.value} onChange={(event) => search.onChange(event.target.value)} placeholder={search.label} aria-label={search.label} className="pl-8" />
        </div>
      ) : null}
      {selects.map((select) => (
        <RecordSelect key={select.id} label={select.label} value={select.value} onChange={select.onChange}>
          <option value="all">{select.all}</option>
          {select.options.map((option) => <option key={option.id} value={option.id}>{option.label || option.id}</option>)}
        </RecordSelect>
      ))}
      {period ? (
        <>
          <RecordField label={period.fromLabel}>
            <Input type="date" value={period.from} aria-label={period.fromLabel} onChange={(event) => period.onFrom(event.target.value)} />
          </RecordField>
          <RecordField label={period.toLabel}>
            <Input type="date" value={period.to} aria-label={period.toLabel} onChange={(event) => period.onTo(event.target.value)} />
          </RecordField>
        </>
      ) : null}
      {extra ? <div className="contents">{extra}</div> : null}
    </div>
  )
}
