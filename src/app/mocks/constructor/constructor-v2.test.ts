import { beforeEach, describe, expect, it } from 'vitest'
import { indexedDB } from 'fake-indexeddb'
import { directoryRef, previewFailureBlocksDelete } from '../../../entities/admin/model/constructor-refs'
import { OIL_GAS_CORE_LAB_ID, OIL_GAS_CORE_LAB_TEMPLATE } from '../../../entities/admin/model/constructor-lab-template'
import { CORE_STORAGE_TEMPLATE, CORE_STORAGE_TEMPLATE_ID, type ConstructorTemplatePayload } from '../../../entities/admin/model/constructor-template'
import { directoryFieldId, directoryId } from '../../../entities/personnel/model/template'
import type { DirectoryDefinition, DirectoryEntry } from '../../../entities/personnel/model/types'
import { loginWithPassword } from '../auth/flow'
import { PUBLIC_FIXTURE_PASSWORD } from '../db/constants'
import { migrateMockDocument } from '../db/migrate'
import { createSeed } from '../db/seed'
import type { MockState } from '../db/types'
import { deleteDirectoryDefinition, deleteDirectoryRecord, updateDirectoryRecord } from '../personnel/directories'
import { combinedConstructorData } from '../reports/service'
import { migrateLegacyDropdownFields } from './legacy-dropdown'
import {
  createField,
  createNode,
  createRecord,
  deleteField,
  listRecordOptions,
  deleteRecord,
  previewRecordDeletion,
  updateField,
  updateNode,
} from './service'
import { applyConstructorTemplate, deleteConstructorTemplate, listConstructorTemplates, saveConstructorTemplate } from './templates'

function session(email: string, state = createSeed()) {
  const login = loginWithPassword(state, email, PUBLIC_FIXTURE_PASSWORD)
  const token = (login.body as { access_token?: string }).access_token ?? ''
  return { state: login.state, token }
}

function codeOf(result: { body: unknown }) {
  return (result.body as { code?: string }).code
}

function withDirectoryAdmin(state: MockState): MockState {
  return {
    ...state,
    roles: state.roles.map((role) => role.id === 'role-lab-admin'
      ? {
        ...role,
        grantIds: [...role.grantIds, 'g-directories-read', 'g-directories-delete', 'g-directories-structure', 'g-directories-update'],
      }
      : role),
  }
}

function withoutSchemaDelete(state: MockState): MockState {
  return {
    ...state,
    roles: state.roles.map((role) => ({
      ...role,
      grantIds: role.grantIds.filter((id) => id !== 'g-constructor-schema-delete'),
    })),
  }
}

function expectTemplateShape(state: MockState, organizationId: number, payload: ConstructorTemplatePayload) {
  const nodes = state.constructorNodes.filter((node) => node.organizationId === organizationId)
  expect(nodes.map((node) => node.nameEn)).toEqual(payload.nodes.map((node) => node.nameEn))
  const idByKey = new Map(payload.nodes.map((node) => [node.key, nodes.find((item) => item.nameEn === node.nameEn)?.id]))
  for (const spec of payload.nodes) {
    const node = nodes.find((item) => item.nameEn === spec.nameEn)
    expect(node?.parentId ?? null).toBe(spec.parentKey ? idByKey.get(spec.parentKey) ?? null : null)
    expect(node?.relatedNodeIds).toEqual(spec.relatedKeys.map((key) => idByKey.get(key)))
    const fields = state.constructorFields.filter((field) => field.nodeId === node?.id)
    expect(fields.map((field) => ({ nameEn: field.nameEn, type: field.type }))).toEqual(
      spec.fields.map((field) => ({ nameEn: field.nameEn, type: field.type })),
    )
    spec.fields.forEach((fieldSpec, index) => {
      const field = fields[index]
      expect(field?.relationTargetNodeId ?? null).toBe(fieldSpec.relationNodeKey ? idByKey.get(fieldSpec.relationNodeKey) ?? null : null)
    })
    const tabs = state.constructorTabs.filter((tab) => tab.nodeId === node?.id)
    expect(tabs.map((tab) => tab.nameEn)).toEqual(spec.tabs.map((tab) => tab.nameEn))
    expect(tabs.map((tab) => tab.reportTabMode ?? 'paths')).toEqual(spec.tabs.map((tab) => tab.reportTabMode))
  }
}

function organizationWithStructure() {
  const admin = session('admin.a@example.test', withDirectoryAdmin(createSeed()))
  const applied = applyConstructorTemplate(admin.state, admin.token, 101, OIL_GAS_CORE_LAB_ID)
  const manual = constructorDirectory(101)
  const withManual = {
    ...applied.state,
    directoryDefinitions: [...applied.state.directoryDefinitions, manual],
  }
  const legacy = createNode(withManual, admin.token, 101, {
    name_en: 'LegacyExtra',
    name_ru: 'Старый узел',
    parent: 0,
    organization: 101,
  })
  const fieldNode = legacy.state.constructorNodes.find((node) => node.organizationId === 101 && node.nameEn === 'Field')
  const recorded = createRecord(legacy.state, admin.token, 101, {
    group: fieldNode?.id,
    data: { Description: { type: 'string', value: 'УДАЛИТЬ-МЕНЯ' } },
  })
  const saved = saveConstructorTemplate(recorded.state, admin.token, 101, {
    title: 'Снимок',
    industry: 'Нефтегаз',
    description: 'До замены',
  })
  const foreignDirectory = constructorDirectory(102)
  const foreignTemplateDirectory: DirectoryDefinition = {
    ...foreignDirectory,
    id: 'dir-102-template',
    key: 'constructor-template-foreign',
    fields: foreignDirectory.fields.map((field) => ({ ...field, id: `${field.id}-foreign` })),
  }
  const planted: MockState = {
    ...saved.state,
    constructorNodes: [...saved.state.constructorNodes, {
      id: 880,
      organizationId: 102,
      parentId: null,
      nameEn: 'Foreign',
      nameRu: 'Чужая',
      relatedNodeIds: [],
    }],
    constructorTabs: [...saved.state.constructorTabs, {
      id: 881,
      organizationId: 102,
      nodeId: 880,
      nameEn: 'Sheet',
      nameRu: 'Лист',
      relatedTabIds: [],
    }],
    constructorFields: [...saved.state.constructorFields, {
      id: 882,
      organizationId: 102,
      nodeId: 880,
      tabId: 881,
      nameEn: 'Note',
      nameRu: 'Заметка',
      type: 'string',
      dropdownChoices: [],
    }],
    constructorRecords: [...saved.state.constructorRecords, {
      id: 883,
      organizationId: 102,
      nodeId: 880,
      tabId: 881,
      values: [{ fieldId: 882, value: 'keep' }],
    }],
    directoryDefinitions: [...saved.state.directoryDefinitions, foreignDirectory, foreignTemplateDirectory],
  }
  return { admin, applied, manual, recorded, saved, planted }
}

