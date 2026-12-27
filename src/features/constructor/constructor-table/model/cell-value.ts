import { format } from 'date-fns'
import type { AdminPanelGroup } from '../../../../entities/admin/model/types'
import { parseDirectoryRef, parseRecordRef } from '../../../../entities/admin/model/constructor-refs'

export function constructorCellValue(fieldType: AdminPanelGroup['type'], field: unknown): string {
  if (typeof field === 'string' && (parseRecordRef(field) != null || parseDirectoryRef(field) != null)) return field
  if (fieldType === 'integer') {
    const numberValue = typeof field === 'number' ? field : Number(field)
    return Number.isFinite(numberValue) ? String(numberValue) : ''
  }
  if (fieldType === 'date') {
    if (field instanceof Date) return format(field, 'yyyy-MM-dd')
    return typeof field === 'string' ? field.slice(0, 10) : ''
  }
  if (fieldType === 'file') {
    if (field && typeof field === 'object' && 'name' in field) {
      const name = String((field as { name?: unknown }).name ?? '')
      return name.startsWith('blob:') ? '' : name
    }
    return typeof field === 'string' && !field.startsWith('blob:') ? field : ''
  }
  return field == null ? '' : String(field)
}
