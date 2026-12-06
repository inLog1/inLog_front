import type { AdminPanelField, AdminPanelNode, AdminPanelNodeTab } from '../../../../entities/admin/model/types'
import { findAllParentNodes } from '../utils'

export type ConstructorTreeHitKind = 'node' | 'tab' | 'field'

export type ConstructorTreeHit = {
  kind: ConstructorTreeHitKind
  nodeId: number
  tabId?: number
  fieldId?: number
  label: string
  path: string[]
}

export type ConstructorTreeSearch = {
  hits: ConstructorTreeHit[]
  /** Nodes that should stay visible: matches and their ancestors. */
  visibleNodeIds: number[]
  /** Folders that must be open to show a match. */
  expandIds: number[]
}

function includes(text: string, query: string): boolean {
  return text.toLocaleLowerCase('ru-RU').includes(query)
}

function nodeLabel(node: AdminPanelNode, language: 'ru' | 'en'): string {
  return language === 'ru' ? node.name_ru || node.name_en : node.name_en || node.name_ru
}

export function constructorNodePath(nodes: readonly AdminPanelNode[], nodeId: number): AdminPanelNode[] {
  const node = nodes.find((item) => item.id === nodeId)
  if (!node) return []
  return [...findAllParentNodes([...nodes], node.parent || null), node]
}

function pathLabels(nodes: readonly AdminPanelNode[], nodeId: number, language: 'ru' | 'en'): string[] {
  return constructorNodePath(nodes, nodeId).map((node) => nodeLabel(node, language))
}

function fieldHit(
  nodes: readonly AdminPanelNode[],
  node: AdminPanelNode,
  field: AdminPanelField,
  tab: AdminPanelNodeTab | null,
  query: string,
  language: 'ru' | 'en',
): ConstructorTreeHit | null {
  const matched = includes(field.name_ru, query) || includes(field.name_en, query)
  if (!matched) return null
  const label = language === 'ru' ? field.name_ru || field.name_en : field.name_en || field.name_ru
  const path = pathLabels(nodes, node.id, language)
  if (tab) path.push(language === 'ru' ? tab.name_ru || tab.name_en : tab.name_en || tab.name_ru)
  return {
    kind: 'field',
    nodeId: node.id,
    tabId: tab?.id,
    fieldId: field.id,
    label,
    path,
  }
}

/**
 * Search uses the structure already loaded with the tree.
 * Working records are not part of the query and are not fetched for it.
 */
export function searchConstructorTree(
  nodes: readonly AdminPanelNode[],
  rawQuery: string,
  language: 'ru' | 'en',
): ConstructorTreeSearch {
  const query = rawQuery.trim().toLocaleLowerCase('ru-RU')
  if (!query) return { hits: [], visibleNodeIds: nodes.map((node) => node.id), expandIds: [] }
  const hits: ConstructorTreeHit[] = []
  for (const node of nodes) {
    if (includes(node.name_ru, query) || includes(node.name_en, query)) {
      hits.push({
        kind: 'node',
        nodeId: node.id,
        label: nodeLabel(node, language),
        path: pathLabels(nodes, node.id, language).slice(0, -1),
      })
    }
    for (const tab of node.pre_made_structure_elements ?? []) {
      if (includes(tab.name_ru, query) || includes(tab.name_en, query)) {
        hits.push({
          kind: 'tab',
          nodeId: node.id,
          tabId: tab.id,
          label: language === 'ru' ? tab.name_ru || tab.name_en : tab.name_en || tab.name_ru,
          path: pathLabels(nodes, node.id, language),
        })
      }
      for (const field of tab.structure_element_fields ?? []) {
        const hit = fieldHit(nodes, node, field, tab, query, language)
        if (hit) hits.push(hit)
      }
    }
    for (const field of node.structure_element_fields ?? []) {
      const hit = fieldHit(nodes, node, field, null, query, language)
      if (hit) hits.push(hit)
    }
  }
  const visible = new Set<number>()
  const expand = new Set<number>()
  for (const hit of hits) {
    const path = constructorNodePath(nodes, hit.nodeId)
    path.forEach((node, index) => {
      visible.add(node.id)
      const hasChild = nodes.some((item) => item.parent === node.id)
      if (hasChild && index < path.length - 1) expand.add(node.id)
      if (hasChild && index === path.length - 1 && hit.kind !== 'node') expand.add(node.id)
    })
  }
  return { hits, visibleNodeIds: [...visible], expandIds: [...expand] }
}

export function splitHighlight(text: string, rawQuery: string): Array<{ text: string; match: boolean }> {
  const query = rawQuery.trim()
  if (!query) return [{ text, match: false }]
  const source = text.toLocaleLowerCase('ru-RU')
  const needle = query.toLocaleLowerCase('ru-RU')
  const parts: Array<{ text: string; match: boolean }> = []
  let cursor = 0
  let index = source.indexOf(needle)
  while (index >= 0) {
    if (index > cursor) parts.push({ text: text.slice(cursor, index), match: false })
    parts.push({ text: text.slice(index, index + needle.length), match: true })
    cursor = index + needle.length
    index = source.indexOf(needle, cursor)
  }
  if (cursor < text.length) parts.push({ text: text.slice(cursor), match: false })
  return parts.length > 0 ? parts : [{ text, match: false }]
}

export function constructorSelectionSearch(
  current: URLSearchParams,
  organizationId: number,
  nodeId: number,
  tabId?: number,
): URLSearchParams {
  const next = new URLSearchParams(current)
  next.set('org', String(organizationId))
  next.set('node', String(nodeId))
  if (tabId != null) next.set('tab', String(tabId))
  else next.delete('tab')
  return next
}
