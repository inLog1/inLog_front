import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { AdminPanelGroup, AdminPanelNode } from '../../../../entities/admin/model/types'
import type { Scope } from './connected-report-model'
import { pivotReport, type ReportView } from './pivot-report-model'
import { filterReportRows, reportFilterOptions } from '../report-filters'
import GroupedReportTable from './GroupedReportTable'

const field = (id: number, name_en: string, name_ru: string, type: AdminPanelGroup['type'] = 'string'): AdminPanelGroup => ({ id, group: 17, structure_element: 0, name_en, name_ru, type })
const fields = [field(1, 'Parameter', 'Показатель'), field(2, 'Object ID', 'ID керн'), field(3, 'Parameter type', 'Тип', 'dropdown'), field(4, 'Saturation fluid', 'Флюид насыщения', 'dropdown'), field(5, 'Value', 'Значение', 'decimal')]
const view = (id: number, name: string): ReportView => ({ id, group: 17, name, discriminator: 'Parameter', anchor: 'Object ID', headers: ['Исследования · Стандартные', `Параметры · ${name}`], matches: value => value === name })
const views = [view(20, 'Пористость'), view(21, 'Проницаемость')]
const selected = views.flatMap(item => fields.slice(2).map(column => ({ ...column, parent_tab: item.id, name_ru: column.id === 3 ? `Тип ${item.name}` : column.name_ru })))
const base = { columns: [{ key: '5:0:9', label: 'Проба · Название', headers: ['Проба', '', 'Название'] }], rows: [
  { id: 101, field: '', pad: '', unresolved: false, values: { '5:0:9': { value: 'GFD23', type: 'string' } } },
  { id: 102, field: '', pad: '', unresolved: false, values: { '5:0:9': { value: 'GFD23', type: 'string' } } },
  { id: 103, field: '', pad: '', unresolved: false, values: { '5:0:9': { value: 'FG56', type: 'string' } } },
  { id: 104, field: '', pad: '', unresolved: false, values: { '5:0:9': { value: 'FG56', type: 'string' } } },
  { id: 999, field: '', pad: '', unresolved: false, values: { '5:0:9': { value: 'FD27', type: 'string' } } },
], unlinked: [] }
const data = (extras = false): Scope => {
  const rows = [
    [101, 'Пористость', '@record:11', 'Эффективная', 'Керосин', '0.12'],
    [102, 'Проницаемость', '@record:11', 'Эффективная', 'Гелий', '1200'],
    [103, 'Пористость', '@record:22', 'Динамическая', 'Гелий', '0.23'],
    [104, 'Проницаемость', '@record:22', 'Эффективная', 'Азот', '875'],
    ...(extras ? [[105, 'Пористость', '@record:11', 'Динамическая', 'Гелий', '0.44']] : []),
  ] as [number, string, string, string, string, string][]
  return { node: { id: 17, parent: 16, organization: 101, name_en: 'Study results', name_ru: 'Параметры', related_groups: [] } as AdminPanelNode, fields, data: Object.fromEntries(fields.map((f, index) => [f.name_en, rows.map(row => ({ id: row[0], value: String(row[index + 1]), type: f.type }))])) }
}
const poreType = '17:view:20:3', poreFluid = '17:view:20:4', poreValue = '17:view:20:5', flowValue = '17:view:21:5'

describe('grouped report', () => {
  it('places four independent results in two linked rows with distinct grouped columns', () => {
    const report = pivotReport(base, [data()], selected, views)
    expect(report.rows.map(row => row.id)).toEqual([11, 22])
    expect(report.rows[0].values[poreValue].value).toBe('0.12')
    expect(report.rows[0].values[flowValue].value).toBe('1200')
    expect(report.rows[1].values[poreValue].value).toBe('0.23')
    expect(report.rows[1].values[flowValue].value).toBe('875')
    expect(new Set(report.columns.map(column => column.key)).size).toBe(report.columns.length)
    const html = renderToStaticMarkup(<GroupedReportTable result={report} />)
    expect(html).toContain('Перейти к разделу отчёта')
    expect(html).toContain('Исследования · Стандартные')
    expect(html).toContain('Параметры · Пористость')
    expect(html).toContain('Параметры · Проницаемость')
    expect(html).toContain('GFD23')
    expect(html).not.toContain('FD27')
  })
  it('keeps repeated measurements aligned and filters each measurement as a unit', () => {
    const repeated = { ...base, rows: [...base.rows, { ...base.rows[0], id: 105 }] }
    const report = pivotReport(repeated, [data(true)], selected, views)
    expect(report.rows[0].values[poreValue].items?.map(item => item.value)).toEqual(['0.12', '0.44'])
    const typeFilter = { kind: 'choice' as const, values: ['Эффективная'] }
    const fluidFilter = { kind: 'choice' as const, values: ['Гелий'] }
    expect(filterReportRows(report, { [poreType]: typeFilter, [poreFluid]: fluidFilter })).toEqual([])
    expect(reportFilterOptions(report, { [poreType]: typeFilter }, poreFluid)).toEqual(['Керосин'])
    const html = renderToStaticMarkup(<GroupedReportTable result={report} />)
    expect(html).toContain('1. ')
    expect(html).toContain('2. ')
  })
  it('does not combine an unresolved numeric identifier with a linked record', () => {
    const scope = data()
    scope.data['Object ID'][0].value = '11'
    const original = { ...base, unlinked: [{ node: 'Параметры', count: 2 }] }
    const report = pivotReport(original, [scope], selected, views)
    expect(report.rows.find(row => row.id === 11)?.values[poreValue]).toBeUndefined()
    expect(report.rows.find(row => row.id === 11)?.values[flowValue].value).toBe('1200')
    expect(report.unlinked).toEqual([{ node: 'Параметры', count: 3 }])
    expect(original.unlinked).toEqual([{ node: 'Параметры', count: 2 }])
  })
  it('keeps a linked record when only one selected view has a measurement', () => {
    const report = pivotReport({ ...base, rows: base.rows.filter(row => row.id !== 102) }, [data()], selected, views)
    const row = report.rows.find(item => item.id === 11)!
    expect(row.values[poreValue].value).toBe('0.12')
    expect(row.values[flowValue]).toBeUndefined()
    expect(report.rows).toHaveLength(2)
  })
})

