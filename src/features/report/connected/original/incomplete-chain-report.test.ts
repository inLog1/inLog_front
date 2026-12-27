import { describe, expect, it } from 'vitest'
import type { AdminPanelGroup, AdminPanelNode, AdminPanelNodeTab } from '../../../../entities/admin/model/types'
import { buildGraphReport } from './graph-report-model'
import { buildSpecimenPathReport } from './report-path-model'
import { reportPathViews } from './report-path-views'
import { pivotReport } from './pivot-report-model'
import { connectSteelReportTabs } from './steel-report-tabs'
import type { Scope } from './connected-report-model'

const field = (id: number, group: number, name: string, extra: Partial<AdminPanelGroup> = {}): AdminPanelGroup => ({
  id, group, structure_element: 0, name_en: name, name_ru: name, type: 'string', ...extra,
})
const node = (id: number, parent: number, name: string, related: number[] = [], extra: Partial<AdminPanelNode> = {}): AdminPanelNode => ({
  id, parent, related_groups: related, organization: 102, name_en: name, name_ru: name, ...extra,
})
const cells = (rows: Array<[number, string]>, type = 'string') => rows.map(([id, value]) => ({ id, value, type }))

function steelScopes(options: { sample?: boolean; trial?: boolean; result?: boolean; secondResult?: boolean; emptyMeasure?: boolean } = {}) {
  const melt = node(3, 0, 'Плавка')
  const sample = node(7, 6, 'Проба', [3])
  const trial = node(8, 7, 'Испытания', [7])
  const result = node(9, 8, 'Результаты испытаний', [8], { demo_report_tab_mode: 'columns' })
  const meltPlant = field(31, 3, 'Предприятие плавки')
  const sampleNumber = field(71, 7, 'Номер')
  const sampleMelt = field(72, 7, 'ID плавка', { type: 'integer', demo_relation_target_id: 3 })
  const trialName = field(81, 8, 'Название')
  const trialSample = field(82, 8, 'ID проба', { type: 'integer', demo_relation_target_id: 7 })
  const resultName = field(91, 9, 'Название')
  const resultTrial = field(92, 9, 'ID испытание', { type: 'integer', demo_relation_target_id: 8 })
  const measure = field(93, 9, 'Предел прочности', { structure_element: 7, type: 'decimal' })
  const scopes: Scope[] = [
    { node: melt, fields: [meltPlant], data: { 'Предприятие плавки': cells([[1, 'ТАГМЕТ'], [2, 'ОМЗ'], [3, 'СТЗ'], [4, 'Новое предприятие']]) } },
    { node: sample, fields: [sampleNumber, sampleMelt], data: options.sample ? { Номер: cells([[14, '№14']]), 'ID плавка': cells([[14, '@record:4']], 'integer') } : { Номер: [], 'ID плавка': [] } },
    { node: trial, fields: [trialName, trialSample], data: options.trial ? { Название: cells([[21, 'Растяжение']]), 'ID проба': cells([[21, '@record:14']], 'integer') } : { Название: [], 'ID проба': [] } },
    { node: result, fields: [resultName, resultTrial, measure], data: options.result ? {
      Название: cells(options.secondResult ? [[31, 'Результат 1'], [32, 'Результат 2']] : [[31, 'Результат 1']]),
      'ID испытание': cells(options.secondResult ? [[31, '@record:21'], [32, '@record:21']] : [[31, '@record:21']], 'integer'),
      '#tab-93': options.emptyMeasure ? [] : cells(options.secondResult ? [[31, '510'], [32, '520']] : [[31, '510']], 'decimal'),
    } : { Название: [], 'ID испытание': [], '#tab-93': [] } },
  ]
  return { scopes, meltPlant, sampleNumber, trialName, resultName, measure }
}

const meltPlants = (report: ReturnType<typeof buildGraphReport>, key: string) =>
  report.rows.map(row => row.values[key]?.value).filter(Boolean).sort()

