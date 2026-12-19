import { Download, ExternalLink, FileText, Trash2, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { useLazyGetSampleDocumentContentQuery, type SampleDocumentView } from '../../../../entities/sample'
import { Button } from '../../../../shared/ui/button'
import { Input } from '../../../../shared/ui/input'
import type { SampleRegistryField } from '../model/registry-config'
import type { SampleFieldDocumentsController } from '../model/useSampleFieldDocuments'

export function SampleDocumentField({ field, controller, organizationId, sampleId, disabled, legacyValue, compact = false }: { field: SampleRegistryField; controller: SampleFieldDocumentsController; organizationId: number; sampleId?: string; disabled: boolean; legacyValue: string; compact?: boolean }) {
  const [loadContent] = useLazyGetSampleDocumentContentQuery()
  const [pending, setPending] = useState(false)
  const saved = controller.saved.filter(file => file.fieldId === field.id)
  const staged = controller.draft.files[field.id] ?? []
  async function take(file: SampleDocumentView | File, open: boolean) {
    if (pending) return
    const viewer = open ? window.open('about:blank', '_blank') : null
    if (viewer) viewer.opener = null
    if (open && !viewer) { toast.error('Открытие заблокировано браузером. Можно скачать файл.'); return }
    setPending(true)
    try {
      const blob = file instanceof File ? file : await loadContent({ organizationId, sampleId: sampleId!, fileId: file.id }).unwrap()
      const url = URL.createObjectURL(blob)
      if (viewer) viewer.location.href = url
      else {
        const anchor = document.createElement('a')
        anchor.href = url; anchor.download = file instanceof File ? file.name : file.filename
        document.body.appendChild(anchor); anchor.click(); anchor.remove()
      }
      setTimeout(() => URL.revokeObjectURL(url), open ? 60_000 : 1000)
    } catch { viewer?.close(); toast.error('Не удалось загрузить файл. Повторите попытку.') }
    finally { setPending(false) }
  }
  const row = (file: SampleDocumentView | File, index: number) => {
    const isDraft = file instanceof File
    const name = isDraft ? file.name : file.filename
    const removed = !isDraft && controller.draft.removed.includes(file.id)
    return <li key={isDraft ? `draft-${index}` : file.id} className={`${compact ? 'flex flex-wrap items-center gap-x-2 gap-y-1' : 'space-y-1'} rounded-md border border-border p-2 ${removed ? 'bg-muted/30 opacity-70' : 'bg-card'}`}>
      <div className={compact ? 'flex min-w-0 flex-1 basis-40 items-center gap-2' : 'flex items-start gap-2'}><FileText className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden /><span title={name} className={`min-w-0 flex-1 ${compact ? 'truncate' : 'break-all'} text-sm ${removed ? 'line-through' : ''}`}>{name}</span></div>
      <p className="text-xs text-muted-foreground">{Math.max(1, Math.ceil(file.size / 1024))} КБ{isDraft ? ' · Новый файл' : removed ? ' · Будет удалён после сохранения' : ''}</p>
      <div className="flex shrink-0 flex-wrap gap-1">
        {!removed ? <><Button type="button" size="sm" variant="ghost" className="h-7 px-2" disabled={pending} title="Открыть" aria-label={`Открыть ${name}`} onClick={() => void take(file, true)}><ExternalLink className="h-3.5 w-3.5" />{!compact && 'Открыть'}</Button><Button type="button" size="sm" variant="ghost" className="h-7 px-2" disabled={pending} title="Скачать" aria-label={`Скачать ${name}`} onClick={() => void take(file, false)}><Download className="h-3.5 w-3.5" />{!compact && 'Скачать'}</Button></> : null}
        {!disabled ? removed ? <Button type="button" size="sm" variant="ghost" className="h-7 px-2" aria-label={`Отменить удаление ${name}`} onClick={() => controller.restoreRemoved(file.id)}><Undo2 className="h-3.5 w-3.5" />Вернуть</Button> : <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-destructive" title="Удалить" aria-label={`Удалить ${name}`} onClick={() => isDraft ? controller.removePending(field.id, index) : controller.removeSaved(file.id)}><Trash2 className="h-3.5 w-3.5" />{!compact && 'Удалить'}</Button> : null}
      </div>
    </li>
  }
  return <div className="space-y-2">
    {controller.loading ? <p role="status" className="text-xs text-muted-foreground">Загрузка файлов…</p> : null}
    {controller.error ? <p role="alert" className="text-xs text-destructive">Не удалось загрузить файлы. <button type="button" className="underline" onClick={() => void controller.refresh().catch(() => {})}>Повторить</button></p> : null}
    {saved.length || staged.length ? <ul className="space-y-2">{saved.map(row)}{staged.map(row)}</ul> : null}
    {!controller.loading && !saved.length && !staged.length && legacyValue ? <p className="text-xs text-amber-700 dark:text-amber-400">Ранее сохранено только имя: {legacyValue}. Прикрепите файл повторно, чтобы его можно было открыть.</p> : null}
    {!disabled ? <><Input id={`sample-schema-${field.id}`} type="file" multiple accept=".pdf,.docx,.xlsx,.jpg,.jpeg,.png,.webp" disabled={controller.loading || controller.error} onChange={event => { controller.add(field, Array.from(event.target.files ?? [])); event.target.value = '' }} /><p className="text-xs text-muted-foreground">До {field.constraints?.maxFileCount ?? 10} файлов, до {Math.min(field.constraints?.maxFileSizeMb ?? 10, 10)} МБ каждый. {compact ? '' : 'Изменения применятся после сохранения пробы.'}</p></> : null}
  </div>
}
