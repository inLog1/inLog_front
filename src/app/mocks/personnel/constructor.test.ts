import { describe, expect, it } from 'vitest'
import { directoryFieldId, personnelFieldId } from '../../../entities/personnel/model/template'
import { switchUser } from '../auth/flow'
import { createSeed } from '../db/seed'
import { migrateMockDocument } from '../db/migrate'
import { createEmptyInstallation } from '../db/empty-installation'
import type { MockState, MockUser } from '../db/types'
import { configureInstallation, createOrganization } from '../installation/service'
import { createDirectoryDefinition, updateDirectoryDefinition } from './directories'
import {
  archiveEmployee,
  createEmployee,
  listEmployees,
  readEmployee,
  readPersonnelConfig,
  updateEmployee,
  updatePersonnelConfig,
} from './employees'
import { ensureOrganizationWorkspace } from './workspace'
import { personnelConfigWrite } from '../../../entities/personnel/model/config-write'
import { defaultSampleRegistryConfig } from '../../../entities/sample/model/registry-config'
import { applyRegistryStructure } from '../samples/registry-settings'

const draft = {
  corporationName: 'Север',
  givenName: 'Алина',
  surname: 'Власова',
  email: 'owner@personal.test',
  salt: 'salt',
  hash: 'hash',
}

function installation() {
  return configureInstallation(createEmptyInstallation('personnel-constructor'), draft)
}

function tokenFor(state: MockState, userId = 1) {
  const issued = switchUser(state, userId)
  const token = issued.body && typeof issued.body === 'object' && 'access_token' in issued.body
    ? String(issued.body.access_token)
    : ''
  return { state: issued.state, token }
}

function opened() {
  const ready = installation()
  const created = createOrganization(ready, 1, {
    fullName: 'Лаборатория Север',
    shortName: 'Север',
    address: 'Полевая, 1',
    kind: 'laboratory',
  })
  if (!('organization' in created)) throw new Error('organization')
  const session = tokenFor(created.state)
  return { ...session, organizationId: created.organization.id }
}

function wire(config: {
  revision: number
  tabs: Array<Record<string, unknown>>
  fields: Array<Record<string, unknown>>
  columns: string[]
  blocks?: Array<Record<string, unknown>>
  sectionViews?: Array<Record<string, unknown>>
}) {
  return {
    tabs: config.tabs.map((tab) => ({
      id: tab.id,
      label: tab.label,
      order: tab.order,
      visible: tab.visible !== false,
      archived: tab.archived === true,
      access: tab.access,
      builtinKey: tab.builtinKey ?? null,
    })),
    blocks: (config.blocks ?? []).map((block) => ({
      id: block.id,
      tabId: block.tabId,
      label: block.label,
      kind: block.kind,
      order: block.order,
      visible: block.visible !== false,
      archived: block.archived === true,
      access: block.access,
    })),
    fields: config.fields.map((field) => ({
      id: field.id,
      label: field.label,
      tabId: field.tabId,
      blockId: field.blockId ?? null,
      group: field.group,
      type: field.type,
      directoryKey: field.directoryKey,
      required: field.required,
      visible: field.visible,
      archived: field.archived,
      order: field.order,
      constraints: field.constraints ?? null,
      access: field.access,
      origin: field.origin,
    })),
    columns: config.columns,
    sectionViews: config.sectionViews?.map((view) => ({
      id: view.id,
      label: view.label,
      order: view.order,
      visible: view.visible !== false,
    })),
  }
}

type ConfigBody = {
  config: {
    revision: number
    tabs: Array<Record<string, unknown>>
    blocks: Array<Record<string, unknown>>
    fields: Array<Record<string, unknown>>
    columns: string[]
    sectionViews: Array<Record<string, unknown>>
  }
  permissions: { structure: boolean; create: boolean }
  accessRoles: { id: string; displayName: string }[]
}

function configOf(state: MockState, token: string, organizationId: number) {
  const read = readPersonnelConfig(state, token, organizationId)
  return { read, config: (read.body as ConfigBody).config }
}

function names(organizationId: number, surname: string, given: string, extra: Record<string, string | number | boolean | null> = {}) {
  return {
    [personnelFieldId(organizationId, 'last-name')]: surname,
    [personnelFieldId(organizationId, 'first-name')]: given,
    ...extra,
  }
}

