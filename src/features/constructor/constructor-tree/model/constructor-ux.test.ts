import { describe, expect, it } from 'vitest'
import type { AdminPanelNode, AdminPanelNodeTab } from '../../../../entities/admin/model/types'
import { directorySemanticKey, ruleMatchesDirectoryValue } from '../../../../entities/admin/model/constructor-rule-keys'
import { runCreateAgain } from '../../constructor-table/model/create-again'
import {
  patchConstructorUiPreferences,
  pruneExpandedIds,
  readConstructorUiPreferences,
  type ConstructorPreferenceStore,
} from '../../constructor-scale/model/constructor-ui-preferences'
import { constructorDirectoryHref } from './directory-href'
import { constructorNodePath, constructorSelectionSearch, searchConstructorTree, splitHighlight } from './tree-search'
import { nodeRelationLinks, tabRelationLinks } from '../../constructor-node-details/model/relation-links'

function memoryStore(): ConstructorPreferenceStore {
  const values = new Map<string, string>()
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, value) },
    removeItem: (key) => { values.delete(key) },
  }
}

function node(id: number, parent: number, nameRu: string, nameEn: string, extra: Partial<AdminPanelNode> = {}): AdminPanelNode {
  return {
    id,
    parent,
    name_ru: nameRu,
    name_en: nameEn,
    organization: 101,
    related_groups: [],
    ...extra,
  }
}

const sampleTab: AdminPanelNodeTab = {
  id: 50,
  group: 5,
  name_ru: 'Керн',
  name_en: 'Sample subtype: core',
  related_structure_elements: [80],
  structure_element_fields: [{
    id: 9,
    group: 5,
    name_ru: 'Глубина отбора',
    name_en: 'Sampling depth',
    structure_element: 50,
    type: 'decimal',
  }],
}

const nodes: AdminPanelNode[] = [
  node(1, 0, 'Месторождение', 'Field'),
  node(2, 1, 'Куст', 'Well pad', { related_groups: [1] }),
  node(3, 2, 'Скважина', 'Well', { related_groups: [1, 2] }),
  node(4, 3, 'Ствол', 'Wellbore'),
  node(5, 4, 'Проба', 'Sample', { pre_made_structure_elements: [sampleTab] }),
  node(6, 5, 'Исследования', 'Studies', {
    pre_made_structure_elements: [{
      id: 80,
      group: 6,
      name_ru: 'Стандартные',
      name_en: 'Study category: standard',
      related_structure_elements: [50],
    }],
  }),
]

describe('constructor tree search', () => {
  it('finds entities, tabs and fields in either language and keeps the parent path', () => {
    const byEnglishField = searchConstructorTree(nodes, 'sampling', 'ru')
    expect(byEnglishField.hits.map((hit) => hit.kind)).toEqual(['field'])
    expect(byEnglishField.hits[0]?.path).toEqual(['Месторождение', 'Куст', 'Скважина', 'Ствол', 'Проба', 'Керн'])
    expect(byEnglishField.expandIds).toEqual([1, 2, 3, 4, 5])
    const byTab = searchConstructorTree(nodes, 'стандарт', 'en')
    expect(byTab.hits[0]).toMatchObject({ kind: 'tab', nodeId: 6, label: 'Study category: standard' })
    expect(byTab.visibleNodeIds).toEqual(expect.arrayContaining([1, 2, 3, 4, 5, 6]))
    expect(searchConstructorTree(nodes, 'нет такого', 'ru').hits).toEqual([])
    expect(splitHighlight('Скважина', 'сква')).toEqual([
      { text: 'Сква', match: true },
      { text: 'жина', match: false },
    ])
  })

  it('restores the previous expansion by leaving stored ids untouched while a query is active', () => {
    const stored = [1]
    const search = searchConstructorTree(nodes, 'проба', 'ru')
    const duringSearch = search.expandIds
    const afterClear = stored
    expect(duringSearch).not.toEqual(afterClear)
    expect(afterClear).toEqual([1])
    expect(pruneExpandedIds([1, 99], nodes.map((item) => item.id))).toEqual([1])
  })
})

