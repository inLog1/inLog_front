import { describe, expect, it } from 'vitest'
import type { AdminPanelGroup, AdminPanelNode, AdminPanelReport, AdminPanelReportTable } from '../../../entities/admin/model/types'
import { reportSelectionNodes } from '../../../features/report/connected/original/report-selection'
import { reportNodeAvailable } from '../../../features/report/connected/original/report-paths'
import { buildGraphReport } from '../../../features/report/connected/original/graph-report-model'
import { requiredReportFields } from '../../../features/report/connected/original/report-scope-fields'
import { directoryReportValue } from '../../../features/report/connected/original/directory-field-values'
import { readDirectory } from '../personnel/directories'
import type { Sample } from '../../../entities/sample'
import type { SampleRegistryConfig, SampleRegistryField } from '../../../entities/sample/model/registry-config'
import { buildConstructorFillOrigin, constructorFillDraftIds, constructorFillSlots, emptyConstructorFillState } from '../../../entities/sample/model/constructor-fill'
import { loginWithPassword } from '../auth/flow'
import { PUBLIC_FIXTURE_PASSWORD } from '../db/constants'
import { createSeed } from '../db/seed'
import { createField, createNode, createRecord, listFields, listNodes } from '../constructor/service'
import { combinedConstructorData } from '../reports/service'
import { readRegistryConfig, registryConfig, saveRegistryConfig } from './registry-settings'
import { readSample, registerSample } from './service'
import { applyConstructorTemplate } from '../constructor/templates'
import { STEEL_PIPE_TEMPLATE_ID } from '../../../entities/admin/model/constructor-steel-template'
import { directoryRef } from '../../../entities/admin/model/constructor-refs'

function login(email = 'owner@example.test') {
  const result = loginWithPassword(createSeed(), email, PUBLIC_FIXTURE_PASSWORD)
  return { state: result.state, token: (result.body as { access_token: string }).access_token }
}

function schemaOf(state: ReturnType<typeof createSeed>, token: string, organizationId: number) {
  return { nodes: listNodes(state, token, organizationId).body as never, fields: listFields(state, token, organizationId, {}).body as never }
}

// Exercise the same selected scopes and ID-based graph join as SourceReport,
// reading actual record values from the mock report service after registration.
function selectedReport(state: ReturnType<typeof createSeed>, token: string, org: number, nodeIds: number[], fieldIds: number[]) {
  const nodes = listNodes(state, token, org).body as AdminPanelNode[]
  const selected = nodes.filter(node => nodeIds.includes(node.id))
  const scopes = reportSelectionNodes(nodes, selected, [])
  const fields = listFields(state, token, org, {}).body as AdminPanelGroup[]
  const columns = fields.filter(field => nodeIds.includes(field.group) && fieldIds.includes(field.id))
  const data = scopes.map(node => {
    const ownFields = fields.filter(field => field.group === node.id && !field.structure_element)
    const ids = [...new Set([...requiredReportFields(node, ownFields, scopes).map(field => field.id),
      ...ownFields.slice(0, 1).map(field => field.id),
      ...columns.filter(field => field.group === node.id).map(field => field.id)])]
    const response = combinedConstructorData(state, token, org, [{ group: node.id, fields: ids }])
    expect(response.status).toBe(200)
    const table: AdminPanelReportTable = {}
    for (const report of response.body as AdminPanelReport[]) for (const object of report.data.objects) {
      for (const [name, field] of Object.entries(object.data)) {
        (table[name] ??= []).push({ id: object.id, value: field.value, type: field.type })
      }
    }
    for (const field of columns.filter(field => field.group === node.id && field.demo_directory_id)) {
      const directory = readDirectory(state, token, org, field.demo_directory_id!)
      expect(directory.status).toBe(200)
      const label = field.name_en || field.name_ru
      if (table[label]) table[label] = table[label].map(item => ({
        ...item, value: directoryReportValue(item.value, directory.body as Parameters<typeof directoryReportValue>[1]),
      }))
    }
    return { node, fields: ownFields, data: table }
  })
  return { nodes, scopes, report: buildGraphReport(data, columns) }
}

function setupChain() {
  const { state, token } = login()
  const org = 102
  const area = createNode(state, token, org, { name_en: 'Area', name_ru: 'Area', parent: 0 })
  const pad = createNode(area.state, token, org, { name_en: 'Pad', name_ru: 'Pad', parent: 0 })
  const hole = createNode(pad.state, token, org, { name_en: 'Hole', name_ru: 'Hole', parent: 0 })
  const sample = createNode(hole.state, token, org, { name_en: 'Specimen', name_ru: 'Specimen', parent: 0 })
  const areaId = (area.body as { id: number }).id
  const padId = (pad.body as { id: number }).id
  const holeId = (hole.body as { id: number }).id
  const sampleId = (sample.body as { id: number }).id
  let next = sample.state
  const add = (body: Record<string, unknown>) => {
    const created = createField(next, token, org, body)
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    next = created.state
    return (created.body as { id: number }).id
  }
  const areaName = add({ name_en: 'AreaName', name_ru: 'Area name', type: 'string', group: areaId })
  const padName = add({ name_en: 'PadName', name_ru: 'Pad name', type: 'string', group: padId })
  const padArea = add({ name_en: 'PadArea', name_ru: 'Pad area', type: 'integer', group: padId, relation_target_id: areaId })
  const holeName = add({ name_en: 'HoleName', name_ru: 'Hole name', type: 'string', group: holeId })
  const holePad = add({ name_en: 'HolePad', name_ru: 'Hole pad', type: 'integer', group: holeId, relation_target_id: padId })
  const sampleHole = add({ name_en: 'SampleHole', name_ru: 'Sample hole', type: 'integer', group: sampleId, relation_target_id: holeId })
  const field = (id: string, fieldId: number, steps: SampleRegistryField['constructorRead'] extends { steps: infer S } | undefined ? S : never, fill = true): SampleRegistryField => ({
    id, label: id, type: 'text', source: 'constructor', section: 'origin', visible: true, filterable: true, sortable: true,
    constructorRead: { rootNodeId: sampleId, steps, fieldId }, ...(fill ? { constructorFill: true } : {}),
  })
  const holeStep = { fieldId: sampleHole, targetNodeId: holeId, targetTabId: null }
  const padStep = { fieldId: holePad, targetNodeId: padId, targetTabId: null }
  const areaStep = { fieldId: padArea, targetNodeId: areaId, targetTabId: null }
  const bindings = [
    field('custom-area', areaName, [holeStep, padStep, areaStep]),
    field('custom-pad', padName, [holeStep, padStep]),
    field('custom-hole', holeName, [holeStep]),
  ]
  return { state: next, token, org, areaId, padId, holeId, sampleId, areaName, padName, holeName, padArea, holePad, sampleHole, bindings, holeStep, padStep, areaStep }
}

