import { describe, expect, it } from 'vitest'
import type { AdminPanelGroup, AdminPanelNode, AdminPanelReport, AdminPanelReportTable } from '../../../entities/admin/model/types'
import { STEEL_PIPE_TEMPLATE_ID } from '../../../entities/admin/model/constructor-steel-template'
import { directoryRef } from '../../../entities/admin/model/constructor-refs'
import { reportSelectionNodes } from '../../../features/report/connected/original/report-selection'
import { requiredReportFields } from '../../../features/report/connected/original/report-scope-fields'
import { buildGraphReport } from '../../../features/report/connected/original/graph-report-model'
import { connectSteelReportTabs } from '../../../features/report/connected/original/steel-report-tabs'
import { pivotReport } from '../../../features/report/connected/original/pivot-report-model'
import type { Scope } from '../../../features/report/connected/original/connected-report-model'
import { loginWithPassword } from '../auth/flow'
import { PUBLIC_FIXTURE_PASSWORD } from '../db/constants'
import { createSeed } from '../db/seed'
import { createRecord, listFields, listNodes } from '../constructor/service'
import { applyConstructorTemplate } from '../constructor/templates'
import { combinedConstructorData } from './service'

function tableOf(state: ReturnType<typeof createSeed>, token: string, org: number, body: unknown) {
  const response = combinedConstructorData(state, token, org, body)
  expect(response.status).toBe(200)
  const table: AdminPanelReportTable = {}
  for (const report of response.body as AdminPanelReport[]) for (const object of report.data.objects) {
    for (const [name, cell] of Object.entries(object.data)) (table[name] ??= []).push({ id: object.id, value: cell.value, type: cell.type })
  }
  return table
}

describe('steel constructor report with incomplete chains', () => {
  it('keeps four melts in a full report before test results exist and after one sample is registered', () => {
    const login = loginWithPassword(createSeed(), 'owner@example.test', PUBLIC_FIXTURE_PASSWORD)
    const token = (login.body as { access_token: string }).access_token
    const applied = applyConstructorTemplate(login.state, token, 102, STEEL_PIPE_TEMPLATE_ID)
    expect(applied.status, JSON.stringify(applied.body)).toBe(201)
    const node = (key: string) => applied.state.constructorNodes.find(item => item.organizationId === 102 && item.templateKey === key)!
    const field = (nodeId: number, name: string) => applied.state.constructorFields.find(item => item.nodeId === nodeId && (item.nameEn === name || item.nameRu === name) && item.tabId == null)!
    const meltNode = node('steel-node-3')
    const plantNode = node('steel-node-1')
    const productNode = node('steel-node-6')
    const sampleNode = node('steel-node-7')
    const meltNumber = field(meltNode.id, 'Description')
    let state = applied.state
    const meltIds: number[] = []
    for (const number of ['H-1', 'H-2', 'H-3', 'H-4']) {
      const created = createRecord(state, token, 102, { group: meltNode.id, data: { Description: { type: 'string', value: number } } })
      expect(created.status, JSON.stringify(created.body)).toBe(201)
      state = created.state
      meltIds.push((created.body as { id: number }).id)
    }
    const reportOf = (current: typeof state) => {
      const nodes = listNodes(current, token, 102).body as AdminPanelNode[]
      const fields = listFields(current, token, 102, {}).body as AdminPanelGroup[]
      const tabs = nodes.flatMap(item => (item.pre_made_structure_elements ?? []).map(tab => ({ ...tab, parent_node: item.id })))
      const selected = reportSelectionNodes(nodes, nodes, tabs)
      const tabFields = tabs.flatMap(tab => listFields(current, token, 102, { structureElement: tab.id }).body as AdminPanelGroup[])
      const columns = [...fields.filter(item => !item.structure_element), ...tabFields]
      const scopes: Scope[] = selected.map(scope => {
        const ownFields = fields.filter(item => item.group === scope.id && !item.structure_element)
        const ids = [...new Set([...requiredReportFields(scope, ownFields, selected).map(item => item.id), ...ownFields.map(item => item.id)])]
        return { node: scope, fields: ownFields, data: tableOf(current, token, 102, [{ group: scope.id, fields: ids }]) }
      })
      const tabResults = tabs.map(tab => {
        const own = tabFields.filter(item => item.structure_element === tab.id)
        const data = own.length ? tableOf(current, token, 102, [{ element: tab.id, fields: own.map(item => item.id) }]) : {}
        return { tab, source: own.find(item => item.demo_relation_target_id != null), fields: own, data, count: new Set(Object.values(data).flatMap(items => items.map(item => item.id))).size }
      })
      connectSteelReportTabs(scopes, tabResults)
      return { scopes, columns, meltNumberId: meltNumber.id, report: buildGraphReport(scopes, columns) }
    }
    const emptyChain = reportOf(state)
    expect(buildGraphReport(emptyChain.scopes.filter(scope => scope.node.id === meltNode.id), [emptyChain.columns.find(item => item.id === meltNumber.id)!]).rows).toHaveLength(4)
    const visible = (report: typeof emptyChain.report) => [...new Set(report.rows.flatMap(row => row.recordIds?.[meltNode.id] != null ? [row.recordIds[meltNode.id]] : []))].sort((a, b) => a - b)
    expect(visible(emptyChain.report)).toEqual([...meltIds].sort((a, b) => a - b))
    expect(pivotReport(emptyChain.report, emptyChain.scopes, emptyChain.columns, []).rows.length).toBeGreaterThanOrEqual(4)

    const plant = createRecord(state, token, 102, { group: plantNode.id, data: { Description: { type: 'string', value: 'Завод тест' } } })
    expect(plant.status, JSON.stringify(plant.body)).toBe(201)
    const plantId = (plant.body as { id: number }).id
    const productLink = field(productNode.id, 'ID завод-заказчик')
    const productMelt = field(productNode.id, 'ID плавка')
    const product = createRecord(plant.state, token, 102, {
      group: productNode.id,
      data: {
        [productLink.nameEn]: { type: 'integer', value: `@record:${plantId}` },
        [productMelt.nameEn]: { type: 'integer', value: `@record:${meltIds[3]}` },
        Description: { type: 'string', value: 'Изделие тест' },
      },
    })
    expect(product.status, JSON.stringify(product.body)).toBe(201)
    const sampleType = field(sampleNode.id, 'Тип пробы')
    const sampleKind = field(sampleNode.id, 'Вид пробы')
    const sampleProduct = field(sampleNode.id, 'ID Труба')
    const entry = (directoryId: string | null | undefined, label: string) => product.state.directoryEntries.find(item => item.directoryId === directoryId && Object.values(item.values).includes(label))!
    const sample = createRecord(product.state, token, 102, {
      group: sampleNode.id,
      data: {
        [sampleType.nameEn]: { type: 'dropdown', value: directoryRef(entry(sampleType.directoryId, 'Патрубок').id) },
        [sampleKind.nameEn]: { type: 'dropdown', value: directoryRef(entry(sampleKind.directoryId, 'Первичная').id) },
        [sampleProduct.nameEn]: { type: 'integer', value: `@record:${(product.body as { id: number }).id}` },
        Description: { type: 'string', value: '№14' },
      },
    })
    expect(sample.status, JSON.stringify(sample.body)).toBe(201)
    const withSample = reportOf(sample.state)
    expect(visible(withSample.report)).toEqual([...meltIds].sort((a, b) => a - b))
    expect(withSample.report.rows.some(row => row.recordIds?.[sampleNode.id] === (sample.body as { id: number }).id && row.recordIds?.[meltNode.id] === meltIds[3])).toBe(true)
  })
})
