import type { AdminPanelGroup, AdminPanelNode, AdminPanelNodeTab } from '../../../../entities/admin/model/types'
import { sampleTab } from './sample-tabs'
import { reportTabMode } from './report-tab-mode'
import { legacyIndustryNode } from './domain-behavior'

export type ReportPathSegment = { id: number; nodeId: number; name: string; nodeName: string }
export type ReportPathView = { id: string; name: string; segments: ReportPathSegment[]; specimenNodeId?: number; specimenNodeIds: number[]; tabs: AdminPanelNodeTab[]; nodes: AdminPanelNode[]; columns: AdminPanelGroup[] }

/** Enumerate selected, compatible paths through the configured tab-link graph. */
export function reportPathViews(nodes: AdminPanelNode[], tabs: AdminPanelNodeTab[], columns: AdminPanelGroup[]): ReportPathView[] {
  const usable = tabs.filter(tab => tab.id != null && nodes.some(node => node.id === tab.group))
  const byId = new Map(usable.map(tab => [tab.id!, tab]))
  const groups = nodes.filter(node => usable.some(tab => tab.group === node.id))
  const depth = (node: AdminPanelNode, visiting = new Set<number>()): number => {
    if (visiting.has(node.id)) return 0
    const seen = new Set(visiting).add(node.id)
    const parentGroups = usable.filter(tab => tab.group === node.id).flatMap(tab => (tab.related_structure_elements ?? []).flatMap(id => {
      const target = byId.get(id)
      const parent = target && nodes.find(item => item.id === target.group)
      return parent && parent.id !== node.id ? [parent] : []
    }))
    return parentGroups.length ? 1 + Math.max(...parentGroups.map(parent => depth(parent, seen))) : 0
  }
  groups.sort((a, b) => depth(a) - depth(b))
  type Choice = { included: AdminPanelNodeTab[]; segments: ReportPathSegment[] }
  let choices: Choice[] = [{ included: [], segments: [] }]
  for (const node of groups) {
    choices = choices.flatMap(choice => {
      const ids = new Set(choice.included.map(item => item.id))
      const candidates = usable.filter(tab => tab.group === node.id && (!(tab.related_structure_elements?.length) || tab.related_structure_elements.some(id => ids.has(id))))
      if (!candidates.length) return [choice]
      if (reportTabMode(node) === 'columns') return [{ ...choice, included: [...choice.included, ...candidates] }]
      return candidates.map(tab => ({ included: [...choice.included, tab], segments: [...choice.segments, { id: tab.id!, nodeId: node.id, name: tab.name_ru || tab.name_en, nodeName: node.name_ru || node.name_en }] }))
    })
  }
  const subtypeNodes = nodes.filter(node => usable.some(tab => legacyIndustryNode(nodes.find(owner => owner.id === tab.group)) && sampleTab(tab.name_en)?.entity === node.name_en && node.parent === tab.group))
  return choices.filter(choice => choice.segments.length || choice.included.some(tab => legacyIndustryNode(nodes.find(owner => owner.id === tab.group)) && sampleTab(tab.name_en))).map(choice => {
    const ids = new Set(choice.included.map(tab => tab.id))
    const specimens = choice.included.flatMap(tab => {
      const kind = legacyIndustryNode(nodes.find(owner => owner.id === tab.group)) ? sampleTab(tab.name_en) : undefined
      return kind ? nodes.filter(node => node.parent === tab.group && node.name_en === kind.entity) : []
    })
    const specimenIds = new Set(specimens.map(node => node.id))
    const pathNodes = nodes.filter(node => !subtypeNodes.some(item => item.id === node.id) || specimenIds.has(node.id))
    const nodeIds = new Set(pathNodes.map(node => node.id))
    return { id: choice.segments.map(item => item.id).join('/') || `groups:${choice.included.map(item => item.id).join('/')}`, name: choice.segments.map(item => item.name).join(' → '), segments: choice.segments, specimenNodeId: specimens.length === 1 ? specimens[0].id : undefined, specimenNodeIds: [...specimenIds], tabs: choice.included, nodes: pathNodes, columns: columns.filter(column => nodeIds.has(column.group) && (!column.parent_tab || ids.has(column.parent_tab))) }
  })
}

