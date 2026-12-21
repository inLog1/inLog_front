import { CalendarDatePicker } from '../../../../shared/ui/calendar-date-picker'
import { cn } from '../../../../shared/lib/utils'

const currentYear = new Date().getFullYear()

export function SampleDateField({
  id,
  value,
  onChange,
  disabled,
  compact,
  className,
  'aria-label': ariaLabel,
  'aria-invalid': ariaInvalid,
  'aria-describedby': ariaDescribedBy,
}: {
  id?: string
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  compact?: boolean
  className?: string
  'aria-label'?: string
  'aria-invalid'?: boolean
  'aria-describedby'?: string
}) {
  return (
    <CalendarDatePicker
      id={id}
      value={value || null}
      disabled={disabled}
      fromYear={currentYear - 50}
      toYear={currentYear + 20}
      aria-label={ariaLabel}
      aria-invalid={ariaInvalid}
      aria-describedby={ariaDescribedBy}
      triggerClassName={cn('bg-card', compact && 'h-8', className)}
      onChange={(next) => onChange(next ?? '')}
    />
  )
}
