import { useTranslation } from 'react-i18next'
import type { Sample } from '../../../../entities/sample'
import { useGetDirectoryQuery } from '../../../../entities/personnel/model/personnelApi'
import { allowedDirectoryQueryData } from '../../../../entities/personnel/model/directory-query'
import { Input } from '../../../../shared/ui/input'
import { Label } from '../../../../shared/ui/label'
import { sampleCatalogLabel } from '../model/catalog-sync'
import type { SampleRegistryField } from '../model/registry-config'
import { registryCellText } from '../model/registry-export'
import { registryFilterKind, registryFilterValue, type RegistryFieldFilter } from '../model/registry-field-filters'
import { SampleDateField } from './SampleDateField'
import { SampleSelect } from './SampleSelect'

export function RegistryFieldFilterInput({ field, value, samples, organizationId, onChange }: { field: SampleRegistryField; value?: RegistryFieldFilter; samples: readonly Sample[]; organizationId: number; onChange: (value: RegistryFieldFilter) => void }) {
  const { t } = useTranslation()
  const directoryId = field.filterDirectoryId ?? field.directoryId
  const directory = useGetDirectoryQuery({ organizationId, directoryId: directoryId ?? '' }, { skip: !directoryId, pollingInterval: 3000, refetchOnMountOrArgChange: true })
  const directoryData = allowedDirectoryQueryData(directory, { organizationId, directoryId: directoryId ?? '' })
  const kind = registryFilterKind(field)
  const id = `sample-filter-${field.id}`
  const label = sampleCatalogLabel(field)
  if (kind === 'date' || kind === 'number') {
    const range = value && typeof value !== 'string' && 'from' in value ? value : { from: '', to: '' }
    const invalid = Boolean(range.from && range.to && (kind === 'number' ? Number(range.from) > Number(range.to) : range.from > range.to))
    return <fieldset className="min-w-0 space-y-1.5"><legend className="text-sm font-medium">{label}</legend><div className="flex items-center gap-2">
      {kind === 'date' ? <SampleDateField aria-label={`${label}: с`} value={range.from} aria-invalid={invalid || undefined} onChange={from => onChange({ ...range, from })} /> : <Input aria-label={`${label}: от`} type="number" step="any" value={range.from} aria-invalid={invalid || undefined} placeholder="От" onChange={event => onChange({ ...range, from: event.target.value })} />}
      <span aria-hidden className="text-muted-foreground">—</span>
      {kind === 'date' ? <SampleDateField aria-label={`${label}: до`} value={range.to} aria-invalid={invalid || undefined} onChange={to => onChange({ ...range, to })} /> : <Input aria-label={`${label}: до`} type="number" step="any" value={range.to} aria-invalid={invalid || undefined} placeholder="До" onChange={event => onChange({ ...range, to: event.target.value })} />}
    </div>{invalid ? <p className="text-xs text-destructive">Начало диапазона должно быть не больше конца.</p> : null}{typeof value === 'string' && value.trim() ? <button className="text-xs text-muted-foreground underline" type="button" onClick={() => onChange('')}>Сбросить прежний текстовый фильтр: {value}</button> : null}</fieldset>
  }
  if (kind === 'choice') {
    const options = directoryId
      ? (directoryData?.records ?? []).map(row => ({ value: `@directory:${row.id}`, label: `${row.label}${row.archived || directoryData?.directory.archived ? ' (архив)' : ''}` }))
      : field.id === 'photo' || field.type === 'checkbox'
        ? [{ value: 'true', label: field.id === 'photo' ? 'Фото добавлено' : 'Да' }, { value: 'false', label: field.id === 'photo' ? 'Фото не добавлено' : 'Нет' }]
        : field.filterOptions?.length ? field.filterOptions.map(value => ({ value, label: value })) : [...new Map(samples.map(sample => [registryFilterValue(sample, field), { value: registryFilterValue(sample, field), label: registryCellText(sample, field, t) }])).values()].filter(option => option.value !== '').sort((a, b) => a.label.localeCompare(b.label, 'ru', { numeric: true }))
    const legacy = typeof value === 'string' && value.trim() ? value : ''
    const selected = value && typeof value !== 'string' && 'selected' in value ? value.selected : legacy ? '__legacy__' : ''
    return <div className="space-y-1.5"><Label htmlFor={id}>{label}</Label>
      <SampleSelect id={id} value={selected} emptyLabel="Все значения" options={[
        { value: '__empty__', label: 'Не заполнено' },
        ...(legacy ? [{ value: '__legacy__', label: `Содержит: ${legacy}` }] : []),
        ...(selected && selected !== '__legacy__' && selected !== '__empty__' && !options.some(option => option.value === selected) ? [{ value: selected, label: directory.isLoading ? 'Загрузка выбранного значения…' : 'Выбранное значение недоступно' }] : []),
        ...options,
      ]} onChange={next => onChange(next ? { selected: next } : '')} />
      {directory.isFetching && !directoryData ? <p className="text-xs text-muted-foreground">Загрузка справочника…</p> : null}
      {directory.isError ? <p role="status" className="text-xs text-destructive">Справочник недоступен. <button type="button" className="underline" onClick={() => void directory.refetch()}>Повторить</button></p> : null}
    </div>
  }
  return <div className="space-y-1.5"><Label htmlFor={id}>{label}</Label><Input id={id} className="bg-card" placeholder="Содержит текст" value={typeof value === 'string' ? value : ''} onChange={event => onChange(event.target.value)} /></div>
}