describe('incomplete related report chains', () => {
  it('keeps four melts when all entities are selected and test results are missing', () => {
    const { scopes, meltPlant, sampleNumber, measure } = steelScopes()
    const onlyMelt = buildGraphReport([scopes[0]], [meltPlant])
    expect(onlyMelt.rows).toHaveLength(4)
    const meltAndSample = buildGraphReport(scopes.slice(0, 2), [meltPlant, sampleNumber])
    expect(meltAndSample.rows).toHaveLength(4)
    const all = buildGraphReport(scopes, [meltPlant, sampleNumber, measure])
    expect(meltPlants(all, '3:0:31')).toEqual(['Новое предприятие', 'ОМЗ', 'СТЗ', 'ТАГМЕТ'])
    expect(all.rows).toHaveLength(4)
    expect(all.rows.every(row => !row.values['9:7:93']?.value)).toBe(true)
  })

  it('keeps a sample without tests and a test without results', () => {
    const withoutTrial = steelScopes({ sample: true })
    const sampleReport = buildGraphReport(withoutTrial.scopes, [withoutTrial.meltPlant, withoutTrial.sampleNumber, withoutTrial.measure])
    expect(meltPlants(sampleReport, '3:0:31')).toEqual(['Новое предприятие', 'ОМЗ', 'СТЗ', 'ТАГМЕТ'])
    expect(sampleReport.rows.some(row => row.values['7:0:71']?.value === '№14' && row.values['3:0:31']?.value === 'Новое предприятие')).toBe(true)

    const withoutResult = steelScopes({ sample: true, trial: true })
    const trialReport = buildGraphReport(withoutResult.scopes, [withoutResult.meltPlant, withoutResult.sampleNumber, withoutResult.trialName, withoutResult.measure])
    expect(meltPlants(trialReport, '3:0:31')).toEqual(['Новое предприятие', 'ОМЗ', 'СТЗ', 'ТАГМЕТ'])
    expect(trialReport.rows.some(row => row.values['8:0:81']?.value === 'Растяжение' && row.values['7:0:71']?.value === '№14')).toBe(true)
  })

  it('does not hide remaining melts after one sample receives a result', () => {
    const { scopes, meltPlant, sampleNumber, measure } = steelScopes({ sample: true, trial: true, result: true })
    const report = buildGraphReport(scopes, [meltPlant, sampleNumber, measure])
    expect(meltPlants(report, '3:0:31')).toEqual(['Новое предприятие', 'ОМЗ', 'СТЗ', 'ТАГМЕТ'])
    const filled = report.rows.find(row => row.values['3:0:31']?.value === 'Новое предприятие')
    expect(filled?.values['7:0:71']?.value).toBe('№14')
    expect(filled?.values['9:7:93']?.value).toBe('510')
    expect(report.rows.filter(row => row.values['3:0:31']?.value !== 'Новое предприятие').every(row => !row.values['9:7:93']?.value)).toBe(true)
  })

  it('keeps several measurements of one sample on that sample only', () => {
    const { scopes, meltPlant, sampleNumber, measure } = steelScopes({ sample: true, trial: true, result: true, secondResult: true })
    const report = buildGraphReport(scopes, [meltPlant, sampleNumber, measure])
    const measured = report.rows.filter(row => row.values['9:7:93']?.value)
    expect(measured.map(row => row.values['9:7:93']?.value).sort()).toEqual(['510', '520'])
    expect(measured.every(row => row.values['7:0:71']?.value === '№14' && row.values['3:0:31']?.value === 'Новое предприятие')).toBe(true)
    expect([...new Set(meltPlants(report, '3:0:31'))]).toEqual(['Новое предприятие', 'ОМЗ', 'СТЗ', 'ТАГМЕТ'])
  })

  it('does not treat a selected measurement column as a presence filter', () => {
    const { scopes, meltPlant, sampleNumber, measure } = steelScopes({ sample: true, trial: true, result: true, emptyMeasure: true })
    const report = buildGraphReport(scopes, [meltPlant, sampleNumber, measure])
    expect(meltPlants(report, '3:0:31')).toEqual(['Новое предприятие', 'ОМЗ', 'СТЗ', 'ТАГМЕТ'])
    expect(report.rows.some(row => row.values['7:0:71']?.value === '№14')).toBe(true)
  })

  it('keeps parent records of a generic chain without steel entity names', () => {
    const area = node(1, 0, 'Area', [], { demo_behavior_profile: 'generic' })
    const pad = node(2, 1, 'Pad', [1], { demo_behavior_profile: 'generic' })
    const hole = node(3, 2, 'Hole', [2], { demo_behavior_profile: 'generic' })
    const specimen = node(4, 3, 'Specimen', [3], { demo_behavior_profile: 'generic' })
    const trial = node(5, 4, 'Trial', [4], { demo_behavior_profile: 'generic' })
    const measurement = node(6, 5, 'Measurement', [5], { demo_behavior_profile: 'generic' })
    const areaName = field(11, 1, 'AreaName')
    const padName = field(21, 2, 'PadName')
    const padArea = field(22, 2, 'PadArea', { type: 'integer', demo_relation_target_id: 1 })
    const holeName = field(31, 3, 'HoleName')
    const holePad = field(32, 3, 'HolePad', { type: 'integer', demo_relation_target_id: 2 })
    const specimenName = field(41, 4, 'SpecimenName')
    const specimenHole = field(42, 4, 'SpecimenHole', { type: 'integer', demo_relation_target_id: 3 })
    const trialName = field(51, 5, 'TrialName')
    const trialSpecimen = field(52, 5, 'TrialSpecimen', { type: 'integer', demo_relation_target_id: 4 })
    const value = field(61, 6, 'Value')
    const measurementTrial = field(62, 6, 'MeasurementTrial', { type: 'integer', demo_relation_target_id: 5 })
    const scopes: Scope[] = [
      { node: area, fields: [areaName], data: { AreaName: cells([[1, 'North'], [2, 'South'], [3, 'East'], [4, 'West']]) } },
      { node: pad, fields: [padName, padArea], data: { PadName: cells([[21, 'Pad-4']]), PadArea: cells([[21, '@record:4']], 'integer') } },
      { node: hole, fields: [holeName, holePad], data: { HoleName: cells([[31, 'H-4']]), HolePad: cells([[31, '@record:21']], 'integer') } },
      { node: specimen, fields: [specimenName, specimenHole], data: { SpecimenName: cells([[41, 'S-4']]), SpecimenHole: cells([[41, '@record:31']], 'integer') } },
      { node: trial, fields: [trialName, trialSpecimen], data: { TrialName: [], TrialSpecimen: [] } },
      { node: measurement, fields: [value, measurementTrial], data: { Value: [], MeasurementTrial: [] } },
    ]
    const report = buildGraphReport(scopes, [areaName, padName, holeName, specimenName, trialName, value])
    expect(report.rows.map(row => row.values['1:0:11']?.value).sort()).toEqual(['East', 'North', 'South', 'West'])
    expect(report.rows.some(row => row.values['4:0:41']?.value === 'S-4' && row.values['1:0:11']?.value === 'West')).toBe(true)
    expect(report.rows.filter(row => row.values['1:0:11']?.value !== 'West').every(row => !row.values['4:0:41']?.value)).toBe(true)
  })

  it('keeps parent rows through path views, specimen reports and pivot grouping', () => {
    const { scopes, meltPlant, sampleNumber, measure } = steelScopes({ sample: true })
    const graph = buildGraphReport(scopes, [meltPlant, sampleNumber, measure])
    expect(graph.rows).toHaveLength(4)
    const pivoted = pivotReport(graph, scopes, [meltPlant, sampleNumber, measure], [])
    expect(pivoted.rows).toHaveLength(4)

    const sample = scopes[1].node
    const result = scopes[3].node
    const tab = { id: 7, group: 9, name_en: 'Strength', name_ru: 'Растяжение' } as AdminPanelNodeTab
    const paths = reportPathViews([sample, result], [tab], [sampleNumber, measure])
    const path = paths[0] ?? { id: 'all', name: '', segments: [], specimenNodeIds: [], tabs: [tab], nodes: [sample, result], columns: [sampleNumber, measure] }
    const built = buildSpecimenPathReport(path, scopes, [], [])
    expect(built.result.rows.length).toBeGreaterThanOrEqual(1)
    expect(built.result.rows.some(row => row.values['7:0:71']?.value === '№14')).toBe(true)
  })

  it('joins a filled measurement tab without dropping samples that have no tab rows', () => {
    const sample = node(1, 0, 'Проба')
    const result = node(2, 1, 'Результаты испытаний', [1], { demo_report_tab_mode: 'columns' })
    const name = field(11, 1, 'Description')
    const source = field(21, 2, 'Source', { structure_element: 7, type: 'integer', demo_relation_target_id: 1 })
    const measure = field(22, 2, 'Microstructure', { structure_element: 7 })
    const scopes: Scope[] = [
      { node: sample, fields: [name], data: { Description: cells([[101, 'Проба А'], [102, 'Проба Б']]) } },
      { node: result, fields: [], data: {} },
    ]
    const entry = {
      tab: { id: 7, group: 2, name_en: 'Micro', name_ru: 'Микроструктура' } as AdminPanelNodeTab,
      source, fields: [source, measure],
      data: { Source: cells([[201, '@record:101']], 'integer'), Microstructure: cells([[201, 'Феррит']]) },
      count: 1,
    }
    connectSteelReportTabs(scopes, [entry])
    const report = buildGraphReport(scopes, [name, measure])
    expect(report.rows.map(row => row.values['1:0:11']?.value).sort()).toEqual(['Проба А', 'Проба Б'])
    expect(report.rows.find(row => row.values['1:0:11']?.value === 'Проба А')?.values['2:7:22']?.value).toBe('Феррит')
    expect(report.rows.find(row => row.values['1:0:11']?.value === 'Проба Б')?.values['2:7:22']?.value ?? '').toBe('')
  })
})
