import { describe, expect, it } from 'vitest'
import { Workbook } from 'exceljs'
import { SAMPLE_BATCH_COLUMNS, sampleBatchTemplateCsv } from '../../../../entities/sample'
import { parseSampleBatchFile, readSampleBatchWorkbook } from './batch-file'

function csvFile(text: string) {
  return new File([text], 'samples.csv', { type: 'text/csv' })
}

async function xlsxFile(rows: string[][], formula?: string) {
  const workbook = new Workbook()
  const sheet = workbook.addWorksheet('Регистрация проб')
  rows.forEach((row) => sheet.addRow(row))
  if (formula) sheet.getCell('A2').value = { formula, result: 'hidden' }
  const buffer = await workbook.xlsx.writeBuffer()
  return new File([buffer], 'samples.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}

const header = SAMPLE_BATCH_COLUMNS.map(([, label]) => label)
const values = SAMPLE_BATCH_COLUMNS.map(([key]) => (({
  code: 'Ф-1',
  kind: 'Вода',
  material: 'Пластовая вода',
  field: 'Северное',
  well: '001',
  receivedAt: '11.11.2026',
  location: 'Склад',
} as Record<string, string>)[key] ?? ''))

describe('sample batch files', () => {
  it('reads CSV and XLSX into a preview without requiring storage writes', async () => {
    const csv = await parseSampleBatchFile(csvFile(sampleBatchTemplateCsv() + values.join(';')), [], 101)
    expect(csv.error).toBeUndefined()
    expect(csv.rows[0]?.errors).toEqual([])
    const xlsx = await parseSampleBatchFile(await xlsxFile([header, values]), [], 101)
    expect(xlsx.error).toBeUndefined()
    expect(xlsx.rows[0]?.fields.code).toBe('Ф-1')
    expect(xlsx.rows[0]?.fields.receivedAt).toBe('2026-11-11')
  })

  it('rejects workbook formulas without executing them', async () => {
    const file = await xlsxFile([header, values], '1+1')
    const parsed = await parseSampleBatchFile(file, [], 101)
    expect(parsed.rows[0]?.errors.join(' ')).toContain('Формулы')
    const rows = await readSampleBatchWorkbook(await file.arrayBuffer())
    expect(rows[1]?.cells[0]).toBe('')
  })
})
