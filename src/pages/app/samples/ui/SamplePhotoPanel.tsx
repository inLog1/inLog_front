import { Camera, ImagePlus, Trash2 } from 'lucide-react'
import { useRef } from 'react'
import { Button } from '../../../../shared/ui/button'
import { Card } from '../../../../shared/ui/card'

export function SamplePhotoPanel({
  value,
  editable,
  onChange,
  variant = 'card',
  title,
  subtitle,
  hint,
  addLabel = 'Добавить фото',
  replaceLabel = 'Заменить фото',
  removeLabel = 'Удалить фото',
  emptyLabel = 'Фото не добавлено',
  photoLabel = 'Фото пробы',
}: {
  value: string
  editable: boolean
  onChange: (value: string) => void
  variant?: 'card' | 'header'
  title?: string
  subtitle?: string
  hint?: string
  addLabel?: string
  replaceLabel?: string
  removeLabel?: string
  emptyLabel?: string
  photoLabel?: string
}) {
  const input = useRef<HTMLInputElement>(null)
  const picker = editable ? (
    <input
      ref={input}
      id="sample-schema-photo"
      aria-label={photoLabel}
      type="file"
      accept="image/*"
      tabIndex={-1}
      className="sr-only"
      onChange={(event) => {
        const file = event.target.files?.[0]
        if (!file?.type.startsWith('image/')) return
        const reader = new FileReader()
        reader.onload = () => {
          if (typeof reader.result === 'string') onChange(reader.result)
        }
        reader.readAsDataURL(file)
        event.target.value = ''
      }}
    />
  ) : null

  if (variant === 'header') {
    return (
      <div className="flex gap-4 rounded-xl border border-border bg-muted/30 p-4">
        {picker}
        <div className="flex h-[88px] w-[88px] shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-background">
          {value ? <img src={value} alt={photoLabel} className="h-full w-full object-cover" /> : (
            <div className="space-y-1 text-center text-muted-foreground">
              <Camera className="mx-auto h-5 w-5" aria-hidden />
              <span className="block px-1 text-[10px] leading-tight">{emptyLabel}</span>
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-semibold">{title}</p>
          {subtitle ? <p className="truncate text-sm text-muted-foreground">{subtitle}</p> : null}
          {hint ? <p className="truncate text-sm text-muted-foreground">{hint}</p> : null}
          {editable ? (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" size="sm" className="h-8" onClick={() => input.current?.click()}>
                <ImagePlus className="h-3.5 w-3.5" />
                {value ? replaceLabel : addLabel}
              </Button>
              {value ? (
                <Button type="button" size="icon" variant="ghost" className="h-8 w-8" aria-label={removeLabel} title={removeLabel} onClick={() => onChange('')}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    )
  }

  return (
    <Card className="min-w-0 space-y-2 p-3 shadow-sm">
      <h2 className="text-sm font-semibold">{photoLabel}</h2>
      <div className="flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-md border border-border bg-muted/30">
        {value ? <img src={value} alt={photoLabel} className="h-full w-full object-contain" /> : <div className="space-y-2 text-center text-muted-foreground"><Camera className="mx-auto h-9 w-9" aria-hidden /><p className="text-xs">{emptyLabel}</p></div>}
      </div>
      {editable && (
        <div className="flex items-center gap-2">
          {picker}
          <Button type="button" variant="outline" size="sm" className="h-8 flex-1" onClick={() => input.current?.click()}><ImagePlus className="h-3.5 w-3.5" />{value ? replaceLabel : addLabel}</Button>
          {value && <Button type="button" size="icon" variant="ghost" className="h-8 w-8" aria-label={removeLabel} title={removeLabel} onClick={() => onChange('')}><Trash2 className="h-4 w-4" /></Button>}
        </div>
      )}
    </Card>
  )
}