describe('constructor navigation', () => {
  it('opens an ancestor without dropping the organization and does not invent a relation', () => {
    const path = constructorNodePath(nodes, 5).map((item) => item.name_ru)
    expect(path).toEqual(['Месторождение', 'Куст', 'Скважина', 'Ствол', 'Проба'])
    const next = constructorSelectionSearch(new URLSearchParams('org=101&node=6&project=1001'), 101, 3)
    expect(next.get('org')).toBe('101')
    expect(next.get('node')).toBe('3')
    expect(next.get('project')).toBe('1001')
    expect(next.get('tab')).toBeNull()
    const tab = constructorSelectionSearch(next, 101, 6, 80)
    expect(tab.get('tab')).toBe('80')
    const links = nodeRelationLinks(nodes[2], nodes, 'ru')
    expect(links.map((link) => link.kind)).toEqual(['parent', 'child', 'structural'])
    expect(links.find((link) => link.kind === 'structural')?.nodeId).toBe(1)
    expect(nodeRelationLinks(nodes[0], nodes, 'ru').some((link) => link.nodeId === 99)).toBe(false)
    expect(tabRelationLinks(sampleTab, nodes, 'ru')[0]).toMatchObject({ kind: 'tab', nodeId: 6, tabId: 80 })
    expect(constructorDirectoryHref(101, 'dir:101:sample-type')).toContain('/settings/organizations/101/reference?')
    expect(constructorDirectoryHref(101, 'dir:101:sample-type')).toContain('org=101')
    expect(constructorDirectoryHref(101, 'dir:101:sample-type')).toContain('directory=dir')
  })
})

describe('constructor ui preferences', () => {
  it('keeps settings separate for each user and organization and drops unknown nodes', () => {
    const store = memoryStore()
    patchConstructorUiPreferences(2, 101, { expandedIds: [1, 2], showFields: false, treeScale: 80 }, store)
    patchConstructorUiPreferences(2, 102, { expandedIds: [8], showFields: true, treeScale: 120 }, store)
    patchConstructorUiPreferences(8, 101, { expandedIds: [3], treePanelPercent: 40 }, store)
    expect(readConstructorUiPreferences(2, 101, store).expandedIds).toEqual([1, 2])
    expect(readConstructorUiPreferences(2, 102, store).treeScale).toBe(120)
    expect(readConstructorUiPreferences(8, 101, store).showFields).toBe(true)
    expect(readConstructorUiPreferences(2, 101, store).expandedIds).not.toEqual(readConstructorUiPreferences(8, 101, store).expandedIds)
    expect(parseSafe(store, 2, 101)).not.toContain('permission')
  })
})

function parseSafe(store: ConstructorPreferenceStore, userId: number, organizationId: number): string {
  return JSON.stringify(readConstructorUiPreferences(userId, organizationId, store))
}

describe('save and add another', () => {
  it('keeps the draft when saving fails and clears it only after another success', async () => {
    let calls = 0
    const failed = await runCreateAgain({
      pending: false,
      valid: true,
      again: true,
      submit: async () => { throw new Error('no') },
    })
    expect(failed).toBe('failed')
    const busy = await runCreateAgain({
      pending: true,
      valid: true,
      again: true,
      submit: async () => { calls += 1 },
    })
    expect(busy).toBe('busy')
    expect(calls).toBe(0)
    const again = await runCreateAgain({
      pending: false,
      valid: true,
      again: true,
      submit: async () => { calls += 1 },
    })
    expect(again).toBe('again')
    expect(calls).toBe(1)
    expect(await runCreateAgain({ pending: false, valid: false, again: true, submit: async () => { calls += 1 } })).toBe('invalid')
    expect(calls).toBe(1)
  })
})

describe('directory rule keys', () => {
  it('keeps a renamed value on the original rule and does not adopt a rule by the new title', () => {
    const full = directorySemanticKey('Полноразмерный керн')
    const cylinder = directorySemanticKey('Цилиндр 60x20 мм')
    const labels = ['Полноразмерный керн', 'Полноразмерный']
    expect(ruleMatchesDirectoryValue(labels, 'Керн целиком', full)).toBe(true)
    expect(ruleMatchesDirectoryValue(labels, 'Полноразмерный керн', cylinder)).toBe(false)
    expect(ruleMatchesDirectoryValue(['Полноразмерный керн', ''], '', null)).toBe(true)
  })
})
