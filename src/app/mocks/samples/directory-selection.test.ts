import { describe, expect, it } from 'vitest'
import { STEEL_PIPE_TEMPLATE_ID } from '../../../entities/admin/model/constructor-steel-template'
import { directoryRef } from '../../../entities/admin/model/constructor-refs'
import { loginWithPassword } from '../auth/flow'
import { createSeed } from '../db/seed'
import { PUBLIC_FIXTURE_PASSWORD } from '../db/constants'
import { applyConstructorTemplate } from '../constructor/templates'
import { createRecord } from '../constructor/service'
import {
  archiveDirectoryRecord,
  createDirectoryDefinition,
  createDirectoryRecord,
  updateDirectoryRecord,
} from '../personnel/directories'
import {
  directoryRecordRef,
  sampleInspectionDirectoryId,
  sampleInspectionRecordId,
  sampleInspectionRoleFieldId,
  sampleInspectionTitleFieldId,
  sampleStageDirectoryId,
  sampleStageRecordId,
  sampleStageRoleFieldId,
  sampleStageTitleFieldId,
  sampleTypeClassificationFieldId,
  sampleTypeDirectoryId,
  sampleTypeRecordId,
  sampleTypeTitleFieldId,
} from '../../../entities/sample/model/catalog'
import { registryConfig, saveRegistryConfig } from './registry-settings'
import {
  changeSampleInspection,
  changeSamplePlace,
  changeSampleStatus,
  readSample,
  readSampleHistory,
  registerSample,
  registerSubsample,
  updateSampleSchema,
} from './service'
import type { Sample } from '../../../entities/sample/model/types'
import type { SampleRegistryField } from '../../../entities/sample/model/registry-config'
import type { DirectoryDefinition } from '../../../entities/personnel/model/types'

function fixture(email = 'owner@example.test') {
  const login = loginWithPassword(createSeed(), email, PUBLIC_FIXTURE_PASSWORD)
  return { state: login.state, token: (login.body as { access_token: string }).access_token }
}

function addStage(state: ReturnType<typeof createSeed>, token: string, title: string, role: string) {
  const created = createDirectoryRecord(state, token, sampleStageDirectoryId(101), {
    organizationId: 101,
    values: {
      [sampleStageTitleFieldId(101)]: title,
      [sampleStageRoleFieldId(101)]: role,
    },
  })
  expect(created.status).toBe(201)
  return { state: created.state, id: (created.body as { id: string }).id, revision: (created.body as { revision: number }).revision }
}

function addInspection(state: ReturnType<typeof createSeed>, token: string, title: string, role: string) {
  const created = createDirectoryRecord(state, token, sampleInspectionDirectoryId(101), {
    organizationId: 101,
    values: {
      [sampleInspectionTitleFieldId(101)]: title,
      [sampleInspectionRoleFieldId(101)]: role,
    },
  })
  expect(created.status).toBe(201)
  return { state: created.state, id: (created.body as { id: string }).id, revision: (created.body as { revision: number }).revision }
}

function registerStored(state: ReturnType<typeof createSeed>, token: string, extra: Record<string, string> = {}) {
  const registered = registerSample(state, token, {
    organizationId: 101,
    sampleType: extra.sampleType ?? 'Керн',
    field: 'Цех',
    well: extra.well ?? 'Труба',
    location: extra.location ?? 'Склад',
    receivedAt: extra.receivedAt ?? '2026-12-18',
    stage: extra.stage ?? 'На хранении',
    inspection: extra.inspection ?? 'Не проведён',
    inspectionNote: extra.inspectionNote,
  })
  expect(registered.status).toBe(201)
  const sample = (registered.body as { sample: Sample }).sample
  return { state: registered.state, sample }
}

function storedSample(state: ReturnType<typeof createSeed>, sampleId: string) {
  return state.samples?.find(item => item.id === sampleId)
}

function historyTexts(state: ReturnType<typeof createSeed>, token: string, sampleId: string) {
  const history = readSampleHistory(state, token, 101, sampleId)
  expect(history.status).toBe(200)
  return (history.body as { events: Sample['events'] }).events.map(event => event.text)
}