function saveFill(setup: ReturnType<typeof setupChain>, fields = setup.bindings) {
  const config = registryConfig(setup.state, setup.org)
  const saved = saveRegistryConfig(setup.state, setup.token, setup.org, { ...config, fields: [...config.fields, ...fields] })
  expect(saved.status, JSON.stringify(saved.body)).toBe(200)
  return saved
}

function fillStateFor(setup: ReturnType<typeof setupChain>, state: typeof setup.state, choices: Record<number, { mode: 'existing' | 'create'; recordId?: number; values?: Record<string, string> }>) {
  const schema = schemaOf(state, setup.token, setup.org)
  const config = registryConfig(state, setup.org)
  const slots = constructorFillSlots(schema, config)
  const next = emptyConstructorFillState(slots)
  const drafts = constructorFillDraftIds(slots)
  for (const slot of slots) {
    const choice = choices[slot.nodeId]
    if (!choice) continue
    next[slot.key] = { mode: choice.mode, recordId: choice.mode === 'create' ? (choice.recordId ?? drafts[slot.key]) : choice.recordId, values: choice.values ?? {} }
  }
  return { schema, config, slots, state: next, origin: buildConstructorFillOrigin(schema, config, next) }
}

const sampleInput = { organizationId: 102, sampleType: 'Другое', field: 'A', well: 'H', receivedAt: '2026-12-18', location: 'Lab' }

