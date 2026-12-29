import {
  inspectBatchFileSize,
  parseSampleBatchCsv,
  sampleBatchImportFields,
  sampleBatchTemplateCsv,
  sampleBatchTemplateRows,
  validateSampleBatchRows,
  type Sample,
  type SampleBatchContext,
  type SampleBatchInputRow,
  type SampleBatchResult,
} from '../../../../entities/sample'
import type { SampleRegistryConfig } from './registry-config'

export function sampleBatchExtraLabels(config?: SampleRegistryConfig): string[] {
  return sampleBatchImportFields(config).map((field) => field.label)
}

export function downloadSampleBatchTemplate(config: SampleRegistryConfig | undefined, format: 'csv' | 'xlsx') {
  const extra = sampleBatchExtraLabels(config)
  if (format === 'csv') {
    const blob = new Blob([sampleBatchTemplateCsv(extra)], { type: 'text/csv;charset=utf-8' })
    triggerDownload(blob, 'шаблон-регистрации-проб.csv')
    return Promise.resolve()
  }
  return sampleBatchTemplateXlsx(extra).then((blob) => triggerDownload(blob, 'шаблон-регистрации-проб.xlsx'))
}

async function sampleBatchTemplateXlsx(extraLabels: readonly string[]): Promise<Blob> {
  const { Workbook } = await import('exceljs')
  const workbook = new Workbook()
  const sheet = workbook.addWorksheet('Регистрация проб')
  const rows = sampleBatchTemplateRows(extraLabels)
  rows.forEach((row) => sheet.addRow(row))
  sheet.views = [{ state: 'frozen', ySplit: 1 }]
  sheet.getRow(1).font = { bold: true }
  sheet.columns.forEach((column, index) => {
    column.width = Math.min(36, Math.max(16, (rows[0]?.[index] ?? '').length + 2))
  })
  const buffer = await workbook.xlsx.writeBuffer()
  return new Blob([new Uint8Array(buffer)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function cellText(value: unknown): string {
  if (value == null) return ''
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const year = value.getUTCFullYear()
    const month = String(value.getUTCMonth() + 1).padStart(2, '0')
    const day = String(value.getUTCDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
  }
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE'
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'object') {
    const record = value as { text?: unknown; richText?: Array<{ text?: string }>; result?: unknown; formula?: unknown; sharedFormula?: unknown }
    if (record.formula != null || record.sharedFormula != null) return ''
    if (typeof record.text === 'string') return record.text.trim()
    if (Array.isArray(record.richText)) return record.richText.map((part) => part.text ?? '').join('').trim()
  }
  return String(value).trim()
}

function formulaCell(cell: { formula?: unknown; type?: number; value?: unknown }): boolean {
  if (cell.formula) return true
  if (cell.type === 6) return true
  const value = cell.value
  return Boolean(value && typeof value === 'object' && ('formula' in value || 'sharedFormula' in value))
}

export async function readSampleBatchWorkbook(buffer: ArrayBuffer): Promise<SampleBatchInputRow[]> {
  const { Workbook } = await import('exceljs')
  const workbook = new Workbook()
  await workbook.xlsx.load(buffer)
  const sheet = workbook.worksheets[0]
  if (!sheet) throw new Error('В книге нет листа с пробами.')
  const rows: SampleBatchInputRow[] = []
  sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    const cells: string[] = []
    const errors: string[] = []
    const width = Math.max(row.cellCount, sheet.columnCount)
    for (let column = 1; column <= width; column += 1) {
      const cell = row.getCell(column)
      if (formulaCell(cell)) {
        errors.push('Формулы в XLSX не выполняются и не принимаются')
        cells.push('')
        continue
      }
      cells.push(cellText(cell.value ?? cell.text))
    }
    while (cells.length && !cells[cells.length - 1]) cells.pop()
    rows.push({ cells, line: rowNumber, errors: errors.length ? [...new Set(errors)] : undefined })
  })
  return rows
}

export async function parseSampleBatchFile(
  file: File,
  current: readonly Sample[],
  organizationId: number,
  context?: SampleBatchContext,
): Promise<SampleBatchResult & { csv?: string; inputRows?: SampleBatchInputRow[] }> {
  if (inspectBatchFileSize(file.size) !== 'ok') return { rows: [], error: 'Файл больше 2 МБ.' }
  const name = file.name.toLocaleLowerCase('ru')
  if (name.endsWith('.csv') || file.type === 'text/csv') {
    const csv = await file.text()
    if (inspectBatchFileSize(new TextEncoder().encode(csv).byteLength) !== 'ok') return { rows: [], error: 'Файл больше 2 МБ.' }
    try {
      const inputRows = parseSampleBatchCsv(csv)
      return { ...validateSampleBatchRows(inputRows, current, organizationId, context), csv, inputRows }
    } catch (error) {
      return { rows: [], error: error instanceof Error ? error.message : 'Не удалось прочитать файл.' }
    }
  }
  if (name.endsWith('.xlsx') || file.type.includes('spreadsheetml')) {
    try {
      const inputRows = await readSampleBatchWorkbook(await file.arrayBuffer())
      const csv = rowsToCsv(inputRows)
      return { ...validateSampleBatchRows(inputRows, current, organizationId, context), csv, inputRows }
    } catch (error) {
      return { rows: [], error: error instanceof Error ? error.message : 'Не удалось прочитать XLSX.' }
    }
  }
  return { rows: [], error: 'Выберите файл CSV или XLSX.' }
}

function rowsToCsv(rows: readonly SampleBatchInputRow[]): string {
  const escape = (value: string) => `"${value.replaceAll('"', '""')}"`
  return `\uFEFF${rows.map((row) => row.cells.map(escape).join(';')).join('\r\n')}`
}

export function applySampleBatchDirectoryChoices(
  result: SampleBatchResult,
  choices: Record<number, Record<string, string>>,
): SampleBatchResult {
  return {
    ...result,
    rows: result.rows.map((row) => {
      const selected = choices[row.line]
      if (!selected) return row
      return { ...row, fields: { ...row.fields, ...selected } }
    }),
  }
}
