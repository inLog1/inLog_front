import { Camera, ImagePlus, Trash2 } from 'lucide-react'
import { useRef } from 'react'
import { Button } from '../../../../shared/ui/button'
import { Card } from '../../../../shared/ui/card'

export function SamplePhotoPanel({ value, editable, onChange }: { value: string; editable: boolean; onChange: (value: string) => void }) {
  const input = useRef<HTMLInputElement>(null)
  return <Card className="min-w-0 space-y-2 p-3 shadow-sm">
    <h2 className="text-sm font-semibold">Фото пробы</h2>
    <div className="flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-md border border-border bg-muted/30">
      {value ? <img src={value} alt="Фото пробы" className="h-full w-full object-contain" /> : <div className="space-y-2 text-center text-muted-foreground"><Camera className="mx-auto h-9 w-9" aria-hidden /><p className="text-xs">Фото не добавлено</p></div>}
    </div>
    {editable && <div className="flex items-center gap-2"><input ref={input} id="sample-schema-photo" aria-label="Фото пробы" type="file" accept="image/*" className="sr-only" onChange={event => { const file = event.target.files?.[0]; if (!file?.type.startsWith('image/')) return; const reader = new FileReader(); reader.onload = () => { if (typeof reader.result === 'string') onChange(reader.result) }; reader.readAsDataURL(file); event.target.value = '' }} /><Button type="button" variant="outline" size="sm" className="h-8 flex-1" onClick={() => input.current?.click()}><ImagePlus className="h-3.5 w-3.5" />{value ? 'Заменить фото' : 'Добавить фото'}</Button>{value && <Button type="button" size="icon" variant="ghost" className="h-8 w-8" aria-label="Удалить фото" title="Удалить фото" onClick={() => onChange('')}><Trash2 className="h-4 w-4" /></Button>}</div>}
  </Card>
}
