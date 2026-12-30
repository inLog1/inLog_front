import { displaySampleStage, displayWell, sampleInspectionStoredValue, sampleStageStoredValue, sampleTypeOf, type Sample } from '../../../../entities/sample'
import { displaySampleDirectoryValue } from './catalog-fields'
import { sampleCatalogLabel } from './catalog-sync'
import { sampleDay } from './display'
import { SAMPLE_INSPECTION_MESSAGE_KEY, SAMPLE_STAGE_MESSAGE_KEY, sampleTypeMessageKey } from './labels'
import { sampleNumericId, type SampleRegistryField } from './registry-config'

export type RegistrySort = { fieldId: string; direction: 'asc' | 'desc' }
type Translate = (key: string) => string

export function registryCellValue(sample: Sample, field: SampleRegistryField): string {
  if (field.id === 'photo') return sample.photo ?? ''
  if (field.id === 'code') return sampleNumericId(sample) || sample.code
  if (sample.documentFieldValues && field.id in sample.documentFieldValues) return sample.documentFieldValues[field.id]
  const raw = field.id === 'stage'
    ? sampleStageStoredValue(sample) ?? ''
    : field.id === 'inspection'
      ? sampleInspectionStoredValue(sample)
      : field.id.startsWith('custom-') ? (sample.customValues ?? {})[field.id] ?? '' : String(sample[field.id as keyof Sample] ?? '')
  return field.directoryId ? displaySampleDirectoryValue(field.directoryId, raw) : raw
}

/** Shared with the table so exports keep the same labels and date formatting. */
export function registryCellText(sample: Sample, field: SampleRegistryField, t: Translate): string {
  const value = registryCellValue(sample, field)
  const dash = t('samples.dash')
  if (field.id === 'photo') return value ? 'Фото добавлено' : 'Фото не добавлено'
  if (field.id === 'stage') {
    const raw = field.directoryId ? displaySampleDirectoryValue(field.directoryId, sampleStageStoredValue(sample) ?? '') : (sample.stage ?? '')
    const stage = displaySampleStage((raw || undefined) as Sample['stage'] | undefined)
    const key = stage ? SAMPLE_STAGE_MESSAGE_KEY[stage] : undefined
    return key ? t(key) : stage || t('samples.stage.unspecified')
  }
  if (field.id === 'inspection') {
    const inspection = field.directoryId ? displaySampleDirectoryValue(field.directoryId, sampleInspectionStoredValue(sample)) : sample.inspection
    return SAMPLE_INSPECTION_MESSAGE_KEY[inspection] ? t(SAMPLE_INSPECTION_MESSAGE_KEY[inspection]) : inspection
  }
  if (field.id === 'sampleType') {
    const type = displaySampleDirectoryValue(field.directoryId, sampleTypeOf(sample))
    const key = sampleTypeMessageKey(type)
    return key ? t(key) : type
  }
  if (field.id === 'collectedAt' || field.id === 'receivedAt') return sampleDay(value, dash)
  if (field.id === 'well') return displayWell(sample.well)
  return value.trim() || dash
}

export function registryComparator(fields: readonly SampleRegistryField[], sort: RegistrySort | null, t: Translate) {
  const field = fields.find(item => item.id === sort?.fieldId && item.visible && item.sortable)
  if (!field || !sort) return undefined
  return (left: Sample, right: Sample) => {
    const a = registryCellText(left, field, t)
    const b = registryCellText(right, field, t)
    const result = (field.filterType ?? field.type) === 'number'
      ? (Number(registryCellValue(left, field)) || 0) - (Number(registryCellValue(right, field)) || 0)
      : (field.filterType ?? field.type) === 'date'
        ? registryCellValue(left, field).localeCompare(registryCellValue(right, field))
        : a.localeCompare(b, 'ru', { numeric: true, sensitivity: 'base' })
    return sort.direction === 'asc' ? result : -result
  }
}

export function registryExportRows(samples: readonly Sample[], fields: readonly SampleRegistryField[], t: Translate): string[][] {
  const columns = fields.filter(field => field.visible)
  return [columns.map(sampleCatalogLabel), ...samples.map(sample => columns.map(field => registryCellText(sample, field, t)))]
}

export function registryCsv(rows: readonly (readonly string[])[]): string {
  // Prevent spreadsheet applications from interpreting user text as formulas.
  const escape = (value: string) => `"${(/^[\s]*[=+@-]/.test(value) ? `'${value}` : value).replaceAll('"', '""')}"`
  return `\uFEFF${rows.map(row => row.map(escape).join(';')).join('\r\n')}`
}

export async function registryXlsx(rows: readonly (readonly string[])[]): Promise<Blob> {
  const { Workbook } = await import('exceljs')
  const workbook = new Workbook()
  const sheet = workbook.addWorksheet('Реестр проб')
  rows.forEach(row => sheet.addRow([...row]))
  sheet.views = [{ state: 'frozen', ySplit: 1 }]
  if (rows[0]?.length) {
    sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: rows.length, column: rows[0].length } }
    sheet.getRow(1).font = { bold: true }
    sheet.columns.forEach((column, index) => {
      column.width = rows.reduce((width, row) => Math.min(50, Math.max(width, (row[index] ?? '').length + 2)), 14)
    })
  }
  const buffer = await workbook.xlsx.writeBuffer()
  return new Blob([new Uint8Array(buffer)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}

export function downloadRegistryFile(blob: Blob, format: 'csv' | 'xlsx') {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `реестр-проб-${new Date().toISOString().slice(0, 10)}.${format}`
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
