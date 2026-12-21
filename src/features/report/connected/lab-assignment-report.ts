import { sampleObjectRecords, assignmentObjectIds, labStageLabel, type LabWorkspace } from '../../../entities/request/model/lab-request'
import type { ConnectedResult, ConnectedRow } from './original/connected-report-model'

export type AssignmentReportRow = ConnectedRow & { requestId: string; sampleId: string }
export function labAssignmentReport(data: LabWorkspace): Omit<ConnectedResult, 'rows'> & { rows: AssignmentReportRow[] } {
  const columns = [
    { key: 'request', label: 'Заявка' }, { key: 'title', label: 'Название заявки' }, { key: 'stage', label: 'Этап заявки' },
    { key: 'sample', label: 'ID пробы' }, { key: 'code', label: 'Номер пробы' }, { key: 'marking', label: 'Маркировка' },
    { key: 'study', label: 'Назначенное испытание' }, { key: 'parameters', label: 'Параметры' }, { key: 'objects', label: 'Связанные объекты' },
    { key: 'note', label: 'Примечание к назначению' },
  ].map(column => ({ ...column, filterKind: 'text' as const }))
  const rows: AssignmentReportRow[] = []
  for (const request of data.requests) for (const line of request.assignments) for (const sampleId of [...new Set(line.sampleIds)]) {
    const sample = data.samples.find(sample => sample.id === sampleId)
    const study = data.nodes.flatMap(node => node.pre_made_structure_elements ?? []).find(tab => tab.id === line.tabId)
    const linked = sample ? sampleObjectRecords(sample, data.records, data.fields) : new Set<number>()
    const assignedObjects = new Set(assignmentObjectIds(line, request.objects, data))
    const values: Record<string, string> = {
      request: request.number, title: request.values.title ?? '',
      stage: labStageLabel(request),
      sample: sample ? String(Number(sample.code.match(/(\d+)$/)?.[1] ?? 0)) : 'Проба недоступна', code: sample?.code ?? 'Проба недоступна', marking: sample?.marking ?? '',
      study: study?.name_ru ?? 'Исследование недоступно',
      parameters: line.fieldIds.map(id => data.fields.find(field => field.id === id)?.name_ru ?? 'Поле недоступно').join('; '),
      objects: request.objects.filter(object => assignedObjects.has(object.recordId) && linked.has(object.recordId)).map(object => data.records.find(row => row.id === object.recordId)?.label ?? 'Объект недоступен').join('; '),
      note: line.note,
    }
    rows.push({ id: rows.length + 1, requestId: request.id, sampleId, field: '', pad: '', unresolved: !sample || !study, values: Object.fromEntries(Object.entries(values).map(([key, value]) => [key, { value, type: 'string' }])) })
  }
  return { columns, rows }
}
