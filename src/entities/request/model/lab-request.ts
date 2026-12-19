import type { AdminPanelGroup, AdminPanelNode } from '../../admin/model/types'
import type { Sample } from '../../sample/model/types'

export type LabSelection = { nodeIds: number[]; tabIds: number[]; fieldIds: number[] }
export type LabDecision = 'withdraw' | 'reject' | 'rework' | 'resubmit'
export type LabStage = { id: string; label: string; action: string; decisions?: Exclude<LabDecision, 'resubmit'>[] }
export const labDecisionNames: Record<LabDecision, string> = { withdraw: 'Отозвать заявку', reject: 'Отклонить заявку', rework: 'Вернуть на доработку', resubmit: 'Направить повторно' }
export function stageDecisions(settings: LabSettings, index: number): Exclude<LabDecision, 'resubmit'>[] {
  if (index < 0 || index >= settings.stages.length - 1) return []
  return settings.stages[index].decisions ?? (index === 0 ? [] : index === 1 ? ['withdraw', 'reject', 'rework'] : ['withdraw'])
}
export function labStageLabel(request: Pick<LabRequest, 'stageId' | 'settings'>): string {
  return ({ cancelled: 'Отменена', withdrawn: 'Отозвана инициатором', rejected: 'Отклонена лабораторией', rework: 'На доработке' } as Record<string, string>)[request.stageId] ?? request.settings.stages.find(step => step.id === request.stageId)?.label ?? request.stageId
}
export function labRequestClosed(request: Pick<LabRequest, 'stageId' | 'settings'>): boolean {
  return ['cancelled', 'withdrawn', 'rejected'].includes(request.stageId) || request.stageId === request.settings.stages.at(-1)?.id
}
export type LabGeneralField = { id: string; label: string; required: boolean; type: 'text' | 'date' | 'select'; options?: string[] }
export type LabSettings = {
  samplePicker?: { fieldIds: string[] }
  revision: number
  objects: LabSelection
  research: LabSelection
  general: LabGeneralField[]
  stages: LabStage[]
  columns: string[]
}
export type LabObject = { nodeId: number; recordId: number }
export type LabObjectDraft = { id: number; nodeId: number; values: Record<string, string> }
export type LabAssignment = { id: string; tabId: number; fieldIds: number[]; sampleIds: string[]; note: string; objectIds?: number[] }
export type LabRequest = {
  authorId?: number; decisionReason?: string
  id: string; organizationId: number; number: string; revision: number; createdAt: string; updatedAt: string
  settings: LabSettings; stageId: string; values: Record<string, string>; objects: LabObject[]
  assignments: LabAssignment[]; history: { at: string; actor: string; text: string }[]
}
export type LabRecord = { id: number; nodeId: number; tabId: number | null; label: string; values: Record<string, string> }
export type LabSample = { id: string; code: string; marking: string; stage: string; recordId?: number; nodeId?: number; source?: Sample }
export type LabWorkspace = {
  organizationId?: number
  registryFields?: import('../../sample/model/registry-config').SampleRegistryField[]
  actions?: Record<string, LabDecision[]>
  editableRequestIds?: string[]
  settings: LabSettings; requests: LabRequest[]; nodes: AdminPanelNode[]; fields: AdminPanelGroup[]
  records: LabRecord[]; samples: LabSample[]; directories: Record<string, { value: string; label: string }[]>
  permissions: { create: boolean; update: boolean; configure: boolean; createObjects: boolean }
}
export type LabSave = { id?: string; revision?: number; settingsRevision: number; values: Record<string, string>; objects: LabObject[]; drafts: LabObjectDraft[]; assignments: LabAssignment[]; advance?: boolean; cancel?: boolean; decision?: LabDecision; reason?: string }
export const labRef = (raw: string) => /^@record:-?\d+$/.test(raw) ? Number(raw.slice(8)) : null
export const fieldTarget = (field: AdminPanelGroup) => field.relation_target_id ?? field.demo_relation_target_id
export const automaticField = (field: AdminPanelGroup) => field.name_en === 'Identifier'
export function defaultLabSettings(nodes: AdminPanelNode[], fields: AdminPanelGroup[]): LabSettings {
  const objectNodes = nodes.filter(node => node.template_key ? ['1','3','4','5','6','11','7'].some(id => node.template_key === 'steel-node-'+id) : ['Завод-заказчик', 'Плавка', 'Заготовка или слиток', 'Партия труб', 'Изделие / заготовка', 'Заготовки партии', 'Проба'].includes(node.name_ru))
  const researchNodes = nodes.filter(node => node.template_key ? ['steel-node-8','steel-node-9'].includes(node.template_key) : ['Испытания', 'Результаты испытаний'].includes(node.name_ru))
  const tabs = researchNodes.flatMap(node => node.pre_made_structure_elements ?? [])
  return {
    revision: 0,
    objects: { nodeIds: objectNodes.map(node => node.id), tabIds: [], fieldIds: fields.filter(field => objectNodes.some(node => node.id === field.group) && !field.structure_element).map(field => field.id) },
    research: { nodeIds: nodes.map(node => node.id), tabIds: tabs.flatMap(tab => tab.id ? [tab.id] : []), fieldIds: fields.filter(field => tabs.some(tab => tab.id === field.structure_element)).map(field => field.id) },
    general: [{ id: 'title', label: 'Название заявки', required: true, type: 'text' }, { id: 'customer', label: 'Заказчик', required: true, type: 'text' }, { id: 'due', label: 'Срок выполнения', required: false, type: 'date' }, { id: 'priority', label: 'Приоритет', required: false, type: 'select', options: ['Обычный', 'Высокий', 'Срочный'] }, { id: 'basis', label: 'Основание / договор', required: false, type: 'text' }],
    stages: [{ id: 'draft', label: 'Черновик', action: 'Передать на рассмотрение' }, { id: 'review', label: 'Рассмотрение лабораторией', action: 'Передать на согласование' }, { id: 'approval', label: 'Согласование программы', action: 'Утвердить программу' }, { id: 'work', label: 'В работе', action: 'Завершить заявку' }, { id: 'done', label: 'Завершена', action: '' }],
    columns: ['number', 'title', 'stage', 'customer', 'objects', 'samples', 'updatedAt'],
  }
}
export function researchChoices(settings: LabSettings, nodes: AdminPanelNode[], fields: AdminPanelGroup[]) {
  const selectedTabs = nodes.flatMap(node => node.pre_made_structure_elements ?? []).filter(tab => tab.id && settings.research.tabIds.includes(tab.id))
  return nodes.flatMap(node => (node.pre_made_structure_elements ?? []).filter(tab => tab.id && settings.research.tabIds.includes(tab.id) && !selectedTabs.some(other => other.related_structure_elements?.includes(tab.id!))).map(tab => ({
    id: tab.id!, label: tab.name_ru || tab.name_en, nodeId: node.id,
    fields: fields.filter(field => field.structure_element === tab.id && settings.research.fieldIds.includes(field.id) && !automaticField(field) && !fieldTarget(field)),
  }))).filter(tab => tab.fields.length > 0)
}
/** Follow upstream references, and reverse junctions only; never include sibling samples through a shared plant. */
export function sampleObjectRecords(sample: LabSample, records: LabRecord[], fields: AdminPanelGroup[]): Set<number> {
  const linked = new Set<number>()
  const visit = (id: number) => {
    if (linked.has(id)) return
    const row = records.find(row => row.id === id)
    if (!row) return
    linked.add(id)
    for (const field of fields.filter(field => field.group === row.nodeId && (field.structure_element || 0) === (row.tabId || 0) && fieldTarget(field))) {
      const ref = labRef(row.values[String(field.id)] ?? '')
      if (ref != null) visit(ref)
    }
  }
  if (sample.recordId != null) visit(sample.recordId)
  for (let pass = 0; pass < records.length; pass++) {
    const size = linked.size
    const knownNodes = new Set(records.filter(row => linked.has(row.id)).map(row => row.nodeId))
    for (const row of records.filter(row => !row.tabId && !linked.has(row.id))) {
      const own = fields.filter(field => field.group === row.nodeId && !field.structure_element && !automaticField(field))
      if (own.length < 2 || !own.every(field => fieldTarget(field))) continue
      const known = own.filter(field => knownNodes.has(fieldTarget(field)!))
      if (known.length && known.every(field => linked.has(labRef(row.values[String(field.id)] ?? '') ?? 0))) visit(row.id)
    }
    if (linked.size === size) break
  }
  return linked
}
export function eligibleLabSamples(objects: LabObject[], data: Pick<LabWorkspace, 'samples' | 'records' | 'fields'>) {
  return data.samples.filter(sample => {
    const linked = sampleObjectRecords(sample, data.records, data.fields)
    return objects.some(object => linked.has(object.recordId))
  })
}
/** Index once per sample, even when a request contains many objects. */
export function labObjectSamples(objects: LabObject[], data: Pick<LabWorkspace, 'samples' | 'records' | 'fields'>) {
  const result = new Map(objects.map(object => [object.recordId, [] as LabSample[]]))
  for (const sample of data.samples) {
    for (const id of sampleObjectRecords(sample, data.records, data.fields)) result.get(id)?.push(sample)
  }
  return result
}
/** Older requests did not store explicit object links; infer them without rewriting the request. */
export function assignmentObjectIds(line: LabAssignment, objects: LabObject[], data: Pick<LabWorkspace, 'samples' | 'records' | 'fields'>): number[] {
  if (line.objectIds !== undefined) return [...new Set(line.objectIds)]
  const selected = new Set(line.sampleIds)
  return [...labObjectSamples(objects, data)].filter(([, samples]) => samples.some(sample => selected.has(sample.id))).map(([id]) => id)
}
export function labError(error: unknown) {
  return (error as { data?: { detail?: string } })?.data?.detail || 'Не удалось сохранить. Обновите данные и повторите.'
}
