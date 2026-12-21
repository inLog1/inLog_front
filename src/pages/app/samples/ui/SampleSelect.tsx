import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../../shared/ui/select'
import { cn } from '../../../../shared/lib/utils'

export const SAMPLE_SELECT_EMPTY = '__sample_select_none__'

export type SampleSelectOption = {
  value: string
  label: string
  disabled?: boolean
}

export function SampleSelect({
  id,
  value,
  onChange,
  options,
  emptyLabel,
  disabled,
  className,
  'aria-label': ariaLabel,
  'aria-invalid': ariaInvalid,
  'aria-describedby': ariaDescribedBy,
}: {
  id?: string
  value: string
  onChange: (value: string) => void
  options: readonly SampleSelectOption[]
  emptyLabel?: string
  disabled?: boolean
  className?: string
  'aria-label'?: string
  'aria-invalid'?: boolean
  'aria-describedby'?: string
}) {
  const selected = value || (emptyLabel ? SAMPLE_SELECT_EMPTY : undefined)
  return (
    <Select
      value={selected}
      disabled={disabled}
      onValueChange={(next) => onChange(next === SAMPLE_SELECT_EMPTY ? '' : next)}
    >
      <SelectTrigger
        id={id}
        className={cn('w-full bg-card', className)}
        aria-label={ariaLabel}
        aria-invalid={ariaInvalid}
        aria-describedby={ariaDescribedBy}
      >
        <SelectValue placeholder={emptyLabel} />
      </SelectTrigger>
      <SelectContent className="z-[60]">
        {emptyLabel ? <SelectItem value={SAMPLE_SELECT_EMPTY}>{emptyLabel}</SelectItem> : null}
        {options.filter((option) => option.value !== '').map((option) => (
          <SelectItem key={option.value} value={option.value} disabled={option.disabled}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
