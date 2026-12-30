import { afterEach, describe, expect, it } from 'vitest'
import { Workbook } from 'exceljs'
import { makeSample } from '../../../../entities/sample/model/fixture'
import { defaultSampleRegistryConfig } from './registry-config'
import { emptyRegistryFilters, registryPage } from './registry-view'
import { registryCellText, registryComparator, registryCsv, registryExportRows, registryXlsx } from './registry-export'
import { SAMPLE_DIRECTORY_LOADING, SAMPLE_DIRECTORY_MISSING, SAMPLE_DIRECTORY_UNAVAILABLE, markSampleDirectoryUnavailable, resetSampleDirectoryCache, setSampleDirectoryLabels } from './catalog-fields'

const t = (key: string) => ({ 'samples.dash': '—' }[key] ?? key)
const fields = defaultSampleRegistryConfig().fields
afterEach(() => resetSampleDirectoryCache())

describe('sample registry exports', () => {
  it('sorts globally before pagination and exports only filtered rows in table order', () => {
    const samples = Array.from({ length: 20 }, (_, i) => makeSample({ id: `${i}`, code: `PRB-2026-${i + 1}`, field: i === 0 ? 'Исключено' : 'Завод' }))
    const filters = { ...emptyRegistryFilters(), search: 'Завод' }
    for (const direction of ['asc', 'desc'] as const) {
      const compare = registryComparator(fields, { fieldId: 'code', direction }, t)
      const first = registryPage(samples, filters, 1, 15, new Set(), new Set(), compare)
      const second = registryPage(samples, filters, 2, 15, new Set(), new Set(), compare)
      expect(first.allRows).toEqual([...first.rows, ...second.rows])
      const columns = ['code', 'field'].map(id => ({ ...fields.find(field => field.id === id)!, visible: true }))
      const result = registryExportRows(first.allRows.map(row => row.sample), columns, t)
      expect(result).toHaveLength(20)
      expect(result.slice(1).map(row => row[0])).toEqual(Array.from({ length: 19 }, (_, i) => `${direction === 'asc' ? i + 2 : 20 - i}`))
      expect(result.slice(1).every(row => row[1] === 'Завод')).toBe(true)
    }
  })

  it('uses visible columns in chosen order and shared cell formatting', () => {
    const sample = makeSample()
    const selected = ['receivedAt', 'code', 'photo'].map(id => ({ ...fields.find(field => field.id === id)!, visible: true }))
    const hidden = { ...fields.find(field => field.id === 'supplier')!, visible: false }
    const rows = registryExportRows([sample], [...selected, hidden], t)
    expect(rows[0]).toEqual(selected.map(field => field.label))
    expect(rows[1]).toEqual(selected.map(field => registryCellText(sample, field, t)))
    expect(rows[1]).toEqual(['18.09.2026', '1', 'Фото не добавлено'])
  })

  it('quotes CSV separators, quotes and newlines and protects spreadsheet formulas', () => {
    expect(registryCsv([['Заголовок'], ['a;"b"\nc'], ['=1+1']])).toBe('\uFEFF"Заголовок"\r\n"a;""b""\nc"\r\n"\'=1+1"')
    expect(registryCsv([['Только заголовок']])).toBe('\uFEFF"Только заголовок"')
  })

  it('writes a real XLSX with the same rows, frozen header and filter', async () => {
    const rows = [['ID', 'Маркировка'], ['4', '=1+1'], ['5', 'Сталь; "20"\nЦех']]
    const blob = await registryXlsx(rows)
    const workbook = new Workbook()
    await workbook.xlsx.load(await blob.arrayBuffer())
    const sheet = workbook.worksheets[0]
    expect(sheet.getSheetValues().slice(1).map(row => (row as string[]).slice(1))).toEqual(rows)
    expect(sheet.getCell('B2').type).toBe(3) // String, never a formula.
    expect(sheet.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 })
    expect(sheet.autoFilter).toBe('A1:B3')
  })

  it('exports renamed directory labels and separates loading, missing and unavailable states', () => {
    const field = { ...fields.find(item => item.id === 'sampleType')!, directoryId: 'dir:101:sample-types' }
    const sample = makeSample({ sampleType: '@directory:entry-1' })
    expect(registryCellText(sample, field, t)).toBe(SAMPLE_DIRECTORY_LOADING)
    setSampleDirectoryLabels('dir:101:sample-types', { 'entry-1': 'Керн скважинный' })
    expect(registryCellText(sample, field, t)).toBe('Керн скважинный')
    setSampleDirectoryLabels('dir:101:sample-types', {})
    expect(registryCellText(sample, field, t)).toBe(SAMPLE_DIRECTORY_MISSING)
    markSampleDirectoryUnavailable('dir:101:sample-types', 101)
    expect(registryCellText(sample, field, t)).toBe(SAMPLE_DIRECTORY_UNAVAILABLE)
  })
})
