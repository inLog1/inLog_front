import { describe, expect, it } from 'vitest'
import { loginWithPassword } from '../auth/flow'
import { MOCK_SCHEMA_VERSION, PUBLIC_FIXTURE_PASSWORD } from '../db/constants'
import { migrateMockDocument } from '../db/migrate'
import { createSeed } from '../db/seed'
import type { MockState } from '../db/types'
import { createNode, createRecord, updateNode, updateRecord } from '../constructor/service'
import { applyConstructorTemplate, saveConstructorTemplate } from '../constructor/templates'
import { STEEL_PIPE_TEMPLATE_ID } from '../../../entities/admin/model/constructor-steel-template'
import {
  createReportTemplate,
  deleteReportTemplate,
  listReportTemplates,
  readReportTemplate,
  updateReportTemplate,
} from './templates'

function session(email = 'owner@example.test') {
  const logged = loginWithPassword(createSeed(), email, PUBLIC_FIXTURE_PASSWORD)
  return { state: logged.state, token: (logged.body as { access_token: string }).access_token }
}

describe('constructor document migration 23', () => {
  it('adds an empty report template list and keeps existing rows', () => {
    const seed = createSeed()
    const legacy = { ...seed, schemaVersion: 22, reportTemplates: undefined } as MockState
    const first = migrateMockDocument(legacy)
    expect(first?.changed).toBe(true)
    expect(first?.state.schemaVersion).toBe(MOCK_SCHEMA_VERSION)
    expect(first?.state.reportTemplates).toEqual([])
    expect(first?.state.constructorNodes).toEqual(seed.constructorNodes)
    expect(first?.state.users.map((user) => user.id)).toEqual(seed.users.map((user) => user.id))
    const second = migrateMockDocument(first!.state)
    expect(second?.changed).toBe(false)
    expect(second?.state.reportTemplates).toEqual([])
  })
})

describe('report templates', () => {
  it('keeps templates private to the owner and organization', () => {
    const owner = session()
    const nodes = createNode(owner.state, owner.token, 102, { organization: 102, name_en: 'Plant', name_ru: 'Завод', parent: 0 })
    const nodeId = (nodes.body as { id: number }).id
    const created = createReportTemplate(nodes.state, owner.token, 102, {
      title: 'Плавка',
      nodeIds: [nodeId],
      tabIds: [],
      fieldIds: [],
      filters: [],
      pathId: null,
      ownerUserId: 99,
      organizationId: 101,
    })
    expect(created.status).toBe(400)
    const withField = createNode(nodes.state, owner.token, 102, { organization: 102, name_en: 'Row', name_ru: 'Строка', parent: 0 })
    expect(withField.status).toBe(201)
    const empty = createReportTemplate(withField.state, owner.token, 102, {
      title: 'Пустой',
      nodeIds: [nodeId],
      tabIds: [],
      fieldIds: [],
      filters: [],
      pathId: null,
    })
    expect(empty.status).toBe(400)
    const reader = session('pending@example.test')
    expect(listReportTemplates(reader.state, reader.token, 102).status).toBe(403)
    expect(createReportTemplate(reader.state, reader.token, 102, {
      title: 'Чужой',
      nodeIds: [nodeId],
      tabIds: [],
      fieldIds: [1],
      filters: [],
      pathId: null,
    }).status).toBe(403)
  })

  it('creates, updates the same id, rejects a duplicate and deletes without rows', () => {
    const owner = session()
    const applied = applyConstructorTemplate(owner.state, owner.token, 102, STEEL_PIPE_TEMPLATE_ID)
    expect(applied.status).toBe(201)
    const node = applied.state.constructorNodes.find((item) => item.organizationId === 102)!
    const field = applied.state.constructorFields.find((item) => item.organizationId === 102 && item.nodeId === node.id)!
    const beforeRecords = applied.state.constructorRecords
    const created = createReportTemplate(applied.state, owner.token, 102, {
      title: 'Контроль',
      nodeIds: [node.id],
      tabIds: [],
      fieldIds: [field.id],
      filters: [{ columnId: `${node.id}:0:${field.id}`, kind: 'text', text: 'мм' }],
      pathId: 'main',
    })
    expect(created.status).toBe(201)
    const saved = created.body as { id: string; revision: number; ownerUserId?: number }
    expect(saved.ownerUserId).toBeUndefined()
    const duplicate = createReportTemplate(created.state, owner.token, 102, {
      title: 'контроль',
      nodeIds: [node.id],
      tabIds: [],
      fieldIds: [field.id],
      filters: [],
      pathId: null,
    })
    expect(duplicate.status).toBe(409)
    const updated = updateReportTemplate(created.state, owner.token, 102, saved.id, {
      title: 'Контроль 2',
      nodeIds: [node.id],
      tabIds: [],
      fieldIds: [field.id],
      filters: [],
      pathId: 'other',
      revision: saved.revision,
    })
    expect(updated.status).toBe(200)
    expect((updated.body as { id: string }).id).toBe(saved.id)
    const stale = updateReportTemplate(updated.state, owner.token, 102, saved.id, {
      title: 'Контроль 3',
      nodeIds: [node.id],
      tabIds: [],
      fieldIds: [field.id],
      filters: [],
      pathId: null,
      revision: saved.revision,
    })
    expect(stale.status).toBe(409)
    expect(stale.state).toBe(updated.state)
    const withReader: MockState = {
      ...updated.state,
      roles: [...updated.state.roles, { id: 'role-report-reader', displayName: 'Чтение отчётов', grantIds: ['g-reports-read'], delegationGrantIds: [] }],
      assignments: [...updated.state.assignments, { id: 'asg-report-reader', userId: 4, roleId: 'role-report-reader', scope: { type: 'organization', organizationId: 102, corporationId: 1 } }],
    }
    const otherLogin = loginWithPassword(withReader, 'employee.b@example.test', PUBLIC_FIXTURE_PASSWORD)
    expect(readReportTemplate(otherLogin.state, (otherLogin.body as { access_token: string }).access_token, 102, saved.id).status).toBe(404)
    expect(listReportTemplates(updated.state, owner.token, 101).body).toEqual({ templates: [] })
    const removed = deleteReportTemplate(updated.state, owner.token, 102, saved.id)
    expect(removed.status).toBe(200)
    expect(removed.state.constructorRecords).toEqual(beforeRecords)
    expect(listReportTemplates(removed.state, owner.token, 102).body).toEqual({ templates: [] })
  })
})

