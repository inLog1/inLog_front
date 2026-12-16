import { format, isValid, parseISO } from 'date-fns'
import { DATE_VIEW_FORMAT } from '../config/constants'

/** Files in the demo can be stored as a filename or as a serialized attachment. */
export function reportFile(value: string): { href: string; name?: string } | null {
  let href = value, name: string | undefined
  try {
    const item: unknown = JSON.parse(value)
    if (!item || typeof item !== 'object' || typeof (item as { url?: unknown }).url !== 'string') return null
    href = (item as { url: string }).url
    const filename = (item as { name?: unknown }).name
    if (typeof filename === 'string' && filename) name = filename
  } catch { /* Existing values can be plain URLs or filenames. */ }
  if (!/^(?:data:|https?:\/\/)/i.test(href)) return null
  return { href, name }
}

export function reportDate(value: string): string {
  if (!value) return '—'
  const date = parseISO(value)
  return isValid(date) ? format(date, DATE_VIEW_FORMAT) : value
}