describe('constructor fill registration', () => {
  it('saves fill bindings without changing constructor schema or records', () => {
    const setup = setupChain()
    const before = { nodes: setup.state.constructorNodes, fields: setup.state.constructorFields, records: setup.state.constructorRecords }
    const saved = saveFill(setup)
    expect(saved.state.constructorNodes).toBe(before.nodes)
    expect(saved.state.constructorFields).toBe(before.fields)
    expect(saved.state.constructorRecords).toBe(before.records)
    const read = readRegistryConfig(saved.state, setup.token, setup.org).body as SampleRegistryConfig
    expect(read.fields.filter(field => field.constructorFill)).toHaveLength(3)
    const displayOnly = setup.bindings.map(field => ({ ...field, constructorFill: false }))
    const legacy = saveRegistryConfig(setup.state, setup.token, setup.org, { ...registryConfig(setup.state, setup.org), constructorRootNodeId: setup.sampleId, fields: [...registryConfig(setup.state, setup.org).fields, ...displayOnly] })
    expect(legacy.status).toBe(200)
    expect((legacy.body as SampleRegistryConfig).fields.filter(field => field.constructorRead && field.constructorFill === false)).toHaveLength(3)
  })

  it('treats stored constructor projections without constructorFill as fill fields', () => {
    const setup = setupChain()
    const previous = setup.bindings.map(field => ({ ...field, constructorFill: undefined }))
    const saved = saveRegistryConfig(setup.state, setup.token, setup.org, { ...registryConfig(setup.state, setup.org), constructorRootNodeId: setup.sampleId, fields: [...registryConfig(setup.state, setup.org).fields, ...previous] })
    expect(saved.status, JSON.stringify(saved.body)).toBe(200)
    const read = readRegistryConfig(saved.state, setup.token, setup.org).body as SampleRegistryConfig
    expect(read.fields.filter(field => field.constructorRead && field.constructorFill !== false)).toHaveLength(3)
  })

  it('registers with existing linked records and does not recreate them', () => {
    const setup = setupChain()
    const saved = saveFill(setup)
    const area = createRecord(saved.state, setup.token, setup.org, { group: setup.areaId, data: { AreaName: { type: 'string', value: 'North' } } })
    const areaRec = (area.body as { id: number }).id
    const pad = createRecord(area.state, setup.token, setup.org, { group: setup.padId, data: { PadName: { type: 'string', value: 'Pad-5' }, PadArea: { type: 'integer', value: '@record:' + areaRec } } })
    const padRec = (pad.body as { id: number }).id
    const hole = createRecord(pad.state, setup.token, setup.org, { group: setup.holeId, data: { HoleName: { type: 'string', value: 'H-1' }, HolePad: { type: 'integer', value: '@record:' + padRec } } })
    const holeRec = (hole.body as { id: number }).id
    const before = hole.state.constructorRecords.length
    const built = fillStateFor(setup, hole.state, {
      [setup.areaId]: { mode: 'existing', recordId: areaRec },
      [setup.padId]: { mode: 'existing', recordId: padRec },
      [setup.holeId]: { mode: 'existing', recordId: holeRec },
    })
    const created = registerSample(hole.state, setup.token, { ...sampleInput, constructorOrigin: built.origin })
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    expect(created.state.constructorRecords).toHaveLength(before + 1)
    const sample = (created.body as { sample: Sample }).sample
    expect(sample.constructorBinding?.nodeId).toBe(setup.sampleId)
    expect((readSample(created.state, setup.token, setup.org, sample.id).body as { sample: Sample }).sample.customValues).toMatchObject({ 'custom-area': 'North', 'custom-pad': 'Pad-5', 'custom-hole': 'H-1' })
    const again = fillStateFor(setup, created.state, {
      [setup.areaId]: { mode: 'existing', recordId: areaRec },
      [setup.padId]: { mode: 'existing', recordId: padRec },
      [setup.holeId]: { mode: 'existing', recordId: holeRec },
    })
    const second = registerSample(created.state, setup.token, { ...sampleInput, constructorOrigin: again.origin })
    expect(second.status).toBe(201)
    expect(second.state.constructorRecords.filter(row => row.nodeId === setup.areaId)).toHaveLength(1)
    expect(second.state.constructorRecords.filter(row => row.nodeId === setup.padId)).toHaveLength(1)
    expect(second.state.constructorRecords.filter(row => row.nodeId === setup.holeId)).toHaveLength(1)
  })

  it('creates a full chain and a partial chain with correct links', () => {
    const setup = setupChain()
    const saved = saveFill(setup)
    const full = fillStateFor(setup, saved.state, {
      [setup.areaId]: { mode: 'create', values: { [setup.areaName]: 'North' } },
      [setup.padId]: { mode: 'create', values: { [setup.padName]: 'Pad-5' } },
      [setup.holeId]: { mode: 'create', values: { [setup.holeName]: 'H-125' } },
    })
    const created = registerSample(saved.state, setup.token, { ...sampleInput, constructorOrigin: full.origin })
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    const area = created.state.constructorRecords.find(row => row.nodeId === setup.areaId)!
    const pad = created.state.constructorRecords.find(row => row.nodeId === setup.padId)!
    const hole = created.state.constructorRecords.find(row => row.nodeId === setup.holeId)!
    expect(pad.values.find(value => value.fieldId === setup.padArea)?.value).toBe('@record:' + area.id)
    expect(hole.values.find(value => value.fieldId === setup.holePad)?.value).toBe('@record:' + pad.id)
    const sample = (created.body as { sample: Sample }).sample
    const root = created.state.constructorRecords.find(row => row.id === sample.constructorBinding?.recordId)!
    expect(root.values.find(value => value.fieldId === setup.sampleHole)?.value).toBe('@record:' + hole.id)

    const area2 = createRecord(saved.state, setup.token, setup.org, { group: setup.areaId, data: { AreaName: { type: 'string', value: 'North' } } })
    const pad2 = createRecord(area2.state, setup.token, setup.org, { group: setup.padId, data: { PadName: { type: 'string', value: 'Pad-5' }, PadArea: { type: 'integer', value: '@record:' + (area2.body as { id: number }).id } } })
    const partial = fillStateFor(setup, pad2.state, {
      [setup.areaId]: { mode: 'existing', recordId: (area2.body as { id: number }).id },
      [setup.padId]: { mode: 'existing', recordId: (pad2.body as { id: number }).id },
      [setup.holeId]: { mode: 'create', values: { [setup.holeName]: 'H-126' } },
    })
    const mixed = registerSample(pad2.state, setup.token, { ...sampleInput, constructorOrigin: partial.origin })
    expect(mixed.status, JSON.stringify(mixed.body)).toBe(201)
    expect(mixed.state.constructorRecords.filter(row => row.nodeId === setup.areaId)).toHaveLength(1)
    expect(mixed.state.constructorRecords.filter(row => row.nodeId === setup.padId)).toHaveLength(1)
    expect(mixed.state.constructorRecords.filter(row => row.nodeId === setup.holeId)).toHaveLength(1)
  })

  it('rejects unrelated records, foreign organizations, incomplete drafts and rolls back failures', () => {
    const setup = setupChain()
    const saved = saveFill(setup)
    const area = createRecord(saved.state, setup.token, setup.org, { group: setup.areaId, data: { AreaName: { type: 'string', value: 'North' } } })
    const other = createRecord(area.state, setup.token, setup.org, { group: setup.areaId, data: { AreaName: { type: 'string', value: 'South' } } })
    const pad = createRecord(other.state, setup.token, setup.org, { group: setup.padId, data: { PadName: { type: 'string', value: 'Pad-5' }, PadArea: { type: 'integer', value: '@record:' + (area.body as { id: number }).id } } })
    const hole = createRecord(pad.state, setup.token, setup.org, { group: setup.holeId, data: { HoleName: { type: 'string', value: 'H-1' }, HolePad: { type: 'integer', value: '@record:' + (pad.body as { id: number }).id } } })
    const unrelated = fillStateFor(setup, hole.state, {
      [setup.areaId]: { mode: 'existing', recordId: (other.body as { id: number }).id },
      [setup.padId]: { mode: 'existing', recordId: (pad.body as { id: number }).id },
      [setup.holeId]: { mode: 'existing', recordId: (hole.body as { id: number }).id },
    })
    const rejected = registerSample(hole.state, setup.token, { ...sampleInput, constructorOrigin: unrelated.origin })
    expect(rejected.status).toBe(400)
    expect(rejected.state).toBe(hole.state)
    const missing = registerSample(hole.state, setup.token, { ...sampleInput, constructorOrigin: { ...unrelated.origin, draftRecords: unrelated.origin.draftRecords.map(draft => ({ ...draft, values: {} })) } })
    expect(missing.status).toBe(400)
    expect(missing.state).toBe(hole.state)
    const foreign = registerSample(hole.state, setup.token, { ...sampleInput, organizationId: 101, constructorOrigin: unrelated.origin })
    expect(foreign.status).not.toBe(201)
    expect(foreign.state).toBe(hole.state)
    const invalidFile = registerSample(hole.state, setup.token, { ...sampleInput, constructorOrigin: fillStateFor(setup, hole.state, {
      [setup.areaId]: { mode: 'existing', recordId: (area.body as { id: number }).id },
      [setup.padId]: { mode: 'existing', recordId: (pad.body as { id: number }).id },
      [setup.holeId]: { mode: 'existing', recordId: (hole.body as { id: number }).id },
    }).origin, documentFields: [{ fieldId: 'doc', files: [{ filename: 'bad.exe', mimeType: 'application/x-msdownload', bytes: new Uint8Array([1]) }] }] })
    expect(invalidFile.status).not.toBe(201)
    expect(invalidFile.state).toBe(hole.state)
  })

  it('exposes the registered chain to combined constructor reports and keeps steel plus plain registration working', () => {
    const setup = setupChain()
    const saved = saveFill(setup)
    const full = fillStateFor(setup, saved.state, {
      [setup.areaId]: { mode: 'create', values: { [setup.areaName]: 'North' } },
      [setup.padId]: { mode: 'create', values: { [setup.padName]: 'Pad-5' } },
      [setup.holeId]: { mode: 'create', values: { [setup.holeName]: 'H-125' } },
    })
    const created = registerSample(saved.state, setup.token, { ...sampleInput, constructorOrigin: full.origin })
    expect(created.status).toBe(201)
    const report = combinedConstructorData(created.state, setup.token, setup.org, [{ group: setup.sampleId, fields: [setup.sampleHole] }])
    expect(report.status).toBe(200)
    const objects = (report.body as Array<{ data: { objects: Array<{ data: Record<string, { display?: string; value: string }> }> } }>)[0].data.objects
    expect(objects.some(row => row.data.SampleHole?.display === 'H-125' || row.data.SampleHole?.value.includes('@record:'))).toBe(true)
    const holeReport = combinedConstructorData(created.state, setup.token, setup.org, [{ group: setup.holeId, fields: [setup.holeName, setup.holePad] }])
    expect((holeReport.body as Array<{ data: { objects: Array<{ data: Record<string, { value: string; display?: string }> }> } }>)[0].data.objects[0].data.HoleName.value).toBe('H-125')

    const plain = registerSample(created.state, setup.token, sampleInput)
    expect(plain.status).toBe(400)
    expect(plain.state).toBe(created.state)

    const steelLogin = login()
    const steel = applyConstructorTemplate(steelLogin.state, steelLogin.token, 102, STEEL_PIPE_TEMPLATE_ID)
    const product = steel.state.constructorNodes.find(node => node.organizationId === 102 && node.templateKey === 'steel-node-6')!
    const source = createRecord(steel.state, steelLogin.token, 102, { group: product.id, data: { Description: { type: 'string', value: 'Product A' } } })
    const root = source.state.constructorNodes.find(node => node.organizationId === 102 && node.templateKey === 'steel-node-7')!
    const values = Object.fromEntries([['Тип пробы', 'Патрубок'], ['Вид пробы', 'Первичная']].map(([label, value]) => {
      const attr = source.state.constructorFields.find(field => field.nodeId === root.id && field.nameRu === label)!
      const entry = source.state.directoryEntries.find(item => item.directoryId === attr.directoryId && Object.values(item.values).includes(value))!
      return [attr.id, directoryRef(entry.id)]
    }))
    const steelSample = registerSample(source.state, steelLogin.token, { ...sampleInput, constructorOrigin: { nodeId: product.id, recordId: (source.body as { id: number }).id, values } })
    expect(steelSample.status, JSON.stringify(steelSample.body)).toBe(201)
  })

  it('writes a constructor directory fill value as a directory reference', () => {
    const steelLogin = login()
    const steel = applyConstructorTemplate(steelLogin.state, steelLogin.token, 102, STEEL_PIPE_TEMPLATE_ID)
    expect(steel.status, JSON.stringify(steel.body)).toBe(201)
    const node = (key: string) => steel.state.constructorNodes.find(item => item.organizationId === 102 && item.templateKey === key)!
    const named = (nodeId: number, name: string) => steel.state.constructorFields.find(item => item.nodeId === nodeId && item.nameRu === name && item.tabId == null)!
    const sampleNode = node('steel-node-7')
    const productNode = node('steel-node-6')
    const meltNode = node('steel-node-3')
    const plantNode = node('steel-node-1')
    const productLink = named(sampleNode.id, 'ID изделие')
    const plantLink = named(productNode.id, 'ID завод-заказчик')
    const meltLink = named(productNode.id, 'ID плавка')
    const productName = named(productNode.id, 'Наименование / обозначение')
    const plantName = named(plantNode.id, 'Название')
    const meltPlant = named(meltNode.id, 'Предприятие плавки')
    const sampleNumber = named(sampleNode.id, 'Номер')
    const productStep = { fieldId: productLink.id, targetNodeId: productNode.id, targetTabId: null }
    const plantStep = { fieldId: plantLink.id, targetNodeId: plantNode.id, targetTabId: null }
    const meltStep = { fieldId: meltLink.id, targetNodeId: meltNode.id, targetTabId: null }
    const bindings: SampleRegistryField[] = [
      { id: 'custom-product-name', label: 'Наименование / обозначение', type: 'text', source: 'constructor', section: 'receipt', visible: true, filterable: true, sortable: true, constructorRead: { rootNodeId: sampleNode.id, steps: [productStep], fieldId: productName.id }, constructorFill: true },
      { id: 'custom-plant-name', label: 'Название', type: 'text', source: 'constructor', section: 'receipt', visible: true, filterable: true, sortable: true, constructorRead: { rootNodeId: sampleNode.id, steps: [productStep, plantStep], fieldId: plantName.id }, constructorFill: true },
      { id: 'custom-melt-plant', label: 'Предприятие плавки', type: 'select', source: 'constructor', section: 'receipt', visible: true, filterable: true, sortable: true, constructorRead: { rootNodeId: sampleNode.id, steps: [productStep, meltStep], fieldId: meltPlant.id }, constructorFill: true },
    ]
    const saved = saveRegistryConfig(steel.state, steelLogin.token, 102, { ...registryConfig(steel.state, 102), constructorRootNodeId: sampleNode.id, fields: [...registryConfig(steel.state, 102).fields, ...bindings] })
    expect(saved.status, JSON.stringify(saved.body)).toBe(200)
    const schema = schemaOf(saved.state, steelLogin.token, 102)
    const config = registryConfig(saved.state, 102)
    const slots = constructorFillSlots(schema, config)
    const drafts = constructorFillDraftIds(slots)
    const fill = emptyConstructorFillState(slots)
    for (const slot of slots) {
      const values = slot.nodeId === plantNode.id ? { [plantName.id]: 'Завод Северный' }
        : slot.nodeId === productNode.id ? { [productName.id]: 'Изделие тест' }
          : slot.nodeId === meltNode.id ? { [meltPlant.id]: 'ВТЗ' }
            : slot.nodeId === sampleNode.id ? { [sampleNumber.id]: 'П-тест' }
              : {}
      fill[slot.key] = { mode: 'create', recordId: drafts[slot.key], values }
    }
    const created = registerSample(saved.state, steelLogin.token, { ...sampleInput, constructorOrigin: buildConstructorFillOrigin(schema, config, fill) })
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    const melt = created.state.constructorRecords.find(row => row.nodeId === meltNode.id && row.values.some(value => value.fieldId === meltPlant.id))
    const stored = melt?.values.find(value => value.fieldId === meltPlant.id)?.value ?? ''
    expect(stored.startsWith('@directory:')).toBe(true)
    const entry = created.state.directoryEntries.find(item => item.id === stored.slice('@directory:'.length))
    expect(entry && Object.values(entry.values).includes('ВТЗ')).toBe(true)
  })

  it('rejects registration without constructorOrigin when fill is configured', () => {
    const setup = setupChain()
    const saved = saveFill(setup)
    const before = saved.state.constructorRecords.length
    const rejected = registerSample(saved.state, setup.token, sampleInput)
    expect(rejected.status).toBe(400)
    expect(rejected.state).toBe(saved.state)
    expect(rejected.state.constructorRecords).toHaveLength(before)
    expect((rejected.state.samples ?? []).some(sample => sample.organizationId === setup.org && sample.field === 'A' && sample.well === 'H')).toBe(false)
  })

  it('rejects a related entity used as the sample root and an origin without the fill flag', () => {
    const setup = setupChain()
    const saved = saveFill(setup)
    expect((saved.body as SampleRegistryConfig).constructorRootNodeId).toBe(setup.sampleId)
    const meltRoot = saveRegistryConfig(setup.state, setup.token, setup.org, {
      ...registryConfig(setup.state, setup.org),
      constructorRootNodeId: setup.holeId,
      fields: [...registryConfig(setup.state, setup.org).fields, setup.bindings[2]],
    })
    expect(meltRoot.status).toBe(400)
    const full = fillStateFor(setup, saved.state, {
      [setup.areaId]: { mode: 'create', values: { [setup.areaName]: 'North' } },
      [setup.padId]: { mode: 'create', values: { [setup.padName]: 'Pad-5' } },
      [setup.holeId]: { mode: 'create', values: { [setup.holeName]: 'H-125' } },
    })
    const wrongRoot = registerSample(saved.state, setup.token, { ...sampleInput, constructorOrigin: { ...full.origin, nodeId: setup.holeId } })
    expect(wrongRoot.status).toBe(400)
    expect(wrongRoot.state).toBe(saved.state)
    const unflagged = registerSample(saved.state, setup.token, { ...sampleInput, constructorOrigin: { ...full.origin, fill: undefined } })
    expect(unflagged.status).toBe(400)
    expect(unflagged.state).toBe(saved.state)
  })

  it('blocks mixed constructorRegistration and fill without writing records', () => {
    const setup = setupChain()
    const saved = saveFill(setup)
    const mixed = saveRegistryConfig(saved.state, setup.token, setup.org, { ...(saved.body as SampleRegistryConfig), constructorRegistration: { nodeIds: [setup.sampleId] } })
    expect(mixed.status).toBe(400)
    const forced = { ...saved.state, sampleRegistrySettings: { ...saved.state.sampleRegistrySettings, [setup.org]: { ...(saved.body as SampleRegistryConfig), constructorRegistration: { nodeIds: [setup.sampleId] } } } }
    const full = fillStateFor(setup, saved.state, {
      [setup.areaId]: { mode: 'create', values: { [setup.areaName]: 'North' } },
      [setup.padId]: { mode: 'create', values: { [setup.padName]: 'Pad-5' } },
      [setup.holeId]: { mode: 'create', values: { [setup.holeName]: 'H-125' } },
    })
    const rejected = registerSample(forced, setup.token, { ...sampleInput, constructorOrigin: full.origin })
    expect(rejected.status).toBe(400)
    expect(rejected.state).toBe(forced)
  })

  it('builds a report from the registered sample chain and keeps organization isolation', () => {
    const setup = setupChain()
    const saved = saveFill(setup)
    const full = fillStateFor(setup, saved.state, {
      [setup.areaId]: { mode: 'create', values: { [setup.areaName]: 'North' } },
      [setup.padId]: { mode: 'create', values: { [setup.padName]: 'Pad-5' } },
      [setup.holeId]: { mode: 'create', values: { [setup.holeName]: 'H-125' } },
    })
    const created = registerSample(saved.state, setup.token, { ...sampleInput, constructorOrigin: full.origin })
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    const sample = (created.body as { sample: Sample }).sample
    expect(sample.constructorBinding?.nodeId).toBe(setup.sampleId)
    const report = combinedConstructorData(created.state, setup.token, setup.org, [{ group: setup.sampleId, fields: [setup.sampleHole] }])
    expect(report.status).toBe(200)
    const objects = (report.body as Array<{ data: { objects: Array<{ id: number; data: Record<string, { display?: string; value: string }> }> } }>)[0].data.objects
    const row = objects.find(item => item.id === sample.constructorBinding?.recordId)
    expect(row?.data.SampleHole?.display).toBe('H-125')
    const hole = created.state.constructorRecords.find(record => record.nodeId === setup.holeId)!
    const pad = created.state.constructorRecords.find(record => record.nodeId === setup.padId)!
    const area = created.state.constructorRecords.find(record => record.nodeId === setup.areaId)!
    expect(hole.values.find(value => value.fieldId === setup.holePad)?.value).toBe('@record:' + pad.id)
    expect(pad.values.find(value => value.fieldId === setup.padArea)?.value).toBe('@record:' + area.id)
    const connected = selectedReport(created.state, setup.token, setup.org, [setup.areaId, setup.sampleId], [setup.areaName, setup.sampleHole])
    expect(connected.scopes.filter(node => node.demo_implicit_link).map(node => node.id).sort()).toEqual([setup.padId, setup.holeId].sort())
    const sampleRow = connected.report.rows.find(row => row.recordIds?.[setup.sampleId] === sample.constructorBinding?.recordId)
    expect(sampleRow?.values[`${setup.areaId}:0:${setup.areaName}`]?.value).toBe('North')
    expect(sampleRow?.recordIds?.[setup.padId]).toBeDefined()
    expect(sampleRow?.recordIds?.[setup.holeId]).toBeDefined()
    const foreign = combinedConstructorData(created.state, setup.token, 101, [{ group: setup.sampleId, fields: [setup.sampleHole] }])
    expect(foreign.status).not.toBe(200)
  })

  it('registers an old configuration that has constructor paths and no stored constructorRootNodeId', () => {
    const setup = setupChain()
    const saved = saveFill(setup)
    expect((saved.body as SampleRegistryConfig).constructorRootNodeId).toBe(setup.sampleId)
    const stored = { ...(saved.body as SampleRegistryConfig), constructorRootNodeId: undefined }
    const oldState = { ...saved.state, sampleRegistrySettings: { ...saved.state.sampleRegistrySettings, [setup.org]: stored } }
    const full = fillStateFor(setup, oldState, {
      [setup.areaId]: { mode: 'create', values: { [setup.areaName]: 'North' } },
      [setup.padId]: { mode: 'create', values: { [setup.padName]: 'Pad-5' } },
      [setup.holeId]: { mode: 'create', values: { [setup.holeName]: 'H-125' } },
    })
    const created = registerSample(oldState, setup.token, { ...sampleInput, constructorOrigin: full.origin })
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    expect(created.state.constructorRecords.filter(row => row.nodeId === setup.sampleId)).toHaveLength(1)
    const sample = (created.body as { sample: Sample }).sample
    expect(sample.constructorBinding?.nodeId).toBe(setup.sampleId)
  })

  it('rejects extra constructor drafts without creating a second root record', () => {
    const setup = setupChain()
    const saved = saveFill(setup)
    const full = fillStateFor(setup, saved.state, {
      [setup.areaId]: { mode: 'create', values: { [setup.areaName]: 'North' } },
      [setup.padId]: { mode: 'create', values: { [setup.padName]: 'Pad-5' } },
      [setup.holeId]: { mode: 'create', values: { [setup.holeName]: 'H-125' } },
    })
    const holeDraft = full.origin.draftRecords.find(draft => draft.nodeId === setup.holeId)!
    const extra = { id: -99, nodeId: setup.sampleId, values: { [String(setup.sampleHole)]: '@record:' + holeDraft.id } }
    const before = saved.state.constructorRecords.length
    const rejected = registerSample(saved.state, setup.token, { ...sampleInput, constructorOrigin: { ...full.origin, draftRecords: [...full.origin.draftRecords, extra] } })
    expect(rejected.status).toBe(400)
    expect(rejected.state).toBe(saved.state)
    expect(rejected.state.constructorRecords).toHaveLength(before)
    const unused = registerSample(saved.state, setup.token, { ...sampleInput, constructorOrigin: { ...full.origin, draftRecords: [...full.origin.draftRecords, { id: -98, nodeId: setup.areaId, values: { [String(setup.areaName)]: 'Unused' } }] } })
    expect(unused.status).toBe(400)
    expect(unused.state).toBe(saved.state)
    const created = registerSample(saved.state, setup.token, { ...sampleInput, constructorOrigin: full.origin })
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    expect(created.state.constructorRecords.filter(row => row.nodeId === setup.sampleId)).toHaveLength(1)
    expect(created.state.constructorRecords).toHaveLength(before + 4)
  })

  it('writes constructorRootNodeId automatically from saved constructor bindings', () => {
    const setup = setupChain()
    const saved = saveFill(setup)
    expect((saved.body as SampleRegistryConfig).constructorRootNodeId).toBe(setup.sampleId)
    const stored = { ...(saved.body as SampleRegistryConfig), constructorRootNodeId: undefined }
    const oldState = { ...saved.state, sampleRegistrySettings: { ...saved.state.sampleRegistrySettings, [setup.org]: stored } }
    const current = registryConfig(oldState, setup.org)
    const cardField: SampleRegistryField = { id: 'custom-note', label: 'Заметка', type: 'text', source: 'card', section: 'origin', visible: true, filterable: true, sortable: true }
    const edited = saveRegistryConfig(oldState, setup.token, setup.org, { ...current, fields: [...current.fields, cardField] })
    expect(edited.status, JSON.stringify(edited.body)).toBe(200)
    expect((edited.body as SampleRegistryConfig).constructorRootNodeId).toBe(setup.sampleId)
    const holeNote = createField(edited.state, setup.token, setup.org, { name_en: 'HoleNote', name_ru: 'Hole note', type: 'string', group: setup.holeId })
    expect(holeNote.status, JSON.stringify(holeNote.body)).toBe(201)
    const extra: SampleRegistryField = { id: 'custom-hole-note', label: 'Hole note', type: 'text', source: 'constructor', section: 'origin', visible: true, filterable: true, sortable: true, constructorRead: { rootNodeId: setup.sampleId, steps: [setup.holeStep], fieldId: (holeNote.body as { id: number }).id }, constructorFill: true }
    const added = saveRegistryConfig(holeNote.state, setup.token, setup.org, {
      ...registryConfig(holeNote.state, setup.org),
      fields: [...registryConfig(holeNote.state, setup.org).fields, extra],
    })
    expect(added.status, JSON.stringify(added.body)).toBe(200)
    expect((added.body as SampleRegistryConfig).constructorRootNodeId).toBe(setup.sampleId)
  })

  it('rejects incompatible constructor roots without creating a sample record', () => {
    const setup = setupChain()
    const saved = saveFill(setup)
    const mixed = saveRegistryConfig(saved.state, setup.token, setup.org, {
      ...registryConfig(saved.state, setup.org),
      fields: [...registryConfig(saved.state, setup.org).fields, { ...setup.bindings[2], id: 'custom-hole-root', constructorRead: { rootNodeId: setup.holeId, steps: [], fieldId: setup.holeName } }],
    })
    expect(mixed.status).toBe(400)
    const stored = { ...(saved.body as SampleRegistryConfig), constructorRootNodeId: setup.holeId }
    const broken = { ...saved.state, sampleRegistrySettings: { ...saved.state.sampleRegistrySettings, [setup.org]: stored } }
    const full = fillStateFor(setup, saved.state, {
      [setup.areaId]: { mode: 'create', values: { [setup.areaName]: 'North' } },
      [setup.padId]: { mode: 'create', values: { [setup.padName]: 'Pad-5' } },
      [setup.holeId]: { mode: 'create', values: { [setup.holeName]: 'H-125' } },
    })
    const before = broken.constructorRecords.length
    const rejected = registerSample(broken, setup.token, { ...sampleInput, constructorOrigin: full.origin })
    expect(rejected.status).toBe(400)
    expect(rejected.state).toBe(broken)
    expect(rejected.state.constructorRecords).toHaveLength(before)
    const steelLogin = login()
    const steel = applyConstructorTemplate(steelLogin.state, steelLogin.token, 102, STEEL_PIPE_TEMPLATE_ID)
    const sampleNode = steel.state.constructorNodes.find(node => node.organizationId === 102 && node.templateKey === 'steel-node-7')!
    const productNode = steel.state.constructorNodes.find(node => node.organizationId === 102 && node.templateKey === 'steel-node-6')!
    const productName = steel.state.constructorFields.find(field => field.nodeId === productNode.id && field.nameEn === 'Description')!
    const wrongRoot: SampleRegistryField = { id: 'custom-product-root', label: 'Product', type: 'text', source: 'constructor', section: 'origin', visible: true, filterable: true, sortable: true, constructorRead: { rootNodeId: productNode.id, steps: [], fieldId: productName.id }, constructorFill: true }
    const rejectedSave = saveRegistryConfig(steel.state, steelLogin.token, 102, { ...registryConfig(steel.state, 102), fields: [...registryConfig(steel.state, 102).fields, wrongRoot] })
    expect(rejectedSave.status).toBe(400)
    expect(sampleNode.id).not.toBe(productNode.id)
  })

  it('creates one melt record with date and plant and leaves no drafts after a failed registration', () => {
    const steelLogin = login()
    const steel = applyConstructorTemplate(steelLogin.state, steelLogin.token, 102, STEEL_PIPE_TEMPLATE_ID)
    expect(steel.status, JSON.stringify(steel.body)).toBe(201)
    const node = (key: string) => steel.state.constructorNodes.find(item => item.organizationId === 102 && item.templateKey === key)!
    const named = (nodeId: number, name: string) => steel.state.constructorFields.find(item => item.nodeId === nodeId && item.nameRu === name && item.tabId == null)!
    const sampleNode = node('steel-node-7')
    const productNode = node('steel-node-6')
    const meltNode = node('steel-node-3')
    const plantNode = node('steel-node-1')
    const productLink = named(sampleNode.id, 'ID изделие')
    const plantLink = named(productNode.id, 'ID завод-заказчик')
    const meltLink = named(productNode.id, 'ID плавка')
    const productName = named(productNode.id, 'Наименование / обозначение')
    const plantName = named(plantNode.id, 'Название')
    const meltPlant = named(meltNode.id, 'Предприятие плавки')
    const meltDate = named(meltNode.id, 'Дата плавки')
    const sampleNumber = named(sampleNode.id, 'Номер')
    const productStep = { fieldId: productLink.id, targetNodeId: productNode.id, targetTabId: null }
    const plantStep = { fieldId: plantLink.id, targetNodeId: plantNode.id, targetTabId: null }
    const meltStep = { fieldId: meltLink.id, targetNodeId: meltNode.id, targetTabId: null }
    const bindings: SampleRegistryField[] = [
      { id: 'custom-product-name', label: 'Наименование / обозначение', type: 'text', source: 'constructor', section: 'receipt', visible: true, filterable: true, sortable: true, constructorRead: { rootNodeId: sampleNode.id, steps: [productStep], fieldId: productName.id }, constructorFill: true },
      { id: 'custom-plant-name', label: 'Название', type: 'text', source: 'constructor', section: 'receipt', visible: true, filterable: true, sortable: true, constructorRead: { rootNodeId: sampleNode.id, steps: [productStep, plantStep], fieldId: plantName.id }, constructorFill: true },
      { id: 'custom-melt-plant', label: 'Предприятие плавки', type: 'select', source: 'constructor', section: 'receipt', visible: true, filterable: true, sortable: true, constructorRead: { rootNodeId: sampleNode.id, steps: [productStep, meltStep], fieldId: meltPlant.id }, constructorFill: true },
      { id: 'custom-melt-date', label: 'Дата плавки', type: 'date', source: 'constructor', section: 'receipt', visible: true, filterable: true, sortable: true, constructorRead: { rootNodeId: sampleNode.id, steps: [productStep, meltStep], fieldId: meltDate.id }, constructorFill: true },
    ]
    const saved = saveRegistryConfig(steel.state, steelLogin.token, 102, { ...registryConfig(steel.state, 102), constructorRootNodeId: sampleNode.id, fields: [...registryConfig(steel.state, 102).fields, ...bindings] })
    expect(saved.status, JSON.stringify(saved.body)).toBe(200)
    const schema = schemaOf(saved.state, steelLogin.token, 102)
    const config = registryConfig(saved.state, 102)
    const slots = constructorFillSlots(schema, config)
    const meltSlot = slots.find(slot => slot.nodeId === meltNode.id)!
    expect(meltSlot.attributes.map(item => item.fieldId).sort()).toEqual([meltDate.id, meltPlant.id].sort())
    const drafts = constructorFillDraftIds(slots)
    const fill = emptyConstructorFillState(slots)
    expect(fill[meltSlot.key]?.mode).toBe('create')
    for (const slot of slots) {
      const values = slot.nodeId === plantNode.id ? { [plantName.id]: 'Завод Северный' }
        : slot.nodeId === productNode.id ? { [productName.id]: 'Изделие тест' }
          : slot.nodeId === meltNode.id ? { [meltPlant.id]: 'ВТЗ', [meltDate.id]: '2026-12-18' }
            : slot.nodeId === sampleNode.id ? { [sampleNumber.id]: 'П-тест' }
              : {}
      fill[slot.key] = { mode: 'create', recordId: drafts[slot.key], values }
    }
    const before = saved.state.constructorRecords.length
    const failed = registerSample(saved.state, steelLogin.token, { ...sampleInput, constructorOrigin: { ...buildConstructorFillOrigin(schema, config, fill), draftRecords: [] } })
    expect(failed.status).toBe(400)
    expect(failed.state.constructorRecords).toHaveLength(before)
    const created = registerSample(saved.state, steelLogin.token, { ...sampleInput, constructorOrigin: buildConstructorFillOrigin(schema, config, fill) })
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    const melts = created.state.constructorRecords.filter(row => row.nodeId === meltNode.id)
    expect(melts).toHaveLength(1)
    expect(melts[0].values.find(value => value.fieldId === meltDate.id)?.value).toBe('2026-12-18')
    const plantValue = melts[0].values.find(value => value.fieldId === meltPlant.id)?.value ?? ''
    expect(plantValue.startsWith('@directory:')).toBe(true)
    const plantEntry = created.state.directoryEntries.find(item => item.id === plantValue.slice('@directory:'.length))
    expect(plantEntry && Object.values(plantEntry.values).includes('ВТЗ')).toBe(true)
    const report = combinedConstructorData(created.state, steelLogin.token, 102, [{ group: meltNode.id, fields: [meltDate.id, meltPlant.id] }])
    expect(report.status).toBe(200)
    const objects = (report.body as Array<{ data: { objects: Array<{ data: Record<string, { value: string; display?: string }> }> } }>)[0].data.objects
    expect(objects.some(row => Object.values(row.data).some(item => item.value === '2026-12-18' || item.display === '2026-12-18'))).toBe(true)
    const first = (created.body as { sample: Sample }).sample
    const secondFill = { ...fill, [meltSlot.key]: { ...fill[meltSlot.key], values: { [meltPlant.id]: 'ТАГМЕТ', [meltDate.id]: '2026-12-19' } } }
    const rootSlot = slots.find(slot => slot.nodeId === sampleNode.id)!
    secondFill[rootSlot.key] = { ...secondFill[rootSlot.key], values: { [sampleNumber.id]: 'П-тест-2' } }
    const second = registerSample(created.state, steelLogin.token, { ...sampleInput, constructorOrigin: buildConstructorFillOrigin(schema, config, secondFill) })
    expect(second.status, JSON.stringify(second.body)).toBe(201)
    const secondSample = (second.body as { sample: Sample }).sample
    const connected = selectedReport(second.state, steelLogin.token, 102, [sampleNode.id, meltNode.id], [sampleNumber.id, meltDate.id, meltPlant.id])
    const sampleDto = connected.nodes.find(node => node.id === sampleNode.id)!
    expect(reportNodeAvailable(sampleDto, connected.nodes, new Set([meltNode.id]))).toBe(true)
    expect(reportNodeAvailable(sampleDto, connected.nodes, new Set())).toBe(true)
    expect(connected.scopes.filter(node => node.demo_implicit_link).map(node => node.id)).toEqual([productNode.id])
    expect(connected.report.columns.map(column => column.key).sort()).toEqual([
      `${sampleNode.id}:0:${sampleNumber.id}`, `${meltNode.id}:0:${meltDate.id}`, `${meltNode.id}:0:${meltPlant.id}`,
    ].sort())
    const firstRows = connected.report.rows.filter(row => row.recordIds?.[sampleNode.id] === first.constructorBinding?.recordId)
    const secondRows = connected.report.rows.filter(row => row.recordIds?.[sampleNode.id] === secondSample.constructorBinding?.recordId)
    expect(firstRows).toHaveLength(1)
    expect(secondRows).toHaveLength(1)
    expect(firstRows[0].values[`${meltNode.id}:0:${meltDate.id}`]?.value).toBe('2026-12-18')
    expect(firstRows[0].values[`${meltNode.id}:0:${meltPlant.id}`]?.value).toBe('ВТЗ')
    expect(secondRows[0].values[`${meltNode.id}:0:${meltDate.id}`]?.value).toBe('2026-12-19')
    expect(secondRows[0].values[`${meltNode.id}:0:${meltPlant.id}`]?.value).toBe('ТАГМЕТ')
    expect(firstRows[0].recordIds?.[meltNode.id]).not.toBe(secondRows[0].recordIds?.[meltNode.id])
    const standalone = selectedReport(second.state, steelLogin.token, 102, [sampleNode.id], [sampleNumber.id])
    expect(standalone.report.rows.some(row => row.recordIds?.[sampleNode.id] === first.constructorBinding?.recordId)).toBe(true)

  })
})
