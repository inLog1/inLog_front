import { isCalendarDate, valueOccupied } from './rules'
import type { PersonnelField, PersonnelFieldConstraints, PersonnelValue } from './types'

const STRING_TYPES = new Set(['text', 'textarea', 'phone', 'email', 'directory', 'file', 'photo'])

export function stringTypesCompatible(left: string, right: string): boolean {
  if (left === right) return true
  const textual = new Set(['text', 'textarea', 'phone', 'email'])
  return textual.has(left) && textual.has(right)
}

export type FileMeta = { name: string; mime: string; size: number }

export function parseFileMeta(raw: string): FileMeta | null {
  try {
    const parsed = JSON.parse(raw) as { name?: unknown; mime?: unknown; size?: unknown }
    if (typeof parsed.name !== 'string' || !parsed.name.trim() || parsed.name.length > 180) return null
    if (typeof parsed.mime !== 'string' || parsed.mime.length > 120) return null
    if (typeof parsed.size !== 'number' || !Number.isFinite(parsed.size) || parsed.size < 0) return null
    return { name: parsed.name.trim(), mime: parsed.mime, size: parsed.size }
  } catch {
    return null
  }
}

export function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : ''
}

function allowedExtensions(list: string | null | undefined): string[] {
  if (!list) return []
  return list.split(/[,;\s]+/).map((item) => item.trim().toLowerCase().replace(/^\./, '')).filter(Boolean)
}

function emailOk(value: string, max: number): boolean {
  if (value.length > max || /\s/.test(value)) return false
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}

function phoneOk(value: string, mask: string | null | undefined): boolean {
  if (mask && mask.trim()) {
    const pattern = mask.trim()
    if (value.length !== pattern.length) return false
    for (let index = 0; index < pattern.length; index += 1) {
      const expected = pattern[index]
      const actual = value[index]
      if (expected === '#') {
        if (!/\d/.test(actual ?? '')) return false
      } else if (actual !== expected) return false
    }
    return true
  }
  if (!/^[+\d()\-\s]+$/.test(value)) return false
  const digits = value.replace(/\D/g, '')
  return digits.length >= 10 && digits.length <= 15
}

function dateOrder(
  value: string,
  constraints: PersonnelFieldConstraints | undefined,
  peers: Record<string, PersonnelValue>,
): boolean {
  const otherId = constraints?.compareDateFieldId
  const op = constraints?.compareDateOp
  if (!otherId || (op !== 'gte' && op !== 'lte')) return true
  const other = peers[otherId]
  if (typeof other !== 'string' || !isCalendarDate(other)) return true
  if (op === 'gte') return value >= other
  return value <= other
}

/**
 * Parses one field. An unchanged stored value keeps its text even when a newer rule would reject it.
 * A new or edited value must satisfy the current rule.
 */
export function parseFieldValue(
  field: PersonnelField,
  raw: unknown,
  previous: PersonnelValue | undefined,
  peers: Record<string, PersonnelValue>,
): { value: PersonnelValue } | { error: string } {
  if (raw == null || raw === '') {
    return { value: field.type === 'checkbox' ? false : null }
  }
  const constraints = field.constraints
  const unchanged = sameStored(previous, raw, field)

  if (field.type === 'text' || field.type === 'textarea' || field.type === 'phone' || field.type === 'email' || field.type === 'directory' || field.type === 'file' || field.type === 'photo') {
    if (typeof raw !== 'string') return { error: 'invalid_value' }
    const trimmed = raw.trim()
    if (!trimmed) return { value: null }
    if (unchanged) return { value: trimmed }
    const fallbackMax = field.type === 'textarea' ? 4000 : field.type === 'email' ? 254 : 300
    const max = constraints?.maxLength ?? constraints?.maxEmailLength ?? fallbackMax
    if (trimmed.length > max) return { error: 'invalid_value' }
    if ((field.type === 'email' || field.key === 'email' || constraints?.validateEmailFormat) && !emailOk(trimmed, max)) {
      return { error: 'invalid_value' }
    }
    if (field.type === 'phone' && !phoneOk(trimmed, constraints?.phoneMask)) return { error: 'invalid_value' }
    if (field.type === 'file' || field.type === 'photo') {
      const meta = parseFileMeta(trimmed)
      if (!meta) return { error: 'invalid_value' }
      const maxMb = field.type === 'photo' ? constraints?.maxPhotoSizeMb : constraints?.maxFileSizeMb
      if (maxMb != null && meta.size > maxMb * 1024 * 1024) return { error: 'invalid_value' }
      const extensions = allowedExtensions(field.type === 'photo' ? constraints?.photoFormats ?? constraints?.extensions : constraints?.extensions)
      const extension = extensionOf(meta.name)
      if (extensions.length > 0 && !extensions.includes(extension)) return { error: 'invalid_value' }
    }
    return { value: trimmed }
  }
  if (field.type === 'number') {
    if (typeof raw !== 'number' || !Number.isFinite(raw)) return { error: 'invalid_value' }
    if (unchanged) return { value: raw }
    if (constraints?.integer && !Number.isInteger(raw)) return { error: 'invalid_value' }
    if (constraints?.min != null && raw < constraints.min) return { error: 'invalid_value' }
    if (constraints?.max != null && raw > constraints.max) return { error: 'invalid_value' }
    return { value: raw }
  }
  if (field.type === 'date') {
    if (typeof raw !== 'string' || !isCalendarDate(raw)) return { error: 'invalid_value' }
    if (unchanged) return { value: raw }
    if (constraints?.minDate && raw < constraints.minDate) return { error: 'invalid_value' }
    if (constraints?.maxDate && raw > constraints.maxDate) return { error: 'invalid_value' }
    if (!dateOrder(raw, constraints, peers)) return { error: 'date_order' }
    return { value: raw }
  }
  if (field.type === 'checkbox') {
    if (typeof raw !== 'boolean') return { error: 'invalid_value' }
    return { value: raw }
  }
  return { error: 'invalid_value' }
}

function sameStored(previous: PersonnelValue | undefined, raw: unknown, field: PersonnelField): boolean {
  if (!valueOccupied(previous) && previous !== false) return false
  if (STRING_TYPES.has(field.type)) return typeof previous === 'string' && typeof raw === 'string' && previous === raw.trim()
  return previous === raw
}

export function previewValue(field: PersonnelField): PersonnelValue {
  if (field.type === 'checkbox') return false
  if (field.type === 'number') return field.constraints?.min ?? 1
  if (field.type === 'date') return '2026-06-01'
  if (field.type === 'email' || field.key === 'email') return 'person@example.test'
  if (field.type === 'phone' || field.key === 'mobile-phone' || field.key === 'work-phone') return '+7 900 000-00-00'
  if (field.type === 'textarea') return 'Пример текста'
  if (field.type === 'file' || field.type === 'photo') {
    return JSON.stringify({ name: field.type === 'photo' ? 'photo.png' : 'file.pdf', mime: field.type === 'photo' ? 'image/png' : 'application/pdf', size: 1200 })
  }
  if (field.type === 'directory') return ''
  return 'Пример'
}
