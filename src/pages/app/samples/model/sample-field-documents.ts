import { attachmentMime, MAX_ATTACHMENT_BYTES, MAX_ATTACHMENT_FILES, MAX_ATTACHMENT_TOTAL_BYTES, type SampleDocumentView } from '../../../../entities/sample'
import type { SampleRegistryField } from './registry-config'

export type SampleFieldFileDraft = { files: Record<string, File[]>; removed: string[] }
export const emptyFieldFileDraft = (): SampleFieldFileDraft => ({ files: {}, removed: [] })

export function documentNames(fieldId: string, saved: readonly SampleDocumentView[], draft: SampleFieldFileDraft): string {
  return [...saved.filter(file => file.fieldId === fieldId && !draft.removed.includes(file.id)).map(file => file.filename), ...(draft.files[fieldId] ?? []).map(file => file.name)].join('; ')
}

export function inspectFieldFiles(field: SampleRegistryField, incoming: readonly File[], saved: readonly SampleDocumentView[], draft: SampleFieldFileDraft): string | null {
  const selected = [...Object.values(draft.files).flat(), ...incoming]
  if (selected.length > MAX_ATTACHMENT_FILES) return `За одно сохранение можно добавить до ${MAX_ATTACHMENT_FILES} файлов.`
  if (selected.reduce((sum, file) => sum + file.size, 0) > MAX_ATTACHMENT_TOTAL_BYTES) return 'Общий размер новых файлов не должен превышать 30 МБ.'
  const count = saved.filter(file => file.fieldId === field.id && !draft.removed.includes(file.id)).length + (draft.files[field.id]?.length ?? 0) + incoming.length
  const maxCount = field.constraints?.maxFileCount ?? MAX_ATTACHMENT_FILES
  if (count > maxCount) return `В поле «${field.label}» можно добавить до ${maxCount} файлов.`
  const limit = Math.min(MAX_ATTACHMENT_BYTES, (field.constraints?.maxFileSizeMb ?? 10) * 1024 * 1024)
  const extensions = field.constraints?.extensions?.toLocaleLowerCase().split(/[,;\s]+/).map(value => value.replace(/^\./, '')).filter(Boolean)
  for (const file of incoming) {
    if (!attachmentMime(file.name, file.type)) return `Формат «${file.name}» не поддерживается. Выберите PDF, DOCX, XLSX, JPG, PNG или WEBP.`
    if (!file.size || file.size > limit) return `Файл «${file.name}» должен быть непустым и не больше ${Math.round(limit / 1024 / 1024)} МБ.`
    if (extensions?.length && !extensions.includes(file.name.split('.').at(-1)?.toLowerCase() ?? '')) return `Для поля «${field.label}» разрешены: ${extensions.join(', ')}.`
  }
  return null
}