function constructorDirectory(organizationId: number): DirectoryDefinition {
  const key = 'constructor-status'
  return {
    id: directoryId(organizationId, key),
    organizationId,
    key,
    title: 'Статус',
    description: '',
    revision: 1,
    source: { type: 'manual' },
    sections: ['constructor'],
    archived: false,
    fields: [{
      id: directoryFieldId(organizationId, key, 'title'),
      key: 'title',
      label: 'Название',
      type: 'text',
      required: true,
      archived: false,
    }],
  }
}

describe('constructor directory integration', () => {
  beforeEach(() => {
    globalThis.indexedDB = indexedDB
  })

  it('stores a dropdown as a directory entry id and keeps it when the label changes', () => {
    const admin = session('admin.a@example.test', withDirectoryAdmin(createSeed()))
    const directory = constructorDirectory(101)
    const entry: DirectoryEntry = {
      id: 'de:101:constructor-status:open',
      organizationId: 101,
      directoryId: directory.id,
      values: { [directory.fields[0].id]: 'Открыт' },
      revision: 1,
      archived: false,
    }
    const state: MockState = {
      ...admin.state,
      directoryDefinitions: [...admin.state.directoryDefinitions, directory],
      directoryEntries: [...admin.state.directoryEntries, entry],
    }
    const node = createNode(state, admin.token, 101, { name_en: 'Sample', name_ru: 'Проба', parent: 0, organization: 101 })
    const nodeId = (node.body as { id: number }).id
    const field = createField(node.state, admin.token, 101, {
      name_en: 'Status',
      name_ru: 'Статус',
      type: 'dropdown',
      group: nodeId,
      directory_id: directory.id,
      organizationId: 101,
    })
    expect(field.status).toBe(201)
    expect((field.body as { id: number }).id).not.toBe(0)
    const saved = createRecord(field.state, admin.token, 101, {
      group: nodeId,
      data: { Status: { type: 'dropdown', value: directoryRef(entry.id) } },
    })
    expect(saved.status).toBe(201)
    const renamed: MockState = {
      ...saved.state,
      directoryEntries: saved.state.directoryEntries.map((item) => item.id === entry.id
        ? { ...item, values: { [directory.fields[0].id]: 'Открытый' } }
        : item),
    }
    expect(renamed.constructorRecords.find((item) => item.id === (saved.body as { id: number }).id)?.values[0]?.value).toBe(directoryRef(entry.id))
    const blocked = deleteDirectoryRecord(renamed, admin.token, 101, directory.id, entry.id, 1)
    expect(codeOf(blocked)).toBe('in_use')
    const blockedDirectory = deleteDirectoryDefinition(renamed, admin.token, 101, directory.id, 1)
    expect(codeOf(blockedDirectory)).toBe('in_use')
  })

  it('migrates a legacy dropdown once and does not duplicate it', () => {
    const admin = session('admin.a@example.test')
    const node = createNode(admin.state, admin.token, 101, { name_en: 'Sample', name_ru: 'Проба', parent: 0, organization: 101 })
    const nodeId = (node.body as { id: number }).id
    const field = createField(node.state, admin.token, 101, {
      name_en: 'Kind',
      name_ru: 'Вид',
      type: 'dropdown',
      group: nodeId,
      dropdown_choices: ['Керн', 'Керн'],
      organizationId: 101,
    })
    const fieldId = (field.body as { id: number }).id
    const row = createRecord(field.state, admin.token, 101, {
      group: nodeId,
      data: { Kind: { type: 'dropdown', value: 'Керн' } },
    })
    const first = migrateLegacyDropdownFields(row.state, 101)
    const again = migrateLegacyDropdownFields(first, 101)
    const directories = again.directoryDefinitions.filter((item) => item.key === `constructor-field-${fieldId}`)
    expect(directories).toHaveLength(1)
    expect(again.directoryEntries.filter((item) => item.directoryId === directories[0]?.id)).toHaveLength(1)
    expect(again.constructorRecords.find((item) => item.id === (row.body as { id: number }).id)?.values[0]?.value.startsWith('@directory:')).toBe(true)
    expect(again.constructorFields.find((item) => item.id === fieldId)?.id).toBe(fieldId)
    expect(again.constructorRecords.find((item) => item.id === (row.body as { id: number }).id)?.id).toBe((row.body as { id: number }).id)
  })

  it('rejects a decimal that is not a number and keeps an integer boundary', () => {
    const admin = session('admin.a@example.test')
    const node = createNode(admin.state, admin.token, 101, { name_en: 'Sample', name_ru: 'Проба', parent: 0, organization: 101 })
    const nodeId = (node.body as { id: number }).id
    const field = createField(node.state, admin.token, 101, {
      name_en: 'Depth',
      name_ru: 'Глубина',
      type: 'decimal',
      group: nodeId,
      organizationId: 101,
    })
    expect(field.status).toBe(201)
    const bad = createRecord(field.state, admin.token, 101, {
      group: nodeId,
      data: { Depth: { type: 'decimal', value: '1.2.3' } },
    })
    expect(bad.status).toBe(400)
    const good = createRecord(field.state, admin.token, 101, {
      group: nodeId,
      data: { Depth: { type: 'decimal', value: '10.50' } },
    })
    expect(good.status).toBe(201)
    expect(good.state.constructorRecords.find((item) => item.id === (good.body as { id: number }).id)?.values[0]?.value).toBe('10.50')
  })

  it('blocks a source change while saved directory values exist', () => {
    const admin = session('admin.a@example.test')
    const first = constructorDirectory(101)
    const second = { ...constructorDirectory(101), id: 'dir:101:other', key: 'other-list', title: 'Другой' }
    const entry: DirectoryEntry = {
      id: 'de:101:constructor-status:open',
      organizationId: 101,
      directoryId: first.id,
      values: { [first.fields[0].id]: 'Открыт' },
      revision: 1,
      archived: false,
    }
    const seeded: MockState = {
      ...admin.state,
      directoryDefinitions: [...admin.state.directoryDefinitions, first, second],
      directoryEntries: [...admin.state.directoryEntries, entry],
    }
    const node = createNode(seeded, admin.token, 101, { name_en: 'Sample', name_ru: 'Проба', parent: 0, organization: 101 })
    const nodeId = (node.body as { id: number }).id
    const field = createField(node.state, admin.token, 101, {
      name_en: 'Status',
      name_ru: 'Статус',
      type: 'dropdown',
      group: nodeId,
      directory_id: first.id,
    })
    const fieldId = (field.body as { id: number }).id
    const row = createRecord(field.state, admin.token, 101, {
      group: nodeId,
      data: { Status: { type: 'dropdown', value: directoryRef(entry.id) } },
    })
    const blocked = updateField(row.state, admin.token, 101, fieldId, {
      name_en: 'Status',
      name_ru: 'Статус',
      type: 'dropdown',
      directory_id: second.id,
      group: nodeId,
    })
    expect(codeOf(blocked)).toBe('source_change_blocked')
  })
})

