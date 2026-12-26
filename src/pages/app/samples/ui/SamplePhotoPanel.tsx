import { Camera, ImagePlus, Trash2 } from 'lucide-react'
import { useRef } from 'react'
import { Button } from '../../../../shared/ui/button'
import { Card } from '../../../../shared/ui/card'

export function SamplePhotoPanel({ value, editable, compact = false, onChange }: { value: string; editable: boolean; compact?: boolean; onChange: (value: string) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const fileInput = editable ? <input ref={input} id="sample-schema-photo" aria-label="Фото пробы" type="file" accept="image/*" className="sr-only" onChange={event => { const file = event.target.files?.[0]; if (!file?.type.startsWith('image/')) return; const reader = new FileReader(); reader.onload = () => { if (typeof reader.result === 'string') onChange(reader.result) }; reader.readAsDataURL(file); event.target.value = '' }} /> : null
  if (compact) {
    return <div className="flex min-w-0 flex-wrap items-center gap-3">
      <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-muted/30">
        {value ? <img src={value} alt="Фото пробы" className="h-full w-full object-cover" /> : <Camera className="h-5 w-5 text-muted-foreground" aria-hidden />}
      </div>
      <div className="min-w-0">
        <p className="text-sm font-medium">Фото пробы</p>
        <p className="text-xs text-muted-foreground">{value ? 'Фото добавлено' : 'Фото можно добавить позже'}</p>
      </div>
      {editable ? <div className="ml-auto flex items-center gap-2">{fileInput}<Button type="button" variant="outline" size="sm" className="h-8" onClick={() => input.current?.click()}><ImagePlus className="h-3.5 w-3.5" />{value ? 'Заменить фото' : 'Добавить фото'}</Button>{value ? <Button type="button" size="icon" variant="ghost" className="h-8 w-8" aria-label="Удалить фото" title="Удалить фото" onClick={() => onChange('')}><Trash2 className="h-4 w-4" /></Button> : null}</div> : null}
    </div>
  }
  return <Card className="min-w-0 space-y-2 p-3 shadow-sm">
    <h2 className="text-sm font-semibold">Фото пробы</h2>
    <div className="flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-md border border-border bg-muted/30">
      {value ? <img src={value} alt="Фото пробы" className="h-full w-full object-contain" /> : <div className="space-y-2 text-center text-muted-foreground"><Camera className="mx-auto h-9 w-9" aria-hidden /><p className="text-xs">Фото не добавлено</p></div>}
    </div>
    {editable && <div className="flex items-center gap-2">{fileInput}<Button type="button" variant="outline" size="sm" className="h-8 flex-1" onClick={() => input.current?.click()}><ImagePlus className="h-3.5 w-3.5" />{value ? 'Заменить фото' : 'Добавить фото'}</Button>{value && <Button type="button" size="icon" variant="ghost" className="h-8 w-8" aria-label="Удалить фото" title="Удалить фото" onClick={() => onChange('')}><Trash2 className="h-4 w-4" /></Button>}</div>}
  </Card>
}
