import type { AdminPanelGroup, AdminPanelNode, AdminPanelReportTable } from '../../../../entities/admin/model/types'
import { linkedId } from './record-links'

export type Scope = { node: AdminPanelNode; fields: AdminPanelGroup[]; data: AdminPanelReportTable }
export type ConnectedRow = { id: number; field: string; pad: string; unresolved: boolean; recordIds?: Record<number, number>; values: Record<string, { value: string; type: string; items?: { id: number; value: string }[] }> }
export type ReportFilterKind = 'text' | 'number' | 'date' | 'choice' | 'file'
export type ConnectedResult = { rows: ConnectedRow[]; columns: { key: string; label: string; filterKind?: ReportFilterKind; headers?: string[]; groupKey?: string }[] }
type Cell = { value: string; type: string }
type RecordRow = { id: number; cells: Record<string, Cell> }

export function identifyField(fields: AdminPanelGroup[], english: string, russian: string): AdminPanelGroup | undefined {
  return fields.find(f => !f.structure_element && (f.name_en?.trim().toLowerCase() === english || f.name_ru?.trim().toLowerCase() === russian))
}
export function displayLabel(field: AdminPanelGroup) { return field.name_en || field.name_ru }
function records(data: AdminPanelReportTable): RecordRow[] {
  const rows = new Map<number, RecordRow>()
  for (const [name, items] of Object.entries(data)) for (const item of items) {
    const row = rows.get(item.id) ?? { id: item.id, cells: {} }
    row.cells[name] = { value: item.value, type: item.type }
    rows.set(item.id, row)
  }
  return [...rows.values()]
}
function value(row: RecordRow | undefined, field: AdminPanelGroup | undefined): string {
  return row && field ? row.cells[displayLabel(field)]?.value ?? '' : ''
}
function resolve(parentRows: RecordRow[], identifier: AdminPanelGroup | undefined, reference: string): RecordRow | undefined {
  const id = linkedId(reference)
  if (id != null) return parentRows.find(row => row.id === id)
  const matches = parentRows.filter(row => !!reference && value(row, identifier) === reference)
  return matches.length === 1 ? matches[0] : undefined
}
export function buildConnectedReport(scopes: Scope[], selected: AdminPanelGroup[]): ConnectedResult {
  const source = scopes.map(scope => records(scope.data))
  const identifiers = scopes.map(scope => identifyField(scope.fields, 'identifier', 'идентификатор'))
  const links = scopes.map((scope, index) => index === 1
    ? identifyField(scope.fields, 'field id', 'id месторождения')
    : index === 2 ? identifyField(scope.fields, 'well pad id', 'id куста') : undefined)
  const columns = selected.flatMap(column => {
    const scope = scopes.find(item => item.node.id === column.group && !column.structure_element)
    if (!scope) return []
    return [{ key: `${scope.node.id}:${column.id}`, label: `${scope.node.name_ru || scope.node.name_en} · ${column.name_ru || column.name_en}` }]
  })
  const anchor = scopes.length - 1
  const rows = (source[anchor] ?? []).map(row => {
    const chain: (RecordRow | undefined)[] = new Array(scopes.length)
    chain[anchor] = row
    for (let index = anchor; index > 0; index--) {
      chain[index - 1] = resolve(source[index - 1], identifiers[index - 1], value(chain[index], links[index]))
    }
    const values: ConnectedRow['values'] = {}
    for (const column of selected) {
      const index = scopes.findIndex(scope => scope.node.id === column.group && !column.structure_element)
      if (index < 0) continue
      const key = `${scopes[index].node.id}:${column.id}`
      const cell = chain[index]?.cells[displayLabel(column)]
      let displayed = cell?.value ?? ''
      if (index > 0 && column.id === links[index]?.id) displayed = value(chain[index - 1], identifiers[index - 1])
      values[key] = { value: displayed, type: cell?.type ?? column.type }
    }
    return { id: row.id, field: value(chain[0], identifiers[0]), pad: value(chain[1], identifiers[1]), unresolved: chain.some(item => !item), values }
  })
  return { rows, columns }
}
export function connectedTable(result: ConnectedResult, fieldFilter: string, padFilter: string): AdminPanelReportTable {
  const rows = result.rows.filter(row => (!fieldFilter || row.field === fieldFilter) && (!padFilter || row.pad === padFilter))
  const table: AdminPanelReportTable = {}
  for (const column of result.columns) table[column.label] = rows.map(row => ({ id: row.id, value: row.values[column.key]?.value ?? '', type: row.values[column.key]?.type ?? 'string' }))
  if (rows.some(row => row.unresolved)) table['Статус связи'] = rows.map(row => ({ id: row.id, value: row.unresolved ? 'Не установлена' : 'Связана', type: 'string' }))
  return table
}