describe('structural links', () => {
  it('accepts a parallel branch once and refuses a descendant', () => {
    const owner = session()
    const left = createNode(owner.state, owner.token, 102, { organization: 102, name_en: 'Left', name_ru: 'Левая', parent: 0 })
    const leftId = (left.body as { id: number }).id
    const right = createNode(left.state, owner.token, 102, { organization: 102, name_en: 'Right', name_ru: 'Правая', parent: 0 })
    const rightId = (right.body as { id: number }).id
    const child = createNode(right.state, owner.token, 102, { organization: 102, name_en: 'Child', name_ru: 'Потомок', parent: leftId })
    const childId = (child.body as { id: number }).id
    const linked = updateNode(child.state, owner.token, 102, leftId, {
      name_en: 'Left',
      name_ru: 'Левая',
      parent: 0,
      related_groups: [rightId],
      sync_relation_fields: true,
    })
    expect(linked.status).toBe(200)
    const again = updateNode(linked.state, owner.token, 102, leftId, {
      name_en: 'Left',
      name_ru: 'Левая',
      parent: 0,
      related_groups: [rightId],
      sync_relation_fields: true,
    })
    expect(again.status).toBe(200)
    expect(again.state.constructorFields.filter((field) => field.nodeId === leftId && field.autoRelation)).toHaveLength(1)
    const descendant = updateNode(again.state, owner.token, 102, leftId, {
      name_en: 'Left',
      name_ru: 'Левая',
      parent: 0,
      related_groups: [rightId, childId],
    })
    expect(descendant.status).toBe(400)
    expect(descendant.state.constructorNodes.find((node) => node.id === leftId)?.relatedNodeIds).toEqual([rightId])
  })

  it('renames a steel sample without losing the prepared-sample rule', () => {
    const owner = session()
    const applied = applyConstructorTemplate(owner.state, owner.token, 102, STEEL_PIPE_TEMPLATE_ID)
    const sample = applied.state.constructorNodes.find((node) => node.organizationId === 102 && node.templateKey === 'steel-node-7')!
    const renamed = updateNode(applied.state, owner.token, 102, sample.id, {
      name_en: 'Specimen',
      name_ru: 'Образец',
      parent: sample.parentId ?? 0,
      related_groups: sample.relatedNodeIds,
    })
    expect(renamed.status).toBe(200)
    expect(renamed.state.constructorNodes.find((node) => node.id === sample.id)?.templateKey).toBe('steel-node-7')
    const fields = renamed.state.constructorFields.filter((field) => field.nodeId === sample.id)
    const entry = (key: string, label: string) => {
      const field = fields.find((item) => item.templateKey === key)!
      return renamed.state.directoryEntries.find((item) => item.directoryId === field.directoryId && Object.values(item.values).includes(label))!
    }
    const product = renamed.state.constructorNodes.find((node) => node.organizationId === 102 && node.templateKey === 'steel-node-6')!
    const productRow = createRecord(renamed.state, owner.token, 102, { group: product.id, data: {} })
    const productId = (productRow.body as { id: number }).id
    const typeField = fields.find((field) => field.templateKey === 'steel-field-52')!
    const kindField = fields.find((field) => field.templateKey === 'steel-field-107')!
    const productField = fields.find((field) => field.templateKey === 'steel-field-14')!
    const sourceField = fields.find((field) => field.templateKey === 'steel-field-106')!
    const primary = createRecord(productRow.state, owner.token, 102, {
      group: sample.id,
      data: {
        [typeField.nameEn]: { type: 'dropdown', value: `@directory:${entry('steel-field-52', 'Патрубок').id}` },
        [kindField.nameEn]: { type: 'dropdown', value: `@directory:${entry('steel-field-107', 'Первичная').id}` },
        [productField.nameEn]: { type: 'integer', value: `@record:${productId}` },
      },
    })
    expect(primary.status).toBe(201)
    const prepared = createRecord(primary.state, owner.token, 102, {
      group: sample.id,
      data: {
        [typeField.nameEn]: { type: 'dropdown', value: `@directory:${entry('steel-field-52', 'Макрошлиф').id}` },
        [kindField.nameEn]: { type: 'dropdown', value: `@directory:${entry('steel-field-107', 'Подготовленная').id}` },
        [sourceField.nameEn]: { type: 'integer', value: `@record:${(primary.body as { id: number }).id}` },
      },
    })
    expect(prepared.status).toBe(201)
    const chain = updateRecord(prepared.state, owner.token, 102, (prepared.body as { id: number }).id, {
      group: sample.id,
      data: {
        [sourceField.nameEn]: { type: 'integer', value: `@record:${(prepared.body as { id: number }).id}` },
      },
    })
    expect(chain.status).toBe(400)
    const saved = saveConstructorTemplate(prepared.state, owner.token, 102, { title: 'Трубы', industry: 'Металлургия', description: '' })
    expect(saved.state.constructorTemplates?.at(-1)?.payload.nodes.find((node) => node.key === 'steel-node-7')?.behaviorProfile).toBe('steel')
  })
})