describe('personnel constructor', () => {
  it('links a sample catalog attribute into personnel and protects the source and saved values', () => {
    const first = opened()
    const registry = defaultSampleRegistryConfig()
    registry.fields.push({ id: 'shared-native', label: 'Общий код', type: 'text', section: 'origin', source: 'card', visible: true, sortable: true, filterable: true })
    const state = { ...first.state, sampleRegistrySettings: { ...first.state.sampleRegistrySettings, [first.organizationId]: registry } }
    const config = state.personnelConfigs.find((item) => item.organizationId === first.organizationId)!
    const source = personnelConfigWrite(config).fields.find((item) => item.id === personnelFieldId(first.organizationId, 'first-name'))!
    const saved = updatePersonnelConfig(state, first.token, { ...personnelConfigWrite(config), fields: [...personnelConfigWrite(config).fields, { ...source, id: 'new:shared-sample', required: false, origin: { type: 'attribute', attributeId: 'sample-attribute:shared-native' } }] })
    expect(saved.status).toBe(200)
    const renamed = applyRegistryStructure(saved.state, first.token, first.organizationId, { expectedRevision: registry.revision ?? 0, operation: { type: 'update-field', fieldId: 'shared-native', patch: { label: 'Обновлённый код' } } })
    expect(renamed.status).toBe(200)
    const projected = (readPersonnelConfig(renamed.state, first.token, first.organizationId).body as ConfigBody).config
    const linked = projected.fields.find((item) => (item.origin as { attributeId?: string } | undefined)?.attributeId === 'sample-attribute:shared-native')!
    expect(linked.label).toBe('Обновлённый код')
    const hired = createEmployee(renamed.state, first.token, { organizationId: first.organizationId, values: names(first.organizationId, 'Тестов', 'Иван', { [String(linked.id)]: 'Код-5' }) })
    expect(hired.status).toBe(201)
    const revision = (renamed.body as { revision: number }).revision
    const blocked = applyRegistryStructure(hired.state, first.token, first.organizationId, { expectedRevision: revision, operation: { type: 'update-field', fieldId: 'shared-native', patch: { type: 'number' } } })
    expect(blocked.status).toBe(409)
    expect(blocked.body).toMatchObject({ code: 'sample_field_type_locked' })
    const removal = applyRegistryStructure(hired.state, first.token, first.organizationId, { expectedRevision: revision, operation: { type: 'delete-field', fieldId: 'shared-native' } })
    expect(removal.status).toBe(409)
    expect(removal.body).toMatchObject({ code: 'sample_field_in_use' })
    expect(removal.state.employees[0].values[String(linked.id)]).toBe('Код-5')
  })
  it('adds a field from a native catalog group and keeps its source linked after rename', () => {
    const first = opened()
    const config = first.state.personnelConfigs.find((item) => item.organizationId === first.organizationId)!
    const source = config.fields.find((item) => item.key === 'first-name')!
    const saved = updatePersonnelConfig(first.state, first.token, { ...personnelConfigWrite(config), fields: [...personnelConfigWrite(config).fields, { ...personnelConfigWrite(config).fields.find((item) => item.id === source.id)!, id: 'new:from-catalog', origin: { type: 'attribute', attributeId: source.id } }] })
    expect(saved.status).toBe(200)
    const current = saved.state.personnelConfigs.find((item) => item.organizationId === first.organizationId)!
    const linked = current.fields.find((item) => item.origin?.type === 'attribute' && item.origin.attributeId === source.id)!
    expect(linked.id).not.toBe(source.id)
    const renamed = updatePersonnelConfig(saved.state, first.token, personnelConfigWrite({ ...current, fields: current.fields.map((item) => item.id === source.id ? { ...item, label: 'Обновлённое имя' } : item) }))
    expect(renamed.status).toBe(200)
    const projected = (readPersonnelConfig(renamed.state, first.token, first.organizationId).body as ConfigBody).config
    expect(projected.fields.find((item) => item.id === linked.id)?.label).toBe('Обновлённое имя')
    expect(projected.fields.find((item) => item.id === linked.id)?.origin).toEqual({ type: 'attribute', attributeId: source.id })
  })
  it('saves shared group placement and preserves it when the card constructor omits metadata', () => {
    const first = opened()
    const state = ensureOrganizationWorkspace(first.state, first.organizationId)!
    const config = state.personnelConfigs.find((item) => item.organizationId === first.organizationId)!
    const target = config.blocks!.find((block) => block.id.endsWith(':contacts'))!
    const saved = updatePersonnelConfig(state, first.token, personnelConfigWrite({ ...config, blocks: config.blocks!.map((block) => block.id === target.id ? { ...block, label: 'Связь', catalogSections: ['personnel', 'measurements'] } : block) }))
    expect(saved.status).toBe(200)
    const stored = saved.state.personnelConfigs.find((item) => item.organizationId === first.organizationId)!
    const body = personnelConfigWrite(stored)
    body.blocks = body.blocks!.map((block) => { const copy = { ...block }; delete copy.catalogSections; return copy })
    const again = updatePersonnelConfig(saved.state, first.token, body)
    expect(again.status).toBe(200)
    expect(again.state.personnelConfigs.find((item) => item.organizationId === first.organizationId)?.blocks?.find((block) => block.id === target.id)).toMatchObject({ label: 'Связь', catalogSections: ['personnel', 'measurements'] })
    const personal = stored.blocks!.find((block) => block.id.endsWith(':personal'))!
    const denied = updatePersonnelConfig(saved.state, first.token, personnelConfigWrite({ ...stored, blocks: stored.blocks!.map((block) => block.id === personal.id ? { ...block, catalogSections: ['measurements'] } : block) }))
    expect(denied.status).toBe(400)
  })

  it('moves fields out of an archived group without changing employee values or field ids', () => {
    const first = opened()
    const state = ensureOrganizationWorkspace(first.state, first.organizationId)!
    const hired = createEmployee(state, first.token, { organizationId: first.organizationId, values: names(first.organizationId, 'Иванов', 'Иван', { [personnelFieldId(first.organizationId, 'office')]: '201' }) })
    expect(hired.status).toBe(201)
    const config = hired.state.personnelConfigs.find((item) => item.organizationId === first.organizationId)!
    const source = config.blocks!.find((block) => block.id.endsWith(':work'))!
    const destination = config.blocks!.find((block) => block.id.endsWith(':contacts'))!
    const moved = updatePersonnelConfig(hired.state, first.token, personnelConfigWrite({ ...config,
      blocks: config.blocks!.map((block) => block.id === source.id ? { ...block, archived: true, visible: false } : block),
      fields: config.fields.map((field) => field.blockId === source.id ? { ...field, blockId: destination.id, tabId: destination.tabId } : field),
    }))
    expect(moved.status).toBe(200)
    expect(moved.state.employees[0]?.values[personnelFieldId(first.organizationId, 'office')]).toBe('201')
    expect(moved.state.personnelConfigs.find((item) => item.organizationId === first.organizationId)?.fields.find((field) => field.id === personnelFieldId(first.organizationId, 'office'))?.blockId).toBe(destination.id)
  })
  it('retires an optional system field without losing its employee value or restoring it on reload', () => {
    const first = opened()
    const emailId = personnelFieldId(first.organizationId, 'email')
    const created = createEmployee(first.state, first.token, { organizationId: first.organizationId, values: names(first.organizationId, 'Тестов', 'Тест', { [emailId]: 'sample@example.test' }) })
    expect(created.status).toBe(201)
    const { config } = configOf(created.state, first.token, first.organizationId)
    const body = wire(config)
    const saved = updatePersonnelConfig(created.state, first.token, { organizationId: first.organizationId,
      expectedRevision: config.revision,
      ...body,
      fields: body.fields.map((field) => field.id === emailId ? { ...field, visible: false, archived: true, required: false } : field),
      columns: body.columns.filter((id) => id !== emailId),
    })
    expect(saved.status).toBe(200)
    expect(saved.state.employees?.some((employee) => employee.values[emailId] === 'sample@example.test')).toBe(true)
    const reopened = configOf(saved.state, first.token, first.organizationId).config
    expect(reopened.fields.find((field) => field.id === emailId)).toMatchObject({ archived: true, visible: false })
  })

  it('opens the constructor for the superadmin and for a new organization administrator', () => {
    const { state, token, organizationId } = opened()
    const owner = readPersonnelConfig(state, token, organizationId)
    expect(owner.status).toBe(200)
    expect((owner.body as ConfigBody).permissions.structure).toBe(true)
    expect((owner.body as ConfigBody).config.tabs.some((tab) => tab.builtinKey === 'employee' && tab.system === true)).toBe(true)
    const adminRole = state.roles.find((role) => role.origin?.template === 'organization-administrator' && role.ownerScope?.type === 'organization' && role.ownerScope.organizationId === organizationId)
    expect(adminRole?.grantIds).toContain('g-personnel-structure')
    expect(adminRole?.grantIds).toContain('g-personnel-create')
  })

  it('refuses a configuration write without the structure permission and still opens an empty organization', () => {
    const { state, token, organizationId } = opened()
    const user: MockUser = {
      id: 40,
      email: 'reader@lab.test',
      name: 'Пётр',
      patronymic: '',
      surname: 'Смирнов',
      position: 'Сотрудник',
      legacyRole: 'member',
      status: 'active',
    }
    const limited: MockState = {
      ...state,
      users: [...state.users, user],
      roles: [...state.roles, {
        id: 'role-reader',
        displayName: 'Только чтение',
        description: '',
        grantIds: [state.grants.find((grant) => grant.resource === 'personnel' && grant.action === 'read')?.id ?? ''],
        delegationGrantIds: [],
        ownerScope: { type: 'organization', organizationId, corporationId: state.corporation.id },
      }],
      assignments: [...state.assignments, {
        id: 'assign-reader',
        userId: 40,
        roleId: 'role-reader',
        scope: { type: 'organization', organizationId, corporationId: state.corporation.id },
      }],
      memberships: [...state.memberships, { id: 'mem-reader', userId: 40, organizationId, kind: 'laboratory' }],
    }
    const session = tokenFor(limited, 40)
    const current = configOf(session.state, token, organizationId).config
    const denied = updatePersonnelConfig(session.state, session.token, {
      organizationId,
      expectedRevision: current.revision,
      ...wire(current),
    })
    expect(denied.status).toBe(403)
    const listed = listEmployees(session.state, session.token, organizationId, false, '')
    expect((listed.body as { initialized: boolean; employees: unknown[] }).initialized).toBe(true)
    expect((listed.body as { employees: unknown[] }).employees).toEqual([])
  })

  it('adds a missing configuration without touching employees', () => {
    const { state, organizationId } = opened()
    const employeeId = 'emp-kept'
    const kept = {
      ...state,
      personnelConfigs: [],
      employees: [{
        id: employeeId,
        organizationId,
        accountId: null,
        revision: 1,
        archived: false,
        source: 'manual' as const,
        sourceId: null,
        externalId: null,
        values: { [personnelFieldId(organizationId, 'last-name')]: 'Иванов' },
      }],
    }
    const again = ensureOrganizationWorkspace(kept, organizationId)
    expect(again?.personnelConfigs.filter((item) => item.organizationId === organizationId)).toHaveLength(1)
    expect(again?.employees).toEqual(kept.employees)
    expect(ensureOrganizationWorkspace(again ?? kept, organizationId)?.personnelConfigs).toHaveLength(again?.personnelConfigs.length ?? 0)
  })

  it('saves a tab, a repeating block, a directory field and an attribute field, then keeps values across rename and hide', () => {
    const first = opened()
    const { config } = configOf(first.state, first.token, first.organizationId)
    const attributeId = directoryFieldId(first.organizationId, 'positions', 'title')
    const saved = updatePersonnelConfig(first.state, first.token, {
      organizationId: first.organizationId,
      expectedRevision: config.revision,
      ...wire(config),
      tabs: [...wire(config).tabs, { id: 'new:tab:certificates', label: 'Сертификаты', order: 20, visible: true, archived: false }],
      blocks: [...wire(config).blocks, { id: 'new:block:certificates', tabId: 'new:tab:certificates', label: 'Сертификаты сотрудника', kind: 'repeating', order: 20, visible: true, archived: false }],
      fields: [
        ...wire(config).fields,
        {
          id: 'new:field:title',
          label: 'Название',
          tabId: 'new:tab:certificates',
          blockId: 'new:block:certificates',
          group: 'custom',
          type: 'text',
          directoryKey: null,
          required: true,
          visible: true,
          archived: false,
          order: 1,
          origin: { type: 'custom' },
        },
        {
          id: 'new:field:issued',
          label: 'Дата выдачи',
          tabId: 'new:tab:certificates',
          blockId: 'new:block:certificates',
          group: 'custom',
          type: 'date',
          directoryKey: null,
          required: false,
          visible: true,
          archived: false,
          order: 2,
          origin: { type: 'custom' },
        },
        {
          id: 'new:field:until',
          label: 'Действует до',
          tabId: 'new:tab:certificates',
          blockId: 'new:block:certificates',
          group: 'custom',
          type: 'date',
          directoryKey: null,
          required: false,
          visible: true,
          archived: false,
          order: 3,
          constraints: { compareDateFieldId: 'new:field:issued', compareDateOp: 'gte' },
          origin: { type: 'custom' },
        },
        {
          id: 'new:field:note',
          label: 'Примечание',
          tabId: config.tabs[0]?.id,
          blockId: null,
          group: 'custom',
          type: 'text',
          directoryKey: null,
          required: false,
          visible: true,
          archived: false,
          order: 30,
          origin: { type: 'custom' },
        },
        {
          id: 'new:field:position-copy',
          label: 'Копия',
          tabId: config.tabs[0]?.id,
          blockId: null,
          group: 'custom',
          type: 'text',
          directoryKey: null,
          required: false,
          visible: true,
          archived: false,
          order: 31,
          origin: { type: 'attribute', attributeId },
        },
        {
          id: 'new:field:place',
          label: 'Площадка',
          tabId: config.tabs[0]?.id,
          blockId: null,
          group: 'custom',
          type: 'directory',
          directoryKey: 'positions',
          required: false,
          visible: true,
          archived: false,
          order: 32,
          origin: { type: 'directory' },
        },
      ],
    })
    expect(saved.status).toBe(200)
    const next = (saved.body as ConfigBody).config
    const certificates = next.blocks.find((block) => block.label === 'Сертификаты сотрудника')
    const title = next.fields.find((field) => field.label === 'Название' && field.blockId === certificates?.id)
    const issued = next.fields.find((field) => field.label === 'Дата выдачи' && field.blockId === certificates?.id)
    const until = next.fields.find((field) => field.label === 'Действует до' && field.blockId === certificates?.id)
    const note = next.fields.find((field) => field.label === 'Примечание' && field.key === 'custom')
    const linked = next.fields.find((field) => field.origin && (field.origin as { type: string }).type === 'attribute')
    expect(title?.id).not.toBe('new:field:title')
    expect(linked?.label).toBe('Название')
    const withCompare = updatePersonnelConfig(saved.state, first.token, {
      organizationId: first.organizationId,
      expectedRevision: next.revision,
      ...wire(next),
      fields: next.fields.map((field) => field.id === until?.id ? { ...wire({ ...next, fields: [field] }).fields[0], constraints: { compareDateFieldId: issued?.id, compareDateOp: 'gte' } } : wire({ ...next, fields: [field] }).fields[0]),
    })
    expect(withCompare.status).toBe(200)
    const hired = createEmployee(withCompare.state, first.token, {
      organizationId: first.organizationId,
      values: names(first.organizationId, 'Иванов', 'Иван', { [String(note?.id)]: 'Цех' }),
      rows: [{
        id: 'new:row-1',
        blockId: String(certificates?.id),
        values: { [String(title?.id)]: 'Охрана труда', [String(issued?.id)]: '2026-01-01', [String(until?.id)]: '2026-06-01' },
      }],
    })
    expect(hired.status).toBe(201)
    const employeeId = hired.state.employees[0]?.id ?? ''
    expect(hired.state.employees[0]?.rows?.[0]?.values[String(title?.id)]).toBe('Охрана труда')
    const badDate = updateEmployee(hired.state, first.token, employeeId, {
      organizationId: first.organizationId,
      expectedRevision: 1,
      values: names(first.organizationId, 'Иванов', 'Иван', { [String(note?.id)]: 'Цех' }),
      rows: [{
        id: hired.state.employees[0]?.rows?.[0]?.id ?? '',
        blockId: String(certificates?.id),
        values: { [String(title?.id)]: 'Охрана труда', [String(issued?.id)]: '2026-06-01', [String(until?.id)]: '2026-01-01' },
      }],
    })
    expect((badDate.body as { code: string }).code).toBe('date_order')
    const renamedConfig = (withCompare.body as ConfigBody).config
    const renamed = updatePersonnelConfig(hired.state, first.token, {
      organizationId: first.organizationId,
      expectedRevision: renamedConfig.revision,
      ...wire(renamedConfig),
      fields: renamedConfig.fields.map((field) => field.id === note?.id ? { ...wire({ ...renamedConfig, fields: [field] }).fields[0], label: 'Комментарий' } : wire({ ...renamedConfig, fields: [field] }).fields[0]),
      columns: [...renamedConfig.columns.filter((column) => column !== 'column.state'), String(note?.id), 'column.state'],
    })
    expect(renamed.status).toBe(200)
    expect(renamed.state.employees[0]?.values[String(note?.id)]).toBe('Цех')
    const hiddenConfig = (renamed.body as ConfigBody).config
    const hidden = updatePersonnelConfig(renamed.state, first.token, {
      organizationId: first.organizationId,
      expectedRevision: hiddenConfig.revision,
      ...wire(hiddenConfig),
      fields: hiddenConfig.fields.map((field) => field.id === note?.id ? { ...wire({ ...hiddenConfig, fields: [field] }).fields[0], visible: false, required: false } : wire({ ...hiddenConfig, fields: [field] }).fields[0]),
      columns: hiddenConfig.columns.filter((column) => column !== note?.id),
    })
    expect(hidden.status).toBe(200)
    expect(hidden.state.employees[0]?.values[String(note?.id)]).toBe('Цех')
    const blocked = updatePersonnelConfig(hidden.state, first.token, {
      organizationId: first.organizationId,
      expectedRevision: (hidden.body as ConfigBody).config.revision,
      ...wire((hidden.body as ConfigBody).config),
      fields: (hidden.body as ConfigBody).config.fields.filter((field) => field.id !== note?.id).map((field) => wire({ ...(hidden.body as ConfigBody).config, fields: [field] }).fields[0]),
    })
    expect((blocked.body as { code: string }).code).toBe('field_in_use')
    const stale = updatePersonnelConfig(hidden.state, first.token, {
      organizationId: first.organizationId,
      expectedRevision: renamedConfig.revision,
      ...wire(hiddenConfig),
    })
    expect(stale.status).toBe(409)
  })

  it('does not return or accept a closed field and keeps another organization untouched', () => {
    const first = opened()
    const secondCreated = createOrganization(first.state, 1, {
      fullName: 'Лаборатория Юг',
      shortName: 'Юг',
      address: 'Офис, 2',
      kind: 'laboratory',
    })
    if (!('organization' in secondCreated)) throw new Error('second')
    const { config } = configOf(secondCreated.state, first.token, first.organizationId)
    const roleId = 'role-closed'
    const withRole: MockState = {
      ...secondCreated.state,
      roles: [...secondCreated.state.roles, {
        id: roleId,
        displayName: 'Закрытая роль',
        description: '',
        grantIds: ['g-personnel-read', 'g-personnel-update', 'g-personnel-create'],
        delegationGrantIds: [],
        ownerScope: { type: 'organization', organizationId: first.organizationId, corporationId: 1 },
      }],
    }
    const noteId = 'new:field:secret'
    const saved = updatePersonnelConfig(withRole, first.token, {
      organizationId: first.organizationId,
      expectedRevision: config.revision,
      ...wire(config),
      fields: [...wire(config).fields, {
        id: noteId,
        label: 'Секрет',
        tabId: config.tabs[0]?.id,
        blockId: null,
        group: 'custom',
        type: 'text',
        directoryKey: null,
        required: false,
        visible: true,
        archived: false,
        order: 40,
        access: { mode: 'roles', viewRoleIds: [roleId], editRoleIds: [roleId] },
        origin: { type: 'custom' },
      }],
    })
    expect(saved.status).toBe(200)
    const secret = (saved.body as ConfigBody).config.fields.find((field) => field.label === 'Секрет')
    const hired = createEmployee(saved.state, first.token, {
      organizationId: first.organizationId,
      values: names(first.organizationId, 'Иванов', 'Иван', { [String(secret?.id)]: 'тайна' }),
    })
    expect(hired.status).toBe(201)
    const user: MockUser = {
      id: 41,
      email: 'closed@lab.test',
      name: 'Ольга',
      patronymic: '',
      surname: 'Новикова',
      position: 'Сотрудник',
      legacyRole: 'member',
      status: 'active',
    }
    const readerRole = 'role-plain'
    const limited: MockState = {
      ...hired.state,
      users: [...hired.state.users, user],
      roles: [...hired.state.roles, {
        id: readerRole,
        displayName: 'Без секрета',
        description: '',
        grantIds: ['g-personnel-read', 'g-personnel-update'],
        delegationGrantIds: [],
        ownerScope: { type: 'organization', organizationId: first.organizationId, corporationId: 1 },
      }],
      assignments: [...hired.state.assignments, {
        id: 'assign-plain',
        userId: 41,
        roleId: readerRole,
        scope: { type: 'organization', organizationId: first.organizationId, corporationId: 1 },
      }],
      memberships: [...hired.state.memberships, { id: 'mem-plain', userId: 41, organizationId: first.organizationId, kind: 'laboratory' }],
    }
    const session = tokenFor(limited, 41)
    const employeeId = hired.state.employees[0]?.id ?? ''
    const viewed = readEmployee(session.state, session.token, first.organizationId, employeeId)
    const card = viewed.body as { employee: { values: Record<string, unknown> }; config: { fields: { id: string }[]; columns: string[] } }
    expect(card.employee.values[String(secret?.id)]).toBeUndefined()
    expect(card.config.fields.some((field) => field.id === secret?.id)).toBe(false)
    const listed = listEmployees(session.state, session.token, first.organizationId, false, 'тайна')
    expect((listed.body as { employees: unknown[] }).employees).toEqual([])
    const attacked = updateEmployee(session.state, session.token, employeeId, {
      organizationId: first.organizationId,
      expectedRevision: 1,
      values: names(first.organizationId, 'Иванов', 'Иван', { [String(secret?.id)]: 'слив' }),
    })
    expect((attacked.body as { code: string }).code).toBe('field_forbidden')
    expect(attacked.state.employees[0]?.values[String(secret?.id)]).toBe('тайна')
    const south = readPersonnelConfig(saved.state, first.token, secondCreated.organization.id)
    expect((south.body as ConfigBody).config.fields.some((field) => field.label === 'Секрет')).toBe(false)
  })

  it('archives an employee without changing the account or roles', () => {
    const { state, token, organizationId } = opened()
    const hired = createEmployee(state, token, {
      organizationId,
      values: names(organizationId, 'Иванов', 'Иван'),
    })
    const employeeId = hired.state.employees[0]?.id ?? ''
    const beforeUsers = hired.state.users
    const beforeRoles = hired.state.roles
    const beforeAssignments = hired.state.assignments
    const archived = archiveEmployee(hired.state, token, employeeId, {
      organizationId,
      expectedRevision: 1,
      archived: true,
    })
    expect(archived.status).toBe(200)
    expect(archived.state.users).toBe(beforeUsers)
    expect(archived.state.roles).toBe(beforeRoles)
    expect(archived.state.assignments).toBe(beforeAssignments)
    expect(archived.state.employees[0]?.accountId).toBeNull()
  })

  it('adds personnel grants only to the untouched laboratory administrator fixture', () => {
    const seed = createSeed()
    expect(seed.roles.find((role) => role.id === 'role-lab-admin')?.grantIds).toContain('g-personnel-read')
    expect(seed.roles.find((role) => role.id === 'role-lab-admin')?.grantIds).toContain('g-personnel-structure')
    const historical = (seed.roles.find((role) => role.id === 'role-lab-admin')?.grantIds ?? []).filter((id) => !id.startsWith('g-personnel') && !id.startsWith('g-org-structure'))
    const untouched = {
      ...seed,
      schemaVersion: 19,
      roles: seed.roles.map((role) => role.id === 'role-lab-admin' ? { ...role, grantIds: historical } : role),
    }
    const migrated = migrateMockDocument(untouched)
    const restored = migrated?.state.roles.find((role) => role.id === 'role-lab-admin')
    expect(restored?.grantIds).toEqual([
      ...historical,
      'g-personnel-read',
      'g-personnel-create',
      'g-personnel-update',
      'g-personnel-archive',
      'g-personnel-structure',
      'g-personnel-account',
      'g-org-structure-read',
      'g-org-structure-update',
      'g-org-structure-archive',
      'g-org-structure-configure',
    ])
    expect(restored?.delegationGrantIds).toEqual(seed.roles.find((role) => role.id === 'role-lab-admin')?.delegationGrantIds)
    const named = {
      ...untouched,
      roles: [
        ...untouched.roles.map((role) => role.id === 'role-lab-admin' ? { ...role, grantIds: historical.filter((id) => id !== 'g-projects') } : role),
        {
          id: 'role-custom-admin',
          displayName: 'Администратор лаборатории',
          description: '',
          grantIds: historical,
          delegationGrantIds: [],
        },
      ],
    }
    const kept = migrateMockDocument(named)
    expect(kept?.state.roles.find((role) => role.id === 'role-lab-admin')?.grantIds.some((id) => id.startsWith('g-personnel'))).toBe(false)
    expect(kept?.state.roles.find((role) => role.id === 'role-custom-admin')?.grantIds).toEqual(historical)
  })

  it('blocks moving a filled field into a repeating block and keeps the value', () => {
    const first = opened()
    const { config } = configOf(first.state, first.token, first.organizationId)
    const noteId = 'new:field:note'
    const saved = updatePersonnelConfig(first.state, first.token, {
      organizationId: first.organizationId,
      expectedRevision: config.revision,
      ...wire(config),
      blocks: [...wire(config).blocks, { id: 'new:block:certs', tabId: config.tabs[0]?.id, label: 'Сертификаты', kind: 'repeating', order: 30, visible: true, archived: false }],
      fields: [...wire(config).fields, {
        id: noteId,
        label: 'Примечание',
        tabId: config.tabs[0]?.id,
        blockId: null,
        group: 'custom',
        type: 'text',
        directoryKey: null,
        required: false,
        visible: true,
        archived: false,
        order: 40,
        origin: { type: 'custom' },
      }],
    })
    expect(saved.status).toBe(200)
    const next = (saved.body as ConfigBody).config
    const note = next.fields.find((field) => field.label === 'Примечание' && field.key === 'custom')
    const hired = createEmployee(saved.state, first.token, {
      organizationId: first.organizationId,
      values: names(first.organizationId, 'Иванов', 'Иван', { [String(note?.id)]: 'Цех' }),
    })
    expect(hired.status).toBe(201)
    const blockId = next.blocks.find((block) => block.label === 'Сертификаты')?.id
    const moved = updatePersonnelConfig(hired.state, first.token, {
      organizationId: first.organizationId,
      expectedRevision: next.revision,
      ...wire(next),
      fields: next.fields.map((field) => wire({ ...next, fields: [field] }).fields[0]).map((field) => field.id === note?.id ? { ...field, blockId } : field),
    })
    expect((moved.body as { code: string }).code).toBe('placement_blocked')
    expect(moved.state.employees[0]?.values[String(note?.id)]).toBe('Цех')
  })

  it('does not require a field the editor cannot change and still opens the old card', () => {
    const first = opened()
    const { config } = configOf(first.state, first.token, first.organizationId)
    const hired = createEmployee(first.state, first.token, {
      organizationId: first.organizationId,
      values: names(first.organizationId, 'Иванов', 'Иван'),
    })
    const roleId = 'role-editor'
    const withRole: MockState = {
      ...hired.state,
      roles: [...hired.state.roles, {
        id: roleId,
        displayName: 'Редактор без секрета',
        description: '',
        grantIds: ['g-personnel-read', 'g-personnel-update'],
        delegationGrantIds: [],
        ownerScope: { type: 'organization', organizationId: first.organizationId, corporationId: 1 },
      }],
      users: [...hired.state.users, {
        id: 42,
        email: 'editor@lab.test',
        name: 'Никита',
        patronymic: '',
        surname: 'Орлов',
        position: 'Сотрудник',
        legacyRole: 'member',
        status: 'active',
      }],
      assignments: [...hired.state.assignments, {
        id: 'assign-editor',
        userId: 42,
        roleId,
        scope: { type: 'organization', organizationId: first.organizationId, corporationId: 1 },
      }],
      memberships: [...hired.state.memberships, { id: 'mem-editor', userId: 42, organizationId: first.organizationId, kind: 'laboratory' }],
    }
    const adminRole = withRole.roles.find((role) => role.origin?.template === 'organization-administrator')
    const saved = updatePersonnelConfig(withRole, first.token, {
      organizationId: first.organizationId,
      expectedRevision: config.revision,
      ...wire(config),
      fields: [...wire(config).fields, {
        id: 'new:field:secret',
        label: 'Секретный код',
        tabId: config.tabs[0]?.id,
        blockId: null,
        group: 'custom',
        type: 'text',
        directoryKey: null,
        required: true,
        visible: true,
        archived: false,
        order: 50,
        access: { mode: 'roles', viewRoleIds: [adminRole?.id], editRoleIds: [adminRole?.id] },
        origin: { type: 'custom' },
      }],
    })
    expect(saved.status).toBe(200)
    const employeeId = hired.state.employees[0]?.id ?? ''
    const session = tokenFor(saved.state, 42)
    const viewed = readEmployee(session.state, session.token, first.organizationId, employeeId)
    expect(viewed.status).toBe(200)
    const secret = (saved.body as ConfigBody).config.fields.find((field) => field.label === 'Секретный код')
    expect((viewed.body as { config: { fields: { id: string }[] } }).config.fields.some((field) => field.id === secret?.id)).toBe(false)
    const updated = updateEmployee(session.state, session.token, employeeId, {
      organizationId: first.organizationId,
      expectedRevision: 1,
      values: names(first.organizationId, 'Иванов', 'Пётр'),
    })
    expect(updated.status).toBe(200)
    expect(updated.state.employees[0]?.values[personnelFieldId(first.organizationId, 'first-name')]).toBe('Пётр')
  })

  it('renames a linked attribute, keeps the copy, and rejects a type change', () => {
    const first = opened()
    const directory = createDirectoryDefinition(first.state, first.token, {
      organizationId: first.organizationId,
      title: 'Допуски',
      description: '',
    })
    expect(directory.status).toBe(201)
    const definition = directory.state.directoryDefinitions.find((item) => item.organizationId === first.organizationId && item.title === 'Допуски')
    const attribute = definition?.fields[0]
    if (!definition || !attribute) throw new Error('attribute')
    const { config } = configOf(directory.state, first.token, first.organizationId)
    const saved = updatePersonnelConfig(directory.state, first.token, {
      organizationId: first.organizationId,
      expectedRevision: config.revision,
      ...wire(config),
      fields: [
        ...wire(config).fields,
        {
          id: 'new:field:linked',
          label: 'Черновик',
          tabId: config.tabs[0]?.id,
          blockId: null,
          group: 'custom',
          type: 'text',
          directoryKey: null,
          required: false,
          visible: true,
          archived: false,
          order: 60,
          origin: { type: 'attribute', attributeId: attribute.id },
        },
        {
          id: 'new:field:copy',
          label: 'Копия допуска',
          tabId: config.tabs[0]?.id,
          blockId: null,
          group: 'custom',
          type: 'text',
          directoryKey: null,
          required: false,
          visible: true,
          archived: false,
          order: 61,
          origin: { type: 'attribute-copy', attributeId: attribute.id },
        },
      ],
    })
    expect(saved.status).toBe(200)
    const next = (saved.body as ConfigBody).config
    const linked = next.fields.find((field) => (field.origin as { type?: string } | undefined)?.type === 'attribute')
    const copy = next.fields.find((field) => (field.origin as { type?: string } | undefined)?.type === 'attribute-copy')
    const removal = updateDirectoryDefinition(saved.state, first.token, definition.id, {
      organizationId: first.organizationId, expectedRevision: definition.revision,
      title: definition.title, description: definition.description, archived: false, fields: [],
    })
    expect(removal.status).toBe(400)
    expect((removal.body as { code: string }).code).toBe('field_in_use')
    expect(removal.state.directoryDefinitions.find((item) => item.id === definition.id)?.fields).toEqual(definition.fields)
    expect(linked?.label).toBe('Название')
    const hired = createEmployee(saved.state, first.token, {
      organizationId: first.organizationId,
      values: names(first.organizationId, 'Иванов', 'Иван', {
        [String(linked?.id)]: 'Связанное',
        [String(copy?.id)]: 'Отдельное',
      }),
    })
    expect(hired.status).toBe(201)
    const renamed = updateDirectoryDefinition(hired.state, first.token, definition.id, {
      organizationId: first.organizationId,
      expectedRevision: definition.revision,
      title: definition.title,
      description: definition.description,
      archived: false,
      fields: definition.fields.map((field) => ({
        id: field.id,
        label: field.id === attribute.id ? 'Категория допуска' : field.label,
        required: field.required,
        archived: field.archived,
        type: field.type,
      })),
    })
    expect(renamed.status).toBe(200)
    const afterRename = readPersonnelConfig(renamed.state, first.token, first.organizationId)
    const renamedConfig = (afterRename.body as ConfigBody).config
    expect(renamedConfig.fields.find((field) => field.id === linked?.id)?.label).toBe('Категория допуска')
    expect(renamedConfig.fields.find((field) => field.id === copy?.id)?.label).toBe('Копия допуска')
    expect(afterRename.state.employees[0]?.values[String(linked?.id)]).toBe('Связанное')
    expect(afterRename.state.employees[0]?.values[String(copy?.id)]).toBe('Отдельное')
    const currentDefinition = renamed.state.directoryDefinitions.find((item) => item.id === definition.id)
    const archived = updateDirectoryDefinition(renamed.state, first.token, definition.id, {
      organizationId: first.organizationId,
      expectedRevision: currentDefinition?.revision,
      title: currentDefinition?.title,
      description: currentDefinition?.description,
      archived: false,
      fields: currentDefinition?.fields.map((field) => ({
        id: field.id,
        label: field.label,
        required: field.required,
        archived: field.id === attribute.id ? true : field.archived,
        type: field.type,
      })),
    })
    expect(archived.status).toBe(200)
    expect(archived.state.employees[0]?.values[String(linked?.id)]).toBe('Связанное')
    const kept = updatePersonnelConfig(archived.state, first.token, {
      organizationId: first.organizationId,
      expectedRevision: renamedConfig.revision,
      ...wire(renamedConfig),
    })
    expect(kept.status).toBe(200)
    expect(kept.state.employees[0]?.values[String(copy?.id)]).toBe('Отдельное')
    const typed = updateDirectoryDefinition(archived.state, first.token, definition.id, {
      organizationId: first.organizationId,
      expectedRevision: (archived.body as { revision: number }).revision,
      title: currentDefinition?.title,
      description: currentDefinition?.description,
      archived: false,
      fields: currentDefinition?.fields.map((field) => ({
        id: field.id,
        label: field.label,
        required: field.required,
        archived: false,
        type: field.id === attribute.id ? 'number' : field.type,
      })),
    })
    expect((typed.body as { code: string }).code).toBe('type_change_blocked')
    expect(typed.state.employees[0]?.values[String(linked?.id)]).toBe('Связанное')
  })

  it('keeps a cancelled draft from being the stored schema', () => {
    const { state, token, organizationId } = opened()
    const before = readPersonnelConfig(state, token, organizationId)
    expect((before.body as ConfigBody).config.revision).toBe(1)
    expect(before.state.personnelConfigs.find((item) => item.organizationId === organizationId)?.tabs.some((tab) => tab.label === 'Сертификаты')).toBe(false)
  })
})