describe('constructor relations, templates and access', () => {
  beforeEach(() => {
    globalThis.indexedDB = indexedDB
  })

  it('rejects a parent cycle, a self link and another organization', () => {
    const admin = session('admin.a@example.test')
    const parent = createNode(admin.state, admin.token, 101, { name_en: 'Field', name_ru: 'Месторождение', parent: 0, organization: 101 })
    const parentId = (parent.body as { id: number }).id
    const child = createNode(parent.state, admin.token, 101, { name_en: 'Pad', name_ru: 'Куст', parent: parentId, organization: 101 })
    const childId = (child.body as { id: number }).id
    const cycle = updateNode(child.state, admin.token, 101, parentId, {
      name_en: 'Field',
      name_ru: 'Месторождение',
      parent: childId,
      organization: 101,
    })
    expect(cycle.status).toBe(400)
    const self = updateNode(child.state, admin.token, 101, childId, {
      name_en: 'Pad',
      name_ru: 'Куст',
      parent: parentId,
      related_groups: [childId],
      organization: 101,
    })
    expect(self.status).toBe(400)
    const foreign = createNode(child.state, admin.token, 102, { name_en: 'Other', name_ru: 'Чужая', parent: 0, organization: 102 })
    expect(foreign.status).toBe(403)
    const reader = session('constructor.reader@example.test', child.state)
    const denied = createNode(reader.state, reader.token, 101, { name_en: 'Nope', name_ru: 'Нет', parent: 0, organization: 101 })
    expect(denied.status).toBe(403)
  })

  it('applies the system template without records and keeps a saved template free of working rows', () => {
    const admin = session('admin.a@example.test')
    const applied = applyConstructorTemplate(admin.state, admin.token, 101, CORE_STORAGE_TEMPLATE_ID)
    expect(applied.status).toBe(201)
    expect(applied.state.constructorRecords.filter((record) => record.organizationId === 101)).toHaveLength(0)
    expect(applied.state.constructorNodes.filter((node) => node.organizationId === 101).length).toBeGreaterThan(0)
    const again = applyConstructorTemplate(applied.state, admin.token, 101, CORE_STORAGE_TEMPLATE_ID)
    expect(codeOf(again)).toBe('structure_exists')
    const saved = saveConstructorTemplate(applied.state, admin.token, 101, {
      title: 'Своя',
      industry: 'Нефтегаз',
      description: 'Копия',
    })
    expect(saved.status).toBe(201)
    const template = saved.state.constructorTemplates?.find((item) => item.organizationId === 101)
    expect(JSON.stringify(template?.payload)).not.toContain('"records"')
    const removed = deleteConstructorTemplate(saved.state, admin.token, 101, CORE_STORAGE_TEMPLATE_ID)
    expect(codeOf(removed)).toBe('system_template')
    expect(removed.state.constructorNodes.filter((node) => node.organizationId === 101).length).toBe(
      applied.state.constructorNodes.filter((node) => node.organizationId === 101).length,
    )
  })

  it('rejects a well whose field does not match the selected pad', () => {
    const admin = session('admin.a@example.test')
    const applied = applyConstructorTemplate(admin.state, admin.token, 101, CORE_STORAGE_TEMPLATE_ID)
    const node = (name: string) => applied.state.constructorNodes.find((item) => item.organizationId === 101 && item.nameEn === name)
    const fieldOf = (nodeId: number | undefined, nameEn: string) => applied.state.constructorFields.find((field) => field.nodeId === nodeId && field.nameEn === nameEn)
    const fieldNode = node('Field')
    const padNode = node('Pad')
    const wellNode = node('Well')
    const fieldName = fieldOf(fieldNode?.id, 'Name')
    const padName = fieldOf(padNode?.id, 'Name')
    const padLink = fieldOf(padNode?.id, 'Field')
    const wellName = fieldOf(wellNode?.id, 'Name')
    const wellPad = fieldOf(wellNode?.id, 'Pad')
    const wellField = fieldOf(wellNode?.id, 'Field')
    const alpha = createRecord(applied.state, admin.token, 101, {
      group: fieldNode?.id,
      structure_element: fieldName?.tabId,
      data: { Name: { type: 'string', value: 'Alpha' } },
    })
    const beta = createRecord(alpha.state, admin.token, 101, {
      group: fieldNode?.id,
      structure_element: fieldName?.tabId,
      data: { Name: { type: 'string', value: 'Beta' } },
    })
    const alphaId = beta.state.constructorRecords.find((record) => record.values.some((value) => value.value === 'Alpha'))?.id
    const betaId = beta.state.constructorRecords.find((record) => record.values.some((value) => value.value === 'Beta'))?.id
    const pad = createRecord(beta.state, admin.token, 101, {
      group: padNode?.id,
      structure_element: padName?.tabId,
      data: {
        Name: { type: 'string', value: 'Pad 1' },
        [padLink?.nameEn ?? 'Field']: { type: 'string', value: `@record:${alphaId}` },
      },
    })
    const padId = pad.state.constructorRecords.find((record) => record.nodeId === padNode?.id)?.id
    const matching = createRecord(pad.state, admin.token, 101, {
      group: wellNode?.id,
      structure_element: wellName?.tabId,
      data: {
        Name: { type: 'string', value: 'Well 1' },
        [wellPad?.nameEn ?? 'Pad']: { type: 'string', value: `@record:${padId}` },
        [wellField?.nameEn ?? 'Field']: { type: 'string', value: `@record:${alphaId}` },
      },
    })
    expect(matching.status).toBe(201)
    const mismatched = createRecord(matching.state, admin.token, 101, {
      group: wellNode?.id,
      structure_element: wellName?.tabId,
      data: {
        Name: { type: 'string', value: 'Well 2' },
        [wellPad?.nameEn ?? 'Pad']: { type: 'string', value: `@record:${padId}` },
        [wellField?.nameEn ?? 'Field']: { type: 'string', value: `@record:${betaId}` },
      },
    })
    expect(codeOf(mismatched)).toBe('invalid_relation')
    expect(mismatched.state.constructorRecords).toHaveLength(matching.state.constructorRecords.length)
  })

  it('requires confirmation for dependent records and leaves data unchanged when the set differs', () => {
    const admin = session('admin.a@example.test')
    const applied = applyConstructorTemplate(admin.state, admin.token, 101, CORE_STORAGE_TEMPLATE_ID)
    const fieldNode = applied.state.constructorNodes.find((node) => node.nameEn === 'Field' && node.organizationId === 101)
    const padNode = applied.state.constructorNodes.find((node) => node.nameEn === 'Pad' && node.organizationId === 101)
    expect(fieldNode && padNode).toBeTruthy()
    const fieldName = applied.state.constructorFields.find((field) => field.nodeId === fieldNode?.id && field.systemRelation !== true)
    const padName = applied.state.constructorFields.find((field) => field.nodeId === padNode?.id && field.systemRelation !== true)
    const padLink = applied.state.constructorFields.find((field) => field.nodeId === padNode?.id && field.relationTargetNodeId === fieldNode?.id)
    const fieldRow = createRecord(applied.state, admin.token, 101, {
      group: fieldNode?.id,
      structure_element: fieldName?.tabId,
      data: { [fieldName?.nameEn ?? 'Name']: { type: 'string', value: 'Приобское' } },
    })
    const fieldRecordId = (fieldRow.body as { id: number }).id
    const padRow = createRecord(fieldRow.state, admin.token, 101, {
      group: padNode?.id,
      structure_element: padName?.tabId,
      data: {
        [padName?.nameEn ?? 'Name']: { type: 'string', value: 'Куст 1' },
        [padLink?.nameEn ?? 'Field']: { type: 'string', value: `@record:${fieldRecordId}` },
      },
    })
    expect(padRow.status).toBe(201)
    const preview = previewRecordDeletion(padRow.state, admin.token, 101, fieldRecordId)
    const body = preview.body as { confirm: string; dependents: Array<{ id: number }> }
    expect(body.dependents.length).toBeGreaterThan(0)
    const cancelled = padRow.state.constructorRecords.length
    const stale = deleteRecord(padRow.state, admin.token, 101, fieldRecordId, '0')
    expect(codeOf(stale)).toBe('stale_dependents')
    expect(stale.state.constructorRecords.length).toBe(cancelled)
    const removed = deleteRecord(padRow.state, admin.token, 101, fieldRecordId, body.confirm)
    expect(removed.status).toBe(204)
    expect(removed.state.constructorRecords.some((record) => record.id === fieldRecordId)).toBe(false)
  })

  it('does not let a reader change the schema and keeps an old report value', () => {
    const admin = session('admin.a@example.test')
    const node = createNode(admin.state, admin.token, 101, { name_en: 'Sample', name_ru: 'Проба', parent: 0, organization: 101 })
    const nodeId = (node.body as { id: number }).id
    const field = createField(node.state, admin.token, 101, {
      name_en: 'Mass',
      name_ru: 'Масса',
      type: 'string',
      group: nodeId,
    })
    const fieldId = (field.body as { id: number }).id
    const row = createRecord(field.state, admin.token, 101, {
      group: nodeId,
      data: { Mass: { type: 'string', value: '12' } },
    })
    const reader = session('constructor.reader@example.test', row.state)
    expect(deleteField(reader.state, reader.token, 101, fieldId).status).toBe(403)
    const renamed = updateField(row.state, admin.token, 101, fieldId, {
      name_en: 'Weight',
      name_ru: 'Вес',
      type: 'string',
      group: nodeId,
    })
    const report = combinedConstructorData(renamed.state, admin.token, 101, [{ group: nodeId, fields: [fieldId] }])
    const reports = report.body as Array<{ data: { objects: Array<{ data: Record<string, { value: string }> }> } }>
    expect(reports[0]?.data.objects[0]?.data.Weight?.value).toBe('12')
  })

  it('migrates an older document without dropping constructor ids', () => {
    const seed = createSeed()
    const legacy = {
      ...seed,
      schemaVersion: 17,
      constructorTemplates: undefined,
      constructorSetups: undefined,
      constructorNodes: [{ id: 4, organizationId: 101, parentId: null, nameEn: 'Kept', nameRu: 'Сохранён', relatedNodeIds: [] }],
      constructorFields: [{
        id: 9,
        organizationId: 101,
        nodeId: 4,
        tabId: null,
        nameEn: 'Kind',
        nameRu: 'Вид',
        type: 'dropdown' as const,
        dropdownChoices: ['Керн'],
      }],
      constructorRecords: [{
        id: 3,
        organizationId: 101,
        nodeId: 4,
        tabId: null,
        values: [{ fieldId: 9, value: 'Керн' }],
      }],
    } as unknown as MockState
    const migrated = migrateMockDocument(legacy)
    expect(migrated?.state.constructorNodes[0]?.id).toBe(4)
    expect(migrated?.state.constructorRecords[0]?.id).toBe(3)
    expect(migrated?.state.constructorFields[0]?.directoryId).toContain('constructor-field-9')
    expect(migrated?.state.constructorRecords[0]?.values[0]?.value.startsWith('@directory:')).toBe(true)
    const second = migrateMockDocument(migrated!.state)
    expect(second?.changed).toBe(false)
  })

  it('offers the handoff laboratory template and does not rewrite an older structure', () => {
    const admin = session('admin.a@example.test')
    const listed = listConstructorTemplates(admin.state, admin.token, 101)
    const templates = (listed.body as { templates: Array<{ id: string; directoryTitles?: string[] }> }).templates
    expect(templates.some((item) => item.id === OIL_GAS_CORE_LAB_ID)).toBe(true)
    expect(templates.some((item) => item.id === CORE_STORAGE_TEMPLATE_ID)).toBe(false)
    expect(templates.find((item) => item.id === OIL_GAS_CORE_LAB_ID)?.directoryTitles).toContain('Тип образца')
    const legacy = applyConstructorTemplate(withDirectoryAdmin(admin.state), admin.token, 101, CORE_STORAGE_TEMPLATE_ID)
    const legacyCount = legacy.state.constructorNodes.filter((node) => node.organizationId === 101).length
    const blocked = applyConstructorTemplate(legacy.state, admin.token, 101, OIL_GAS_CORE_LAB_ID)
    expect(codeOf(blocked)).toBe('structure_exists')
    expect(blocked.state.constructorNodes.filter((node) => node.organizationId === 101)).toHaveLength(legacyCount)
    expect(previewFailureBlocksDelete(404)).toBe(true)
  })

  it('applies the handoff laboratory links and rejects a core and fluid for the same sample', () => {
    const admin = session('admin.a@example.test')
    const applied = applyConstructorTemplate(withDirectoryAdmin(admin.state), admin.token, 101, OIL_GAS_CORE_LAB_ID)
    expect(applied.status).toBe(201)
    const orgNodes = applied.state.constructorNodes.filter((node) => node.organizationId === 101)
    expect(orgNodes.map((node) => node.nameEn)).toEqual([
      'Field', 'Well pad', 'Well', 'Wellbore', 'Sample', 'Core', 'Fluids', 'Studies', 'Study results',
    ])
    expect(orgNodes.some((node) => node.nameRu === 'Образец')).toBe(false)
    expect(applied.state.constructorRecords.filter((record) => record.organizationId === 101)).toHaveLength(0)
    const node = (name: string) => orgNodes.find((item) => item.nameEn === name)
    const refOf = (state: MockState, title: string, label: string) => {
      const definition = state.directoryDefinitions.find((item) => item.organizationId === 101 && item.title === title)
      const titleField = definition?.fields[0]
      const entry = state.directoryEntries.find((item) => item.directoryId === definition?.id && titleField && item.values[titleField.id] === label)
      return entry ? directoryRef(entry.id) : ''
    }
    const add = (state: MockState, name: string, data: Record<string, { type: string; value: string }>) => {
      const owner = node(name)
      return createRecord(state, admin.token, 101, { group: owner?.id, data })
    }
    const field = add(applied.state, 'Field', { Description: { type: 'string', value: 'Приобское' } })
    const fieldId = field.state.constructorRecords.at(-1)?.id ?? 0
    const pad = add(field.state, 'Well pad', {
      Description: { type: 'string', value: 'Куст 1' },
      'Field ID': { type: 'string', value: `@record:${fieldId}` },
    })
    const padId = pad.state.constructorRecords.at(-1)?.id ?? 0
    const well = add(pad.state, 'Well', {
      Description: { type: 'string', value: '101' },
      'Well pad ID': { type: 'string', value: `@record:${padId}` },
      'Field ID': { type: 'string', value: `@record:${fieldId}` },
    })
    expect(well.status).toBe(201)
    const otherField = add(well.state, 'Field', { Description: { type: 'string', value: 'Другое' } })
    const otherFieldId = otherField.state.constructorRecords.at(-1)?.id ?? 0
    const mismatched = add(otherField.state, 'Well', {
      Description: { type: 'string', value: '102' },
      'Well pad ID': { type: 'string', value: `@record:${padId}` },
      'Field ID': { type: 'string', value: `@record:${otherFieldId}` },
    })
    expect(codeOf(mismatched)).toBe('invalid_relation')
    const wellId = well.state.constructorRecords.find((record) => record.values.some((value) => value.value === '101'))?.id ?? 0
    const bore = add(well.state, 'Wellbore', {
      Description: { type: 'string', value: 'Ствол 1' },
      'Well ID': { type: 'string', value: `@record:${wellId}` },
    })
    const boreId = bore.state.constructorRecords.at(-1)?.id ?? 0
    const sample = add(bore.state, 'Sample', {
      Description: { type: 'string', value: 'Проба 1' },
      'Well ID': { type: 'string', value: `@record:${wellId}` },
      'Wellbore ID': { type: 'string', value: `@record:${boreId}` },
    })
    expect(sample.status).toBe(201)
    const sampleId = sample.state.constructorRecords.at(-1)?.id ?? 0
    const full = add(sample.state, 'Core', {
      Description: { type: 'string', value: 'Керн 1' },
      'Sample ID': { type: 'string', value: `@record:${sampleId}` },
      'Sample type': { type: 'dropdown', value: refOf(sample.state, 'Тип образца', 'Полноразмерный керн') },
    })
    expect(full.status).toBe(201)
    const fullId = full.state.constructorRecords.at(-1)?.id ?? 0
    const secondFull = add(full.state, 'Core', {
      Description: { type: 'string', value: 'Керн 2' },
      'Sample ID': { type: 'string', value: `@record:${sampleId}` },
      'Sample type': { type: 'dropdown', value: refOf(full.state, 'Тип образца', 'Полноразмерный') },
    })
    expect(codeOf(secondFull)).toBe('invalid_relation')
    const cylinder = add(full.state, 'Core', {
      Description: { type: 'string', value: 'Цилиндр' },
      'Sample ID': { type: 'string', value: `@record:${sampleId}` },
      'Sample type': { type: 'dropdown', value: refOf(full.state, 'Тип образца', 'Цилиндр 60x20 мм') },
    })
    expect(codeOf(cylinder)).toBe('invalid_relation')
    const subsample = add(full.state, 'Core', {
      Description: { type: 'string', value: 'Цилиндр' },
      'Sample ID': { type: 'string', value: `@record:${sampleId}` },
      'Sample type': { type: 'dropdown', value: refOf(full.state, 'Тип образца', 'Цилиндр 60x20 мм') },
      'Source sample ID': { type: 'string', value: `@record:${fullId}` },
    })
    expect(subsample.status).toBe(201)
    const fluid = add(subsample.state, 'Fluids', {
      Description: { type: 'string', value: 'Нефть 1' },
      'Sample ID': { type: 'string', value: `@record:${sampleId}` },
    })
    expect(codeOf(fluid)).toBe('invalid_relation')
    const coreNode = node('Core')
    const description = subsample.state.constructorFields.find((field) => field.nodeId === coreNode?.id && field.nameEn === 'Description')
    const report = combinedConstructorData(subsample.state, admin.token, 101, [{ group: coreNode?.id, fields: [description?.id ?? 0] }])
    const rows = (report.body as Array<{ data: { objects: Array<{ data: Record<string, { value: string }> }> } }>)[0]
    expect(rows?.data.objects.some((row) => row.data['Проба / Название']?.value)).toBe(true)
  })

  it('keeps core and fluid rules after a directory value is renamed and copies the key into another organization', () => {
    const admin = session('admin.a@example.test', withDirectoryAdmin(createSeed()))
    const applied = applyConstructorTemplate(admin.state, admin.token, 101, OIL_GAS_CORE_LAB_ID)
    expect(applied.status).toBe(201)
    const orgNodes = applied.state.constructorNodes.filter((node) => node.organizationId === 101)
    const node = (name: string) => orgNodes.find((item) => item.nameEn === name)
    const definition = applied.state.directoryDefinitions.find((item) => item.organizationId === 101 && item.title === 'Тип образца')
    const titleField = definition?.fields[0]
    const entryFor = (state: MockState, label: string) => state.directoryEntries.find((item) =>
      item.directoryId === definition?.id && titleField && item.values[titleField.id] === label,
    )
    const fullEntry = entryFor(applied.state, 'Полноразмерный керн')
    const cylinderEntry = entryFor(applied.state, 'Цилиндр 60x20 мм')
    expect(fullEntry?.semanticKey).toBe('полноразмерный керн')
    expect(cylinderEntry?.semanticKey).toBe('цилиндр 60x20 мм')
    const renamed = updateDirectoryRecord(applied.state, admin.token, definition!.id, fullEntry!.id, {
      organizationId: 101,
      expectedRevision: fullEntry!.revision,
      values: { [titleField!.id]: 'Керн целиком' },
    })
    expect(renamed.status).toBe(200)
    const renamedEntry = renamed.state.directoryEntries.find((item) => item.id === fullEntry!.id)
    expect(renamedEntry?.semanticKey).toBe('полноразмерный керн')
    const add = (state: MockState, name: string, data: Record<string, { type: string; value: string }>) => {
      const owner = node(name)
      return createRecord(state, admin.token, 101, { group: owner?.id, data })
    }
    const field = add(renamed.state, 'Field', { Description: { type: 'string', value: 'Приобское' } })
    const fieldId = field.state.constructorRecords.at(-1)?.id ?? 0
    const pad = add(field.state, 'Well pad', {
      Description: { type: 'string', value: 'Куст 1' },
      'Field ID': { type: 'string', value: `@record:${fieldId}` },
    })
    const padId = pad.state.constructorRecords.at(-1)?.id ?? 0
    const well = add(pad.state, 'Well', {
      Description: { type: 'string', value: '101' },
      'Well pad ID': { type: 'string', value: `@record:${padId}` },
      'Field ID': { type: 'string', value: `@record:${fieldId}` },
    })
    const wellId = well.state.constructorRecords.at(-1)?.id ?? 0
    const bore = add(well.state, 'Wellbore', {
      Description: { type: 'string', value: 'Ствол 1' },
      'Well ID': { type: 'string', value: `@record:${wellId}` },
    })
    const boreId = bore.state.constructorRecords.at(-1)?.id ?? 0
    const sample = add(bore.state, 'Sample', {
      Description: { type: 'string', value: 'Проба 1' },
      'Well ID': { type: 'string', value: `@record:${wellId}` },
      'Wellbore ID': { type: 'string', value: `@record:${boreId}` },
    })
    const sampleId = sample.state.constructorRecords.at(-1)?.id ?? 0
    const full = add(sample.state, 'Core', {
      Description: { type: 'string', value: 'Керн 1' },
      'Sample ID': { type: 'string', value: `@record:${sampleId}` },
      'Sample type': { type: 'dropdown', value: directoryRef(fullEntry!.id) },
    })
    expect(full.status).toBe(201)
    const second = add(full.state, 'Core', {
      Description: { type: 'string', value: 'Керн 2' },
      'Sample ID': { type: 'string', value: `@record:${sampleId}` },
      'Sample type': { type: 'dropdown', value: directoryRef(fullEntry!.id) },
    })
    expect(codeOf(second)).toBe('invalid_relation')
    const withoutSource = add(full.state, 'Core', {
      Description: { type: 'string', value: 'Цилиндр' },
      'Sample ID': { type: 'string', value: `@record:${sampleId}` },
      'Sample type': { type: 'dropdown', value: directoryRef(cylinderEntry!.id) },
    })
    expect(codeOf(withoutSource)).toBe('invalid_relation')
    const saved = saveConstructorTemplate(full.state, admin.token, 101, {
      title: 'После переименования',
      industry: 'Нефтегаз',
    })
    expect(saved.status).toBe(201)
    const stored = saved.state.constructorTemplates?.find((item) => item.title === 'После переименования')
    const copied = stored?.payload.directories.find((item) => item.title === 'Тип образца')
    const renamedIndex = copied?.values.indexOf('Керн целиком') ?? -1
    expect(copied?.valueKeys?.[renamedIndex]).toBe('полноразмерный керн')
    const copiedTemplate = { ...stored!, id: `${stored!.id}-org-102`, organizationId: 102 }
    const otherOrg = {
      ...saved.state,
      constructorTemplates: [...(saved.state.constructorTemplates ?? []), copiedTemplate],
      memberships: [...saved.state.memberships, { id: 'mem-2-102', userId: 2, organizationId: 102, kind: 'laboratory' as const }],
      assignments: [...saved.state.assignments, {
        id: 'asg-admin-102',
        userId: 2,
        roleId: 'role-lab-admin',
        scope: { type: 'organization' as const, organizationId: 102, corporationId: 1 },
      }],
    }
    const appliedOther = applyConstructorTemplate(otherOrg, admin.token, 102, copiedTemplate.id)
    expect(appliedOther.status).toBe(201)
    const otherDefinition = appliedOther.state.directoryDefinitions.find((item) => item.organizationId === 102 && item.title === 'Тип образца')
    const otherTitle = otherDefinition?.fields[0]
    const otherEntry = appliedOther.state.directoryEntries.find((item) =>
      item.directoryId === otherDefinition?.id && otherTitle && item.values[otherTitle.id] === 'Керн целиком',
    )
    expect(otherEntry?.semanticKey).toBe('полноразмерный керн')
    expect(appliedOther.state.constructorRecords.filter((record) => record.organizationId === 102)).toHaveLength(0)
  })

  it('assigns the next identifier and lists a related record as id and name', () => {
    const admin = session('admin.a@example.test', withDirectoryAdmin(createSeed()))
    const applied = applyConstructorTemplate(admin.state, admin.token, 101, OIL_GAS_CORE_LAB_ID)
    expect(applied.status).toBe(201)
    const fieldNode = applied.state.constructorNodes.find((node) => node.organizationId === 101 && node.nameEn === 'Field')
    const first = createRecord(applied.state, admin.token, 101, {
      group: fieldNode?.id,
      data: { Description: { type: 'string', value: 'Тестовое месторождение' } },
    })
    expect(first.status).toBe(201)
    const identifier = first.state.constructorFields.find((field) => field.nodeId === fieldNode?.id && field.nameEn === 'Identifier')
    const firstRecord = first.state.constructorRecords.at(-1)
    expect(firstRecord?.values.find((value) => value.fieldId === identifier?.id)?.value).toBe('1')
    const second = createRecord(first.state, admin.token, 101, {
      group: fieldNode?.id,
      data: { Description: { type: 'string', value: 'Второе' } },
    })
    expect(second.state.constructorRecords.at(-1)?.values.find((value) => value.fieldId === identifier?.id)?.value).toBe('2')
    const options = listRecordOptions(second.state, admin.token, 101, fieldNode?.id ?? 0, null)
    expect(options.status).toBe(200)
    const labels = (options.body as Array<{ label: string }>).map((item) => item.label)
    expect(labels).toEqual(['1 — Тестовое месторождение', '2 — Второе'])
  })

  it('applies a template to an organization that has no structure and reports that fact', () => {
    const admin = session('admin.a@example.test')
    const before = listConstructorTemplates(admin.state, admin.token, 101)
    expect((before.body as { hasStructure: boolean }).hasStructure).toBe(false)
    const applied = applyConstructorTemplate(admin.state, admin.token, 101, CORE_STORAGE_TEMPLATE_ID, { replace: true })
    expect(applied.status).toBe(201)
    expectTemplateShape(applied.state, 101, CORE_STORAGE_TEMPLATE.payload)
    expect(applied.state.constructorNodes.filter((node) => node.organizationId === 102)).toHaveLength(0)
    expect(applied.state.employees).toEqual(admin.state.employees)
  })

  it('replaces one organization schema and leaves the template and other organizations', () => {
    const { admin, applied, manual, recorded, saved, planted } = organizationWithStructure()
    expect(applied.status).toBe(201)
    expect(recorded.status).toBe(201)
    expect(saved.status).toBe(201)
    const listed = listConstructorTemplates(planted, admin.token, 101)
    expect((listed.body as { hasStructure: boolean }).hasStructure).toBe(true)
    const templatesBefore = JSON.stringify(planted.constructorTemplates)
    const labBefore = JSON.stringify(OIL_GAS_CORE_LAB_TEMPLATE)
    const coreBefore = JSON.stringify(CORE_STORAGE_TEMPLATE)
    const oldNodeIds = planted.constructorNodes.filter((node) => node.organizationId === 101).map((node) => node.id)
    const oldFieldIds = planted.constructorFields.filter((field) => field.organizationId === 101).map((field) => field.id)
    const oldTabIds = planted.constructorTabs.filter((tab) => tab.organizationId === 101).map((tab) => tab.id)
    expect(planted.constructorNodes.some((node) => node.organizationId === 101 && node.nameEn === 'LegacyExtra')).toBe(true)

    const replaced = applyConstructorTemplate(planted, admin.token, 101, CORE_STORAGE_TEMPLATE_ID, { replace: true })
    expect(replaced.status).toBe(201)
    expectTemplateShape(replaced.state, 101, CORE_STORAGE_TEMPLATE.payload)
    expect(replaced.state.constructorNodes.some((node) => oldNodeIds.includes(node.id))).toBe(false)
    expect(replaced.state.constructorFields.some((field) => oldFieldIds.includes(field.id))).toBe(false)
    expect(replaced.state.constructorTabs.some((tab) => oldTabIds.includes(tab.id))).toBe(false)
    expect(replaced.state.constructorNodes.some((node) => node.organizationId === 101 && node.nameEn === 'LegacyExtra')).toBe(false)
    expect(replaced.state.constructorRecords.some((record) => record.organizationId === 101)).toBe(false)
    expect(replaced.state.constructorRecords.some((record) => record.values.some((value) => value.value === 'УДАЛИТЬ-МЕНЯ'))).toBe(false)
    expect(replaced.state.directoryDefinitions.some((item) => item.organizationId === 101 && item.key.startsWith('constructor-template-'))).toBe(false)
    expect(replaced.state.directoryDefinitions.some((item) => item.id === manual.id)).toBe(true)
    expect(replaced.state.constructorTemplates && JSON.stringify(replaced.state.constructorTemplates)).toBe(templatesBefore)
    expect(JSON.stringify(OIL_GAS_CORE_LAB_TEMPLATE)).toBe(labBefore)
    expect(JSON.stringify(CORE_STORAGE_TEMPLATE)).toBe(coreBefore)
    expect(replaced.state.constructorTemplates?.some((item) => item.payload.nodes.some((node) => node.nameEn === 'LegacyExtra'))).toBe(true)

    expect(replaced.state.constructorNodes.filter((node) => node.organizationId === 102).map((node) => node.id)).toEqual([880])
    expect(replaced.state.constructorTabs.filter((tab) => tab.organizationId === 102).map((tab) => tab.id)).toEqual([881])
    expect(replaced.state.constructorFields.filter((field) => field.organizationId === 102).map((field) => field.id)).toEqual([882])
    expect(replaced.state.constructorRecords.filter((record) => record.organizationId === 102).map((record) => record.values[0]?.value)).toEqual(['keep'])
    expect(replaced.state.directoryDefinitions.some((item) => item.id === 'dir-102-template')).toBe(true)
    expect(replaced.state.directoryDefinitions.some((item) => item.id === constructorDirectory(102).id)).toBe(true)
    expect(replaced.state.employees).toEqual(planted.employees)
    expect(replaced.state.organizations).toEqual(planted.organizations)

    const cancelled = applyConstructorTemplate(replaced.state, admin.token, 101, OIL_GAS_CORE_LAB_ID)
    expect(codeOf(cancelled)).toBe('structure_exists')
    expect(cancelled.state.constructorNodes).toEqual(replaced.state.constructorNodes)
    expect(cancelled.state.constructorFields).toEqual(replaced.state.constructorFields)
    expect(cancelled.state.constructorRecords).toEqual(replaced.state.constructorRecords)

    const again = applyConstructorTemplate(replaced.state, admin.token, 101, OIL_GAS_CORE_LAB_ID, { replace: true })
    expect(again.status).toBe(201)
    expectTemplateShape(again.state, 101, OIL_GAS_CORE_LAB_TEMPLATE.payload)
    expect(again.state.constructorNodes.filter((node) => node.organizationId === 101)).toHaveLength(OIL_GAS_CORE_LAB_TEMPLATE.payload.nodes.length)
    expect(again.state.directoryDefinitions.filter((item) => item.organizationId === 101 && item.key.startsWith('constructor-template-'))).toHaveLength(OIL_GAS_CORE_LAB_TEMPLATE.payload.directories.length)
    expect(again.state.directoryDefinitions.some((item) => item.organizationId === 101 && item.key.endsWith('-2'))).toBe(false)
    expect(again.state.constructorNodes.some((node) => node.id === 880)).toBe(true)
    expect(JSON.stringify(again.state.constructorTemplates)).toBe(templatesBefore)
  })

  it('leaves the schema unchanged when replacement is refused or the template cannot be applied', () => {
    const { admin, planted } = organizationWithStructure()
    const reader = session('constructor.reader@example.test', planted)
    const denied = applyConstructorTemplate(reader.state, reader.token, 101, CORE_STORAGE_TEMPLATE_ID, { replace: true })
    expect(denied.status).toBe(403)
    expect(denied.state.constructorNodes).toBe(reader.state.constructorNodes)

    const keeper = session('admin.a@example.test', withoutSchemaDelete(planted))
    const blocked = applyConstructorTemplate(keeper.state, keeper.token, 101, CORE_STORAGE_TEMPLATE_ID, { replace: true })
    expect(blocked.status).toBe(403)
    expect(blocked.state.constructorNodes).toEqual(keeper.state.constructorNodes)
    expect(blocked.state.constructorFields).toEqual(keeper.state.constructorFields)

    const missing = applyConstructorTemplate(planted, admin.token, 101, 'missing-template', { replace: true })
    expect(missing.status).toBe(404)
    expect(missing.state).toBe(planted)

    const cyclic: MockState = {
      ...planted,
      constructorTemplates: [...(planted.constructorTemplates ?? []), {
        id: 'ctpl-cycle',
        organizationId: 101,
        system: false,
        title: 'Цикл',
        industry: 'Тест',
        description: '',
        payload: {
          directories: [],
          nodes: [
            { key: 'a', parentKey: 'b', nameEn: 'A', nameRu: 'А', relatedKeys: [], tabs: [], fields: [] },
            { key: 'b', parentKey: 'a', nameEn: 'B', nameRu: 'Б', relatedKeys: [], tabs: [], fields: [] },
          ],
        },
        createdAt: '2026-01-01T00:00:00.000Z',
      }],
    }
    const invalid = applyConstructorTemplate(cyclic, admin.token, 101, 'ctpl-cycle', { replace: true })
    expect(codeOf(invalid)).toBe('invalid_template')
    expect(invalid.state.constructorNodes).toBe(cyclic.constructorNodes)
    expect(invalid.state.constructorFields).toBe(cyclic.constructorFields)
    expect(invalid.state.constructorRecords).toBe(cyclic.constructorRecords)
  })
})