describe('sample directory selection identity and history', () => {
  it('AC-01 AC-03 AC-04 AC-06: changing status to another record with the same role is persisted', () => {
    const { state, token } = fixture()
    const quarantine = addStage(state, token, 'Карантин', 'На хранении')
    const registered = registerStored(quarantine.state, token, { stage: 'На хранении' })
    const updated = updateSampleSchema(registered.state, token, {
      organizationId: 101,
      sampleId: registered.sample.id,
      values: { stage: directoryRecordRef(quarantine.id) },
      requiredFields: [],
    })
    expect(updated.status).toBe(200)
    expect(storedSample(updated.state, registered.sample.id)?.stage).toBe(directoryRecordRef(quarantine.id))
    expect((readSample(updated.state, token, 101, registered.sample.id).body as { sample: Sample }).sample.stage).toBe('Карантин')
  })

  it('AC-02 AC-03 AC-04: changing inspection to another record with the same role is persisted', () => {
    const { state, token } = fixture()
    const unchecked = addInspection(state, token, 'Не проверено QA', 'Не проведён')
    const registered = registerStored(unchecked.state, token)
    const updated = updateSampleSchema(registered.state, token, {
      organizationId: 101,
      sampleId: registered.sample.id,
      values: { inspection: directoryRecordRef(unchecked.id) },
      requiredFields: [],
    })
    expect(updated.status).toBe(200)
    expect(storedSample(updated.state, registered.sample.id)?.inspection).toBe(directoryRecordRef(unchecked.id))
    expect((readSample(updated.state, token, 101, registered.sample.id).body as { sample: Sample }).sample.inspection).toBe('Не проверено QA')
  })

  it('AC-05: changing location keeps a custom status and inspection', () => {
    const { state, token } = fixture()
    const quarantine = addStage(state, token, 'Карантин', 'На хранении')
    const unchecked = addInspection(quarantine.state, token, 'Не проверено QA', 'Не проведён')
    const registered = registerStored(unchecked.state, token, {
      stage: directoryRecordRef(quarantine.id),
      inspection: directoryRecordRef(unchecked.id),
    })
    const updated = updateSampleSchema(registered.state, token, {
      organizationId: 101,
      sampleId: registered.sample.id,
      values: { location: 'Стеллаж Б' },
      requiredFields: [],
    })
    expect(updated.status).toBe(200)
    const stored = storedSample(updated.state, registered.sample.id)
    expect(stored?.location).toBe('Стеллаж Б')
    expect(stored?.stage).toBe(directoryRecordRef(quarantine.id))
    expect(stored?.inspection).toBe(directoryRecordRef(unchecked.id))
    const moved = changeSamplePlace(updated.state, token, {
      organizationId: 101,
      sampleId: registered.sample.id,
      location: 'Стеллаж В',
      receivedAt: '2026-12-18',
    })
    expect(moved.status).toBe(200)
    expect(storedSample(moved.state, registered.sample.id)?.stage).toBe(directoryRecordRef(quarantine.id))
    expect(storedSample(moved.state, registered.sample.id)?.inspection).toBe(directoryRecordRef(unchecked.id))
  })

  it('AC-07: sample type history uses readable names', () => {
    const { state, token } = fixture()
    const registered = registerStored(state, token, { sampleType: 'Вода', stage: 'Поступила' })
    const updated = updateSampleSchema(registered.state, token, {
      organizationId: 101,
      sampleId: registered.sample.id,
      values: { sampleType: 'Газ' },
      requiredFields: [],
    })
    expect(updated.status).toBe(200)
    const texts = historyTexts(updated.state, token, registered.sample.id)
    expect(texts.some(text => text.includes('Тип пробы: Вода → Газ'))).toBe(true)
    expect(texts.some(text => text.includes('@directory:'))).toBe(false)
    expect(storedSample(updated.state, registered.sample.id)?.sampleType).toBe(directoryRecordRef(sampleTypeRecordId(101, 'sample-type-gas')))
  })

  it('AC-08: status history uses the selected directory names', () => {
    const { state, token } = fixture()
    const quarantine = addStage(state, token, 'Карантин', 'На хранении')
    const registered = registerStored(quarantine.state, token, { stage: 'На хранении' })
    const updated = updateSampleSchema(registered.state, token, {
      organizationId: 101,
      sampleId: registered.sample.id,
      values: { stage: directoryRecordRef(quarantine.id) },
      requiredFields: [],
    })
    expect(updated.status).toBe(200)
    expect(historyTexts(updated.state, token, registered.sample.id).some(text => text.includes('Статус пробы: На хранении → Карантин'))).toBe(true)
  })

  it('AC-09: saving the same directory record again does not add a history event', () => {
    const { state, token } = fixture()
    const quarantine = addStage(state, token, 'Карантин', 'На хранении')
    const registered = registerStored(quarantine.state, token, { stage: directoryRecordRef(quarantine.id) })
    const first = updateSampleSchema(registered.state, token, {
      organizationId: 101,
      sampleId: registered.sample.id,
      values: { stage: directoryRecordRef(quarantine.id) },
      requiredFields: [],
    })
    expect(first.status).toBe(200)
    const events = storedSample(first.state, registered.sample.id)?.events ?? []
    const again = updateSampleSchema(first.state, token, {
      organizationId: 101,
      sampleId: registered.sample.id,
      values: { stage: directoryRecordRef(quarantine.id), inspection: storedSample(first.state, registered.sample.id)?.inspection ?? '' },
      requiredFields: [],
    })
    expect(again.status).toBe(200)
    expect(storedSample(again.state, registered.sample.id)?.events).toEqual(events)
  })

  it('AC-10: renaming a directory record does not rewrite earlier history', () => {
    const { state, token } = fixture()
    const registered = registerStored(state, token, { sampleType: 'Вода', stage: 'Поступила' })
    const updated = updateSampleSchema(registered.state, token, {
      organizationId: 101,
      sampleId: registered.sample.id,
      values: { sampleType: 'Газ' },
      requiredFields: [],
    })
    expect(updated.status).toBe(200)
    const before = historyTexts(updated.state, token, registered.sample.id)
    const gasId = sampleTypeRecordId(101, 'sample-type-gas')
    const gas = updated.state.directoryEntries.find(item => item.id === gasId)!
    const renamed = updateDirectoryRecord(updated.state, token, sampleTypeDirectoryId(101), gasId, {
      organizationId: 101,
      expectedRevision: gas.revision,
      values: {
        [sampleTypeTitleFieldId(101)]: 'Газ сухой',
        [sampleTypeClassificationFieldId(101)]: 'Флюид',
      },
    })
    expect(renamed.status).toBe(200)
    expect(historyTexts(renamed.state, token, registered.sample.id)).toEqual(before)
    expect(storedSample(renamed.state, registered.sample.id)?.events.map(event => event.text)).toEqual(
      storedSample(updated.state, registered.sample.id)?.events.map(event => event.text),
    )
  })

  it('AC-11: a foreign or mismatched directory record cannot be assigned', () => {
    const { state, token } = fixture()
    const registered = registerStored(state, token)
    expect(updateSampleSchema(registered.state, token, {
      organizationId: 101,
      sampleId: registered.sample.id,
      values: { stage: directoryRecordRef(sampleStageRecordId(102, 'sample-stage-storage')) },
      requiredFields: [],
    }).status).toBe(400)
    expect(updateSampleSchema(registered.state, token, {
      organizationId: 101,
      sampleId: registered.sample.id,
      values: { stage: directoryRecordRef(sampleInspectionRecordId(101, 'sample-inspection-pending')) },
      requiredFields: [],
    }).status).toBe(400)
    expect(updateSampleSchema(registered.state, token, {
      organizationId: 101,
      sampleId: registered.sample.id,
      values: { sampleType: directoryRecordRef(sampleTypeRecordId(102, 'sample-type-core')) },
      requiredFields: [],
    }).status).toBe(400)
    expect(storedSample(registered.state, registered.sample.id)?.stage).toBe(directoryRecordRef(sampleStageRecordId(101, 'sample-stage-storage')))
  })

  it('AC-12: a negative inspection still requires a note, including a custom record with that role', () => {
    const { state, token } = fixture()
    const rejected = addInspection(state, token, 'Брак QA', 'Не соответствует')
    const registered = registerStored(rejected.state, token)
    expect(updateSampleSchema(registered.state, token, {
      organizationId: 101,
      sampleId: registered.sample.id,
      values: { inspection: 'Не соответствует', inspectionNote: '' },
      requiredFields: [],
    }).status).toBe(400)
    expect(updateSampleSchema(registered.state, token, {
      organizationId: 101,
      sampleId: registered.sample.id,
      values: { inspection: directoryRecordRef(rejected.id), inspectionNote: '' },
      requiredFields: [],
    }).status).toBe(400)
    const saved = updateSampleSchema(registered.state, token, {
      organizationId: 101,
      sampleId: registered.sample.id,
      values: { inspection: directoryRecordRef(rejected.id), inspectionNote: 'Скол' },
      requiredFields: [],
    })
    expect(saved.status).toBe(200)
    expect(storedSample(saved.state, registered.sample.id)?.inspection).toBe(directoryRecordRef(rejected.id))
  })

  it('AC-13: a custom planned status keeps receipt date and location optional', () => {
    const { state, token } = fixture()
    const waiting = addStage(state, token, 'Ожидает выезда', 'Запланирован отбор')
    const registered = registerSample(waiting.state, token, {
      organizationId: 101,
      sampleType: 'Керн',
      field: 'Цех',
      well: 'Труба',
      stage: directoryRecordRef(waiting.id),
    })
    expect(registered.status).toBe(201)
    const sample = (registered.body as { sample: Sample }).sample
    expect(storedSample(registered.state, sample.id)?.stage).toBe(directoryRecordRef(waiting.id))
    expect(sample.stage).toBe('Ожидает выезда')
    const updated = updateSampleSchema(registered.state, token, {
      organizationId: 101,
      sampleId: sample.id,
      values: { receivedAt: '', location: '' },
      requiredFields: [],
    })
    expect(updated.status).toBe(200)
  })

  it('AC-14: editing local sample fields does not change constructor binding or linked records', () => {
    const login = loginWithPassword(createSeed(), 'owner@example.test', PUBLIC_FIXTURE_PASSWORD)
    const token = (login.body as { access_token: string }).access_token
    const applied = applyConstructorTemplate(login.state, token, 102, STEEL_PIPE_TEMPLATE_ID)
    expect(applied.status).toBe(201)
    const root = applied.state.constructorNodes.find(node => node.organizationId === 102 && node.templateKey === 'steel-node-7')!
    const product = applied.state.constructorNodes.find(node => node.organizationId === 102 && node.templateKey === 'steel-node-6')!
    const created = createRecord(applied.state, token, 102, { group: product.id, data: { Description: { type: 'string', value: 'Product A' } } })
    expect(created.status).toBe(201)
    const productId = (created.body as { id: number }).id
    const config = registryConfig(created.state, 102)
    const saved = saveRegistryConfig(created.state, token, 102, { ...config, constructorRootNodeId: root.id, fields: [...config.fields] })
    expect(saved.status).toBe(200)
    const sampleValues = Object.fromEntries([['Тип пробы', 'Патрубок'], ['Вид пробы', 'Первичная']].map(([label, value]) => {
      const attr = saved.state.constructorFields.find(field => field.nodeId === root.id && field.nameRu === label)!
      const entry = saved.state.directoryEntries.find(item => item.directoryId === attr.directoryId && Object.values(item.values).includes(value))!
      return [attr.id, directoryRef(entry.id)]
    }))
    const createdSample = registerSample(saved.state, token, {
      organizationId: 102,
      sampleType: 'Другое',
      field: 'Завод',
      well: 'Изделие',
      receivedAt: '2026-12-18',
      location: 'Склад',
      constructorOrigin: { nodeId: product.id, recordId: productId, values: sampleValues },
    })
    expect(createdSample.status).toBe(201)
    const sample = (createdSample.body as { sample: Sample }).sample
    const binding = createdSample.state.samples?.find(item => item.id === sample.id)?.constructorBinding
    const recordsBefore = createdSample.state.constructorRecords
    const updated = updateSampleSchema(createdSample.state, token, {
      organizationId: 102,
      sampleId: sample.id,
      values: { location: 'Стеллаж 2', inspectionNote: 'Локальная правка' },
      requiredFields: [],
    })
    expect(updated.status).toBe(200)
    const stored = updated.state.samples?.find(item => item.id === sample.id)
    expect(stored?.constructorBinding).toEqual(binding)
    expect(stored?.location).toBe('Стеллаж 2')
    expect(updated.state.constructorRecords).toEqual(recordsBefore)
    expect((readSample(updated.state, token, 102, sample.id).body as { sample: Sample }).sample.constructorBinding).toEqual(binding)
  })

  it('AC-15: an archived value can stay on the sample and cannot be newly selected', () => {
    const { state, token } = fixture()
    const quarantine = addStage(state, token, 'Карантин', 'На хранении')
    const registered = registerStored(quarantine.state, token, { stage: directoryRecordRef(quarantine.id) })
    const archived = archiveDirectoryRecord(registered.state, token, sampleStageDirectoryId(101), quarantine.id, {
      organizationId: 101,
      expectedRevision: quarantine.revision,
      archived: true,
    })
    expect(archived.status).toBe(200)
    const kept = updateSampleSchema(archived.state, token, {
      organizationId: 101,
      sampleId: registered.sample.id,
      values: { location: 'Склад 2', stage: directoryRecordRef(quarantine.id) },
      requiredFields: [],
    })
    expect(kept.status).toBe(200)
    expect(storedSample(kept.state, registered.sample.id)?.stage).toBe(directoryRecordRef(quarantine.id))
    const other = registerStored(kept.state, token, { well: 'Труба-2', stage: 'На хранении' })
    expect(updateSampleSchema(other.state, token, {
      organizationId: 101,
      sampleId: other.sample.id,
      values: { stage: directoryRecordRef(quarantine.id) },
      requiredFields: [],
    }).status).toBe(400)
  })

  it('persists same-role directory changes on dedicated status and inspection writes', () => {
    const { state, token } = fixture()
    const quarantine = addStage(state, token, 'Карантин', 'На хранении')
    const unchecked = addInspection(quarantine.state, token, 'Не проверено QA', 'Не проведён')
    const registered = registerStored(unchecked.state, token, { stage: 'На хранении' })
    const status = changeSampleStatus(registered.state, token, {
      organizationId: 101,
      sampleId: registered.sample.id,
      stage: directoryRecordRef(quarantine.id),
    })
    expect(status.status).toBe(200)
    expect(storedSample(status.state, registered.sample.id)?.stage).toBe(directoryRecordRef(quarantine.id))
    expect(historyTexts(status.state, token, registered.sample.id).some(text => text.includes('На хранении → Карантин'))).toBe(true)
    const inspection = changeSampleInspection(status.state, token, {
      organizationId: 101,
      sampleId: registered.sample.id,
      inspection: directoryRecordRef(unchecked.id),
      inspectionNote: '',
    })
    expect(inspection.status).toBe(200)
    expect(storedSample(inspection.state, registered.sample.id)?.inspection).toBe(directoryRecordRef(unchecked.id))
    expect(historyTexts(inspection.state, token, registered.sample.id).some(text => text.includes('Не проведён → Не проверено QA'))).toBe(true)
  })

  it('registers a subsample with a custom same-role status and keeps the parent values', () => {
    const { state, token } = fixture()
    const quarantine = addStage(state, token, 'Карантин', 'На хранении')
    const registered = registerStored(quarantine.state, token, { stage: directoryRecordRef(quarantine.id) })
    const child = registerSubsample(registered.state, token, {
      organizationId: 101,
      parentId: registered.sample.id,
      subsampleInterval: '1-2',
      receivedAt: '2026-12-18',
      location: 'Склад',
      stage: directoryRecordRef(quarantine.id),
    })
    expect(child.status).toBe(201)
    const subsample = (child.body as { sample: Sample }).sample
    expect(storedSample(child.state, subsample.id)?.stage).toBe(directoryRecordRef(quarantine.id))
    expect(storedSample(child.state, registered.sample.id)?.stage).toBe(directoryRecordRef(quarantine.id))
  })

  it('rejects a parent whose custom status has the disposed role', () => {
    const { state, token } = fixture()
    const disposed = addStage(state, token, 'Списана QA', 'Утилизирована')
    const registered = registerStored(disposed.state, token)
    const marked = changeSampleStatus(registered.state, token, {
      organizationId: 101,
      sampleId: registered.sample.id,
      stage: directoryRecordRef(disposed.id),
    })
    expect(marked.status).toBe(200)
    const child = registerSubsample(marked.state, token, {
      organizationId: 101,
      parentId: registered.sample.id,
      receivedAt: '2026-12-18',
      location: 'Склад',
    })
    expect(child.status).toBe(400)
    expect((child.body as { code?: string }).code).toBe('invalid_parent')
    expect(child.state.samples?.filter((item) => item.parentId === registered.sample.id)).toHaveLength(0)
  })

  it('saves a custom list field by record id and does not treat ordinary text as a directory ref', () => {
    const { state, token } = fixture()
    const created = createDirectoryDefinition(state, token, { organizationId: 101, title: 'Маркировка', sections: ['samples'] })
    expect(created.status).toBe(201)
    const definition = created.body as DirectoryDefinition
    const first = createDirectoryRecord(created.state, token, definition.id, { organizationId: 101, values: { [definition.fields[0].id]: 'Партия-1' } })
    const second = createDirectoryRecord(first.state, token, definition.id, { organizationId: 101, values: { [definition.fields[0].id]: 'Партия-2' } })
    expect(first.status).toBe(201)
    expect(second.status).toBe(201)
    const field: SampleRegistryField = {
      id: 'custom-mark',
      label: 'Маркировка',
      type: 'select',
      section: 'receipt',
      source: 'directory',
      directoryId: definition.id,
      visible: true,
      filterable: true,
      sortable: true,
    }
    const saved = saveRegistryConfig(second.state, token, 101, { ...registryConfig(second.state, 101), fields: [...registryConfig(second.state, 101).fields, field] })
    expect(saved.status).toBe(200)
    const registered = registerSample(saved.state, token, {
      organizationId: 101,
      sampleType: 'Керн',
      field: 'Цех',
      well: 'Труба',
      location: 'Склад',
      receivedAt: '2026-12-18',
      customValues: { 'custom-mark': directoryRecordRef((first.body as { id: string }).id) },
    })
    expect(registered.status).toBe(201)
    const sample = (registered.body as { sample: Sample }).sample
    const updated = updateSampleSchema(registered.state, token, {
      organizationId: 101,
      sampleId: sample.id,
      values: { document: 'см. @directory:notes' },
      customValues: { 'custom-mark': directoryRecordRef((second.body as { id: string }).id) },
      requiredFields: [],
    })
    expect(updated.status).toBe(200)
    expect(storedSample(updated.state, sample.id)?.customValues?.['custom-mark']).toBe(directoryRecordRef((second.body as { id: string }).id))
    expect(storedSample(updated.state, sample.id)?.document).toBe('см. @directory:notes')
    expect(historyTexts(updated.state, token, sample.id).some(text => text.includes('см. @directory:notes'))).toBe(true)
  })

  it('shows readable labels for old technical history without rewriting stored events', () => {
    const { state, token } = fixture()
    const registered = registerStored(state, token, { sampleType: 'Вода', stage: 'Поступила' })
    const water = directoryRecordRef(sampleTypeRecordId(101, 'sample-type-water'))
    const gas = directoryRecordRef(sampleTypeRecordId(101, 'sample-type-gas'))
    const legacy = {
      ...registered.state,
      samples: registered.state.samples?.map(item => item.id === registered.sample.id ? {
        ...item,
        events: [...item.events, { at: '2026-12-18T10:00:00.000Z', actor: 'Тест', text: `Тип пробы: ${water} → ${gas}` }],
      } : item),
    }
    const texts = historyTexts(legacy, token, registered.sample.id)
    expect(texts.some(text => text.includes('Тип пробы: Вода → Газ'))).toBe(true)
    expect(texts.some(text => text.includes('@directory:'))).toBe(false)
    expect(storedSample(legacy, registered.sample.id)?.events.at(-1)?.text).toContain('@directory:')
    const missing = {
      ...legacy,
      samples: legacy.samples?.map(item => item.id === registered.sample.id ? {
        ...item,
        events: [...item.events, { at: '2026-12-18T11:00:00.000Z', text: 'Тип пробы: @directory:de:101:sample-types:missing → Газ' }],
      } : item),
    }
    expect(historyTexts(missing, token, registered.sample.id).some(text => text.includes('Значение удалено или недоступно'))).toBe(true)
    expect(historyTexts(missing, token, registered.sample.id).some(text => text.includes('de:101:sample-types:missing'))).toBe(false)
  })

  it('rejects foreign, unknown and invented status or inspection ids without a directory prefix', () => {
    const { state, token } = fixture()
    const registered = registerStored(state, token)
    const foreignStage = sampleStageRecordId(102, 'sample-stage-received')
    const inventedStage = 'not-a-record:sample-stage-received'
    const foreignInspection = sampleInspectionRecordId(102, 'sample-inspection-pending')
    const inventedInspection = 'not-a-record:sample-inspection-pending'
    const storedStage = directoryRecordRef(sampleStageRecordId(101, 'sample-stage-storage'))
    const storedInspection = directoryRecordRef(sampleInspectionRecordId(101, 'sample-inspection-pending'))

    expect(updateSampleSchema(registered.state, token, {
      organizationId: 101,
      sampleId: registered.sample.id,
      values: { stage: foreignStage },
      requiredFields: [],
    }).status).toBe(400)
    expect(updateSampleSchema(registered.state, token, {
      organizationId: 101,
      sampleId: registered.sample.id,
      values: { stage: inventedStage },
      requiredFields: [],
    }).status).toBe(400)
    expect(updateSampleSchema(registered.state, token, {
      organizationId: 101,
      sampleId: registered.sample.id,
      values: { inspection: foreignInspection },
      requiredFields: [],
    }).status).toBe(400)
    expect(updateSampleSchema(registered.state, token, {
      organizationId: 101,
      sampleId: registered.sample.id,
      values: { inspection: inventedInspection },
      requiredFields: [],
    }).status).toBe(400)
    expect(storedSample(registered.state, registered.sample.id)?.stage).toBe(storedStage)
    expect(storedSample(registered.state, registered.sample.id)?.inspection).toBe(storedInspection)

    expect(registerSample(registered.state, token, {
      organizationId: 101,
      sampleType: 'Керн',
      field: 'Цех',
      well: 'Труба-foreign',
      location: 'Склад',
      receivedAt: '2026-12-18',
      stage: foreignStage,
    }).status).toBe(400)
    expect(registerSample(registered.state, token, {
      organizationId: 101,
      sampleType: 'Керн',
      field: 'Цех',
      well: 'Труба-invented',
      location: 'Склад',
      receivedAt: '2026-12-18',
      inspection: inventedInspection,
    }).status).toBe(400)

    expect(changeSampleStatus(registered.state, token, {
      organizationId: 101,
      sampleId: registered.sample.id,
      stage: foreignStage,
    }).status).toBe(400)
    expect(changeSampleStatus(registered.state, token, {
      organizationId: 101,
      sampleId: registered.sample.id,
      stage: inventedStage,
    }).status).toBe(400)
    expect(changeSampleInspection(registered.state, token, {
      organizationId: 101,
      sampleId: registered.sample.id,
      inspection: foreignInspection,
      inspectionNote: '',
    }).status).toBe(400)
    expect(changeSampleInspection(registered.state, token, {
      organizationId: 101,
      sampleId: registered.sample.id,
      inspection: inventedInspection,
      inspectionNote: '',
    }).status).toBe(400)
    expect(storedSample(registered.state, registered.sample.id)?.stage).toBe(storedStage)
    expect(storedSample(registered.state, registered.sample.id)?.inspection).toBe(storedInspection)
  })

  it('accepts a local record id without the directory prefix and keeps legacy labels', () => {
    const { state, token } = fixture()
    const registered = registerStored(state, token, { stage: 'Поступила' })
    const localId = sampleStageRecordId(101, 'sample-stage-storage')
    const updated = updateSampleSchema(registered.state, token, {
      organizationId: 101,
      sampleId: registered.sample.id,
      values: { stage: localId },
      requiredFields: [],
    })
    expect(updated.status).toBe(200)
    expect(storedSample(updated.state, registered.sample.id)?.stage).toBe(directoryRecordRef(localId))
    const legacy = updateSampleSchema(updated.state, token, {
      organizationId: 101,
      sampleId: registered.sample.id,
      values: { stage: 'На исследовании', inspection: 'Не проведён' },
      requiredFields: [],
    })
    expect(legacy.status).toBe(200)
    expect(storedSample(legacy.state, registered.sample.id)?.stage).toBe(directoryRecordRef(sampleStageRecordId(101, 'sample-stage-study')))
    expect(storedSample(legacy.state, registered.sample.id)?.inspection).toBe(directoryRecordRef(sampleInspectionRecordId(101, 'sample-inspection-pending')))
  })

  it('does not let an invented id select an archived starter record', () => {
    const { state, token } = fixture()
    const receivedId = sampleStageRecordId(101, 'sample-stage-received')
    const received = state.directoryEntries.find(item => item.id === receivedId)!
    const archived = archiveDirectoryRecord(state, token, sampleStageDirectoryId(101), receivedId, {
      organizationId: 101,
      expectedRevision: received.revision,
      archived: true,
    })
    expect(archived.status).toBe(200)
    expect(registerSample(archived.state, token, {
      organizationId: 101,
      sampleType: 'Керн',
      field: 'Цех',
      well: 'Труба',
      location: 'Склад',
      receivedAt: '2026-12-18',
      stage: 'not-a-record:sample-stage-received',
    }).status).toBe(400)
    expect(registerSample(archived.state, token, {
      organizationId: 101,
      sampleType: 'Керн',
      field: 'Цех',
      well: 'Труба',
      location: 'Склад',
      receivedAt: '2026-12-18',
      stage: 'Поступила',
    }).status).toBe(400)
  })

  it('keeps literal directory-looking text in notes, comments and location history', () => {
    const { state, token } = fixture()
    const registered = registerStored(state, token, { sampleType: 'Вода', stage: 'Поступила' })
    const literal = 'QA literal @directory:de:101:sample-types:sample-type-water'
    const noted = updateSampleSchema(registered.state, token, {
      organizationId: 101,
      sampleId: registered.sample.id,
      values: { document: literal },
      requiredFields: [],
    })
    expect(noted.status).toBe(200)
    expect(storedSample(noted.state, registered.sample.id)?.events.at(-1)?.text).toBe(`Примечание: не указано → ${literal}`)
    expect(historyTexts(noted.state, token, registered.sample.id).some(text => text === `Примечание: не указано → ${literal}`)).toBe(true)
    expect(historyTexts(noted.state, token, registered.sample.id).some(text => text.includes('QA literal Вода'))).toBe(false)

    const located = updateSampleSchema(noted.state, token, {
      organizationId: 101,
      sampleId: registered.sample.id,
      values: { location: literal, inspectionNote: literal },
      requiredFields: [],
    })
    expect(located.status).toBe(200)
    const texts = historyTexts(located.state, token, registered.sample.id)
    expect(texts.some(text => text === `Местонахождение: Склад → ${literal}`)).toBe(true)
    expect(texts.some(text => text === `Замечание: не указано → ${literal}`)).toBe(true)
    expect(texts.some(text => text.includes('QA literal Вода'))).toBe(false)
    expect(storedSample(located.state, registered.sample.id)?.document).toBe(literal)
  })

  it('shows readable labels for old status and inspection history without rewriting stored events', () => {
    const { state, token } = fixture()
    const registered = registerStored(state, token, { stage: 'Поступила' })
    const received = directoryRecordRef(sampleStageRecordId(101, 'sample-stage-received'))
    const storage = directoryRecordRef(sampleStageRecordId(101, 'sample-stage-storage'))
    const pending = directoryRecordRef(sampleInspectionRecordId(101, 'sample-inspection-pending'))
    const accepted = directoryRecordRef(sampleInspectionRecordId(101, 'sample-inspection-accepted'))
    const foreign = directoryRecordRef(sampleStageRecordId(102, 'sample-stage-storage'))
    const legacy = {
      ...registered.state,
      samples: registered.state.samples?.map(item => item.id === registered.sample.id ? {
        ...item,
        events: [
          ...item.events,
          { at: '2026-12-18T10:00:00.000Z', actor: 'Тест', text: `Статус пробы: ${received} → ${storage}` },
          { at: '2026-12-18T10:01:00.000Z', actor: 'Тест', text: `Статус: ${received} → ${storage}` },
          { at: '2026-12-18T10:02:00.000Z', actor: 'Тест', text: `Входной контроль: ${pending} → ${accepted}` },
          { at: '2026-12-18T10:03:00.000Z', actor: 'Тест', text: `Зарегистрировано поступление. Статус: ${received}` },
          { at: '2026-12-18T10:04:00.000Z', actor: 'Тест', text: `Статус пробы: ${received} → ${foreign}` },
        ],
      } : item),
    }
    const texts = historyTexts(legacy, token, registered.sample.id)
    expect(texts.some(text => text === 'Статус пробы: Поступила → На хранении')).toBe(true)
    expect(texts.some(text => text === 'Статус: Поступила → На хранении')).toBe(true)
    expect(texts.some(text => text === 'Входной контроль: Не проведён → Соответствует')).toBe(true)
    expect(texts.some(text => text === 'Зарегистрировано поступление. Статус: Поступила')).toBe(true)
    expect(texts.some(text => text.includes('Значение удалено или недоступно'))).toBe(true)
    expect(texts.some(text => text.includes('@directory:'))).toBe(false)
    expect(storedSample(legacy, registered.sample.id)?.events.some(event => event.text.includes('@directory:'))).toBe(true)
  })
})
