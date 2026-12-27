import { sampleProjection } from './projection'
import { validateSampleSchema } from '../../../entities/sample/model/sample-schema'
import { registryConfig } from './registry-settings'
import { registerConstructorSample } from './constructor-bridge'
import { constructorFillRequired, validateConstructorFillOrigin } from './constructor-fill'
import { effectiveGrants, grantAllows } from '../../../entities/access/model/grants'
import {
  ATTACHMENT_TYPES,
  MAX_ATTACHMENT_FILES,
  MAX_ATTACHMENT_TOTAL_BYTES,
  addSampleAttachments,
  batchSamples,
  changeControl,
  deleteSample,
  displayWell,
  findAvailableParent,
  inspectBatchFileSize,
  inspectManualSample,
  isCurrentSampleStage,
  isSampleType,
  isSampleInspection,
  kindForSampleType,
  linkSampleAttachment,
  parseSampleBatch,
  registerSamplesWithDocuments,
  sampleTypeOf,
  unlinkSampleAttachment,
  inheritedSampleOrigin,
  type AddSampleDocumentsInput,
  type AttachmentType,
  type ChangeSampleInspectionInput,
  type ChangeSamplePlaceInput,
  type ChangeSampleStatusInput,
  type RegisterSampleBatchInput,
  type RegisterSampleInput,
  type RegisterSubsampleInput,
  type Sample,
  type SampleAttachment,
  type SampleBatchResult,
  type SampleDocumentLinkInput,
  type SampleDocumentView,
  type SampleFieldDocumentsInput,
  type SampleInspection,
  type SampleOrganizationKind,
  type SampleStage,
  type UpdateSampleSchemaInput,
} from '../../../entities/sample'
import { principal, toSnapshot, type FlowResult } from '../auth/flow'
import type { MockOrganization, MockState, MockUser } from '../db/types'

/**
 * Registry access uses samples.read, samples.create and samples.update.
 * Read opens the list and the card. Create registers. Update covers every later change, including removal.
 * The check is the grant itself. A role display name is not an input.
 * Request grants do not open the registry. A grant on one organization does not open another.
 * corporate_superadmin is included only when the catalog grants that samples action
 * on the installation corporation.
 */

const DOMAIN_CODES: Record<string, { status: number; code: string }> = {
  required: { status: 400, code: 'invalid_sample' },
  'invalid-parent': { status: 400, code: 'invalid_parent' },
  'invalid-parent-type': { status: 400, code: 'invalid_parent' },
  'subsample-interval': { status: 400, code: 'invalid_interval' },
  note: { status: 400, code: 'note_required' },
  location: { status: 400, code: 'location_required' },
  receivedAt: { status: 400, code: 'received_at_required' },
  stage: { status: 400, code: 'invalid_stage' },
  duplicate: { status: 409, code: 'duplicate_sample' },
  'duplicate-id': { status: 409, code: 'duplicate_sample' },
  'duplicate-sample': { status: 409, code: 'duplicate_sample' },
  'has-children': { status: 409, code: 'has_children' },
  'counter-overflow': { status: 409, code: 'counter_overflow' },
  'organization-mismatch': { status: 400, code: 'organization_mismatch' },
  'missing-sample': { status: 404, code: 'not_found' },
  'missing-file': { status: 404, code: 'not_found' },
  'invalid-type': { status: 400, code: 'invalid_type' },
  'invalid-inspection': { status: 400, code: 'invalid_inspection' },
  'invalid-body': { status: 400, code: 'invalid_body' },
  'invalid-file': { status: 400, code: 'invalid_file' },
  'file-count': { status: 400, code: 'file_count' },
  'file-size': { status: 400, code: 'file_size' },
  'total-size': { status: 400, code: 'total_size' },
  'invalid-batch': { status: 400, code: 'invalid_batch' },
  'invalid-date': { status: 400, code: 'invalid_date' },
}

const ISSUE_CODES: Record<string, string> = {
  required: 'invalid_sample',
  invalid_type: 'invalid_type',
  note: 'note_required',
  'subsample-interval': 'invalid_interval',
}

function done(state: MockState, status: number, body: unknown): FlowResult {
  return { state, status, body }
}

function problem(state: MockState, status: number, code: string, extra?: Record<string, unknown>): FlowResult {
  return done(state, status, { code, ...extra })
}

function domainProblem(state: MockState, error: unknown): FlowResult {
  if (error instanceof Error) {
    const mapped = DOMAIN_CODES[error.message]
    if (mapped) return problem(state, mapped.status, mapped.code)
  }
  throw error
}

function organizationOf(state: MockState, organizationId: number): MockOrganization | null {
  if (!Number.isInteger(organizationId) || organizationId <= 0) return null
  return state.organizations.find((item) => item.id === organizationId && item.corporationId === state.corporation.id) ?? null
}

function allows(state: MockState, userId: number, organizationId: number, action: 'read' | 'create' | 'update'): boolean {
  if (!organizationOf(state, organizationId)) return false
  return grantAllows(effectiveGrants(toSnapshot(state), userId), 'samples', action, {
    organizationId,
    projectId: null,
  })
}

function personName(user: MockUser): string {
  return [user.surname, user.name, user.patronymic].filter((part) => part.trim()).join(' ')
}

function guard(
  state: MockState,
  token: string | null,
  organizationId: number,
  action: 'read' | 'create' | 'update',
): { ok: true; user: MockUser; organization: MockOrganization } | { ok: false; result: FlowResult } {
  const who = principal(state, token)
  if (!who.ok) return { ok: false, result: who.result }
  const organization = organizationOf(state, organizationId)
  if (!organization) return { ok: false, result: problem(state, 404, 'not_found') }
  if (!allows(state, who.user.id, organizationId, action)) return { ok: false, result: problem(state, 403, 'forbidden') }
  return { ok: true, user: who.user, organization }
}

function samplesOf(state: MockState): Sample[] {
  return state.samples ?? []
}

function attachmentsOf(state: MockState): SampleAttachment[] {
  return state.sampleAttachments ?? []
}

function ownedSample(state: MockState, organizationId: number, sampleId: string): Sample | undefined {
  return samplesOf(state).find((item) => item.id === sampleId && item.organizationId === organizationId)
}

function activeSample(state: MockState, organizationId: number, sampleId: string): Sample | undefined {
  const sample = ownedSample(state, organizationId, sampleId)
  return sample && !sample.deletedAt ? sample : undefined
}

function isCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

function optionalDate(value: string | undefined): 'ok' | 'invalid' {
  const text = value?.trim() ?? ''
  if (!text) return 'ok'
  return isCalendarDate(text) ? 'ok' : 'invalid'
}

function documentView(file: SampleAttachment): SampleDocumentView {
  return {
    ...(file.fieldId ? { fieldId: file.fieldId } : {}),
    id: file.id,
    organizationId: file.organizationId,
    sampleIds: [...file.sampleIds],
    type: file.type,
    filename: file.filename,
    mimeType: file.mimeType,
    size: file.size,
    documentNumber: file.documentNumber,
    documentDate: file.documentDate,
    uploadedAt: file.uploadedAt,
    uploadedBy: file.uploadedBy,
  }
}

/** Work on a candidate state; a failed upload/removal cannot partially save the sample. */
function applySchemaDocuments(state: MockState, organizationId: number, sampleId: string, actor: string, at: string, groups: SampleFieldDocumentsInput[] = [], removed: string[] = []): MockState {
  const files = groups.flatMap(group => group.files)
  if (files.length > MAX_ATTACHMENT_FILES) throw new Error('file-count')
  if (files.reduce((sum, file) => sum + file.bytes.byteLength, 0) > MAX_ATTACHMENT_TOTAL_BYTES) throw new Error('total-size')
  let next = { samples: samplesOf(state), attachments: attachmentsOf(state) }
  const changedFields = new Set<string>()
  for (const id of new Set(removed)) {
    const file = next.attachments.find(file => file.id === id && file.organizationId === organizationId && file.sampleIds.includes(sampleId))
    if (!file?.fieldId) throw new Error('missing-file')
    changedFields.add(file.fieldId)
    next = unlinkSampleAttachment(next, { organizationId, actor, at }, sampleId, id)
  }
  for (const group of groups) {
    if (!registryConfig(state, organizationId).fields.some(f => f.id === group.fieldId && f.type === 'document' && f.id !== 'photo') || !/^[\w:-]{1,200}$/.test(group.fieldId)) throw new Error('invalid-body')
    if (!group.files.length) continue
    const known = new Set(next.attachments.map(file => file.id))
    next = addSampleAttachments(next, { organizationId, actor, at }, [sampleId], 'Сопроводительный документ', '', '', group.files)
    next.attachments = next.attachments.map(file => known.has(file.id) ? file : { ...file, fieldId: group.fieldId })
    changedFields.add(group.fieldId)
  }
  if (changedFields.size) next.samples = next.samples.map(sample => sample.id !== sampleId ? sample : { ...sample, documentFieldValues: { ...sample.documentFieldValues, ...Object.fromEntries([...changedFields].map(fieldId => [fieldId, next.attachments.filter(file => file.organizationId === organizationId && file.fieldId === fieldId && file.sampleIds.includes(sampleId)).map(file => file.filename).join('; ')])) } })
  return { ...state, samples: next.samples, sampleAttachments: next.attachments }
}

function documentsFor(state: MockState, organizationId: number, sampleId: string): SampleDocumentView[] {
  return attachmentsOf(state)
    .filter((file) => file.organizationId === organizationId && file.sampleIds.includes(sampleId))
    .map(documentView)
}

function withSaved(
  state: MockState,
  saved: { records: Sample[]; counters: MockState['sampleCodeCounters']; attachments: SampleAttachment[] },
): MockState {
  return {
    ...state,
    samples: saved.records,
    sampleCodeCounters: saved.counters ?? {},
    sampleAttachments: saved.attachments,
  }
}

function registrationText(stage: SampleStage): string {
  return stage === 'Запланирован отбор'
    ? 'Запланирован отбор'
    : `Зарегистрировано поступление. Статус: ${stage}`
}

function parentChainCycles(records: readonly Sample[], parentId: string, childId: string, organizationId: number): boolean {
  const seen = new Set<string>([childId])
  let current: string | undefined = parentId
  while (current) {
    if (seen.has(current)) return true
    seen.add(current)
    current = records.find((item) => item.id === current && item.organizationId === organizationId)?.parentId
  }
  return false
}

function inheritedConflict(parent: Sample, input: RegisterSubsampleInput): boolean {
  const origin = inheritedSampleOrigin(parent)
  const expectedType = sampleTypeOf(parent)
  const givenType = input.sampleType?.trim() ?? ''
  if (givenType && givenType.toLocaleLowerCase('ru') !== expectedType.toLocaleLowerCase('ru')) return true
  const pairs: Array<[string, string]> = [
    [input.field?.trim() ?? '', origin.field],
    [displayWell(input.well ?? ''), displayWell(origin.well)],
    [input.formation?.trim() ?? '', origin.formation],
    [input.interval?.trim() ?? '', origin.interval],
    [input.collectedAt?.trim() ?? '', origin.collectedAt],
  ]
  return pairs.some(([given, expected]) => given !== '' && given.toLocaleLowerCase('ru') !== expected.trim().toLocaleLowerCase('ru'))
}

function stageOf(value: string | undefined): SampleStage | null {
  if (value == null || value === '') return 'Поступила'
  return isCurrentSampleStage(value) ? value : null
}

function inspectionOf(value: string | undefined): SampleInspection | null {
  if (value == null || value === '') return 'Не проведён'
  return isSampleInspection(value) ? value : null
}

function blankSample(
  organizationId: number,
  at: string,
  actor: string,
  stage: SampleStage,
  inspection: SampleInspection,
  fields: Pick<Sample, 'field' | 'well' | 'formation' | 'interval' | 'collectedAt' | 'receivedAt' | 'location' | 'material' | 'container' | 'quantity' | 'supplier' | 'document' | 'conditions'> & {
    sampleType?: Sample['sampleType']
    externalCode?: string
    parentId?: string
    subsampleInterval?: string
  },
): Sample {
  const sampleType = fields.sampleType
  return {
    id: crypto.randomUUID(),
    organizationId,
    code: '',
    ...(fields.externalCode?.trim() ? { externalCode: fields.externalCode.trim() } : {}),
    ...(fields.parentId ? { parentId: fields.parentId } : {}),
    kind: sampleType ? kindForSampleType(sampleType) : 'Флюид',
    material: fields.material,
    ...(sampleType ? { sampleType } : {}),
    field: fields.field,
    well: fields.well,
    formation: fields.formation,
    interval: fields.interval,
    ...(fields.subsampleInterval?.trim() ? { subsampleInterval: fields.subsampleInterval.trim() } : {}),
    collectedAt: fields.collectedAt,
    receivedAt: fields.receivedAt,
    container: fields.container,
    quantity: fields.quantity,
    supplier: fields.supplier,
    document: fields.document,
    conditions: fields.conditions,
    location: fields.location,
    inspection,
    inspectionNote: '',
    stage,
    events: [{ at, actor, text: registrationText(stage) }],
  }
}

function saveItems(state: MockState, organizationId: number, actor: string, at: string, items: Sample[], requiredFields?: string[]): FlowResult {
  try {
    const saved = registerSamplesWithDocuments(
      { samples: samplesOf(state), attachments: attachmentsOf(state) },
      state.sampleCodeCounters ?? {},
      { organizationId, actor, at },
      items,
      undefined,
      requiredFields,
    )
    const created = new Set(items.map((item) => item.id))
    const next = withSaved(state, saved)
    return done(next, 201, { samples: saved.records.filter((item) => created.has(item.id)) })
  } catch (error) {
    return domainProblem(state, error)
  }
}

export function listSamples(
  state: MockState,
  token: string | null,
  organizationId: number,
  options?: { includeDeleted?: boolean },
): FlowResult {
  const access = guard(state, token, organizationId, 'read')
  if (!access.ok) return access.result
  return done(state, 200, {
    samples: sampleProjection(state, token, organizationId, samplesOf(state).filter((item) => item.organizationId === organizationId && (options?.includeDeleted || !item.deletedAt))),
    organizationKind: access.organization.kind satisfies SampleOrganizationKind,
  })
}

export function readSample(state: MockState, token: string | null, organizationId: number, sampleId: string): FlowResult {
  const access = guard(state, token, organizationId, 'read')
  if (!access.ok) return access.result
  const sample = ownedSample(state, organizationId, sampleId)
  if (!sample) return problem(state, 404, 'not_found')
  return done(state, 200, { sample: sampleProjection(state, token, organizationId, [sample])[0] })
}

export function readSampleHistory(state: MockState, token: string | null, organizationId: number, sampleId: string): FlowResult {
  const opened = readSample(state, token, organizationId, sampleId)
  if (opened.status !== 200) return opened
  const sample = (opened.body as { sample: Sample }).sample
  return done(state, 200, { events: sample.events })
}

export function registerSample(state: MockState, token: string | null, input: RegisterSampleInput): FlowResult {
  const access = guard(state, token, input.organizationId, 'create')
  if (!access.ok) return access.result
  const stage = stageOf(input.stage)
  const inspection = inspectionOf(input.inspection)
  if (!stage) return problem(state, 400, 'invalid_stage')
  if (!inspection) return problem(state, 400, 'invalid_inspection')
  if (optionalDate(input.collectedAt) === 'invalid' || optionalDate(input.receivedAt) === 'invalid') {
    return problem(state, 400, 'invalid_date')
  }
  const manual = {
    sampleType: input.sampleType,
    field: input.field,
    well: input.well,
    stage,
    receivedAt: input.receivedAt ?? '',
    location: input.location ?? '',
    inspection,
    inspectionNote: input.inspectionNote,
  }
  const config = registryConfig(state, input.organizationId)
  const required = config.fields.filter(f => f.system && (f.requiredOverride ?? f.required) && f.type !== 'document' && !(stage === 'Запланирован отбор' && ['receivedAt','location'].includes(f.id))).map(f => f.id)
  const issues = inspectManualSample({ ...manual, sampleType: input.sampleType.trim(), field: input.field.trim(), well: input.well.trim() }, required)
  if (issues.length) return problem(state, 400, ISSUE_CODES[issues[0].code] ?? 'invalid_sample', { field: issues[0].field })
  const sampleType = input.sampleType.trim()
  if (sampleType && !isSampleType(sampleType)) return problem(state, 400, 'invalid_type')
  const at = new Date().toISOString()
  const actor = personName(access.user)
  const planned = stage === 'Запланирован отбор'
  const item = blankSample(input.organizationId, at, actor, stage, inspection, {
    sampleType: isSampleType(sampleType) ? sampleType : undefined,
    field: input.field.trim(),
    well: input.well.trim(),
    formation: input.formation?.trim() ?? '',
    interval: input.interval?.trim() ?? '',
    collectedAt: input.collectedAt?.trim() ?? '',
    receivedAt: planned ? '' : (input.receivedAt?.trim() ?? ''),
    location: input.location?.trim() ?? '',
    material: input.material?.trim() ?? '',
    container: input.container?.trim() ?? '',
    quantity: input.quantity?.trim() ?? '',
    supplier: input.supplier?.trim() ?? '',
    document: input.document?.trim() ?? '',
    conditions: input.conditions?.trim() ?? '',
    externalCode: input.externalCode,
  })
  item.customValues = cleanCustomValues(config, input.customValues)
  item.inspectionNote = input.inspectionNote?.trim() ?? ''
  if (input.photo !== undefined) {
    if (!validSamplePhoto(input.photo)) return problem(state, 400, 'invalid_sample', { field: 'photo' })
    item.photo = input.photo
    if (input.photo) item.events.push({ at, actor, text: 'Добавлено фото пробы' })
  }
  const fillError = validateConstructorFillOrigin(state, token, input.organizationId, input.constructorOrigin)
  if (fillError) return fillError
  if (constructorFillRequired(state, input.organizationId) && !input.constructorOrigin) {
    return problem(state, 400, 'invalid_parent', { field: 'field', detail: 'Заполните связанные записи конструктора БД.' })
  }
  let registrationState = state
  if (input.constructorOrigin) {
    const node = state.constructorNodes.find(node => node.organizationId === input.organizationId && node.templateKey === 'steel-node-7')
    const identifier = state.constructorFields.find(field => field.nodeId === node?.id && field.nameEn === 'Identifier')
    const floor = Math.max(0, ...state.constructorRecords.filter(record => record.nodeId === node?.id && record.organizationId === input.organizationId).map(record => Number(record.values.find(value => value.fieldId === identifier?.id)?.value) || 0))
    const year = String(new Date(at).getFullYear())
    registrationState = { ...state, sampleCodeCounters: { ...state.sampleCodeCounters, [year]: Math.max(state.sampleCodeCounters?.[year] ?? 0, floor) } }
  }
  const saved = saveItems(registrationState, input.organizationId, actor, at, [item], required)
  if (saved.status !== 201) return saved
  const sample = (saved.body as { samples: Sample[] }).samples[0]
  try {
    const linked = registerConstructorSample(saved.state, token, sample, input.constructorOrigin)
    if (linked.status !== 200) return { ...linked, state }
    const next = applySchemaDocuments(linked.state, input.organizationId, sample.id, actor, at, input.documentFields)
    const invalid = validateExtraFields(next, token, input.organizationId, sample.id)
    if (invalid) return problem(state, 400, 'invalid_sample', {field:invalid})
    return done(next, 201, { sample: sampleProjection(next, token, input.organizationId, [activeSample(next, input.organizationId, sample.id)!])[0], constructorRecordIds: (linked.body as { constructorRecordIds?: Record<string, number> }).constructorRecordIds })
  } catch (error) { return domainProblem(state, error) }
}

export function registerSubsample(state: MockState, token: string | null, input: RegisterSubsampleInput): FlowResult {
  const access = guard(state, token, input.organizationId, 'create')
  if (!access.ok) return access.result
  if (!input.parentId.trim()) return problem(state, 400, 'invalid_parent')
  const stage = stageOf(input.stage)
  const inspection = inspectionOf(input.inspection)
  if (!stage) return problem(state, 400, 'invalid_stage')
  if (!inspection) return problem(state, 400, 'invalid_inspection')
  if (optionalDate(input.collectedAt) === 'invalid' || optionalDate(input.receivedAt) === 'invalid') {
    return problem(state, 400, 'invalid_date')
  }
  const records = samplesOf(state)
  const parent = findAvailableParent(records, input.parentId, input.organizationId)
  if (!parent) return problem(state, 400, 'invalid_parent')
  const childId = crypto.randomUUID()
  if (parentChainCycles(records, parent.id, childId, input.organizationId)) return problem(state, 400, 'invalid_parent')
  if (inheritedConflict(parent, input)) return problem(state, 400, 'inherited_mismatch')
  const issues = inspectManualSample({
    sampleType: '',
    field: '',
    well: '',
    parentId: parent.id,
    stage,
    receivedAt: input.receivedAt ?? '',
    location: input.location ?? '',
    inspection,
    inspectionNote: input.inspectionNote,
    subsampleInterval: input.subsampleInterval,
  })
  if (issues.length) return problem(state, 400, ISSUE_CODES[issues[0].code] ?? 'invalid_sample', { field: issues[0].field })
  const at = new Date().toISOString()
  const actor = personName(access.user)
  const planned = stage === 'Запланирован отбор'
  const item = blankSample(input.organizationId, at, actor, stage, inspection, {
    parentId: parent.id,
    field: '',
    well: '',
    formation: '',
    interval: '',
    collectedAt: '',
    receivedAt: planned ? '' : (input.receivedAt?.trim() ?? ''),
    location: input.location?.trim() ?? '',
    material: input.material?.trim() ?? '',
    container: input.container?.trim() ?? '',
    quantity: input.quantity?.trim() ?? '',
    supplier: input.supplier?.trim() ?? '',
    document: input.document?.trim() ?? '',
    conditions: input.conditions?.trim() ?? '',
    externalCode: input.externalCode,
    subsampleInterval: input.subsampleInterval,
  })
  item.id = childId
  item.inspectionNote = input.inspectionNote?.trim() ?? ''
  const saved = saveItems(state, input.organizationId, actor, at, [item])
  if (saved.status !== 201) return saved
  const sample = (saved.body as { samples: Sample[] }).samples[0]
  return done(saved.state, 201, { sample })
}

function batchProblem(state: MockState, parsed: SampleBatchResult): FlowResult | null {
  if (parsed.error) return problem(state, 400, 'invalid_batch', { detail: parsed.error })
  if (parsed.rows.some((row) => row.errors.length > 0)) {
    return problem(state, 400, 'invalid_batch', {
      rows: parsed.rows.map((row) => ({ line: row.line, errors: [...row.errors] })),
    })
  }
  return null
}

export function registerSampleBatch(state: MockState, token: string | null, input: RegisterSampleBatchInput): FlowResult {
  const access = guard(state, token, input.organizationId, 'create')
  if (!access.ok) return access.result
  if (typeof input.csv !== 'string') return problem(state, 400, 'invalid_body')
  if (inspectBatchFileSize(new TextEncoder().encode(input.csv).byteLength) !== 'ok') return problem(state, 400, 'file_size')
  const samples = samplesOf(state)
  const first = parseSampleBatch(input.csv, samples, input.organizationId)
  const firstProblem = batchProblem(state, first)
  if (firstProblem) return firstProblem
  const again = parseSampleBatch(input.csv, samples, input.organizationId)
  const againProblem = batchProblem(state, again)
  if (againProblem) return againProblem
  const at = new Date().toISOString()
  const actor = personName(access.user)
  try {
    const items = batchSamples(again.rows, input.organizationId, at, actor, samples)
    return saveItems(state, input.organizationId, actor, at, items)
  } catch (error) {
    return domainProblem(state, error)
  }
}

function applyControl(
  state: MockState,
  token: string | null,
  organizationId: number,
  sampleId: string,
  run: (sample: Sample, at: string, actor: string) => Sample[],
): FlowResult {
  const access = guard(state, token, organizationId, 'update')
  if (!access.ok) return access.result
  const current = activeSample(state, organizationId, sampleId)
  if (!current) return problem(state, 404, 'not_found')
  const at = new Date().toISOString()
  const actor = personName(access.user)
  try {
    const samples = run(current, at, actor)
    const sample = samples.find((item) => item.id === sampleId && item.organizationId === organizationId)
    if (!sample) return problem(state, 404, 'not_found')
    return done({ ...state, samples }, 200, { sample })
  } catch (error) {
    return domainProblem(state, error)
  }
}

function validateExtraFields(state: MockState, token: string | null, org: number, sampleId: string) {
  const sample = activeSample(state, org, sampleId)!
  const projected = sampleProjection(state, token, org, [sample])[0]
  const config = registryConfig(state, org)
  const values = {...projected.customValues, ...projected.documentFieldValues, stage: projected.stage ?? '', inspection:projected.inspection}
  const fields = config.fields.filter(f => (!f.system || f.id === 'sampleDocuments') && !f.archived)
  return Object.keys(validateSampleSchema({...config,fields}, values))[0]
}
function cleanCustomValues(config: ReturnType<typeof registryConfig>, input?: Record<string,string>) {
  return Object.fromEntries(config.fields.filter(f => !f.system && !f.archived && f.type !== 'document' && f.source !== 'constructor' && typeof input?.[f.id] === 'string').map(f => [f.id, input![f.id].slice(0,5000)]))
}

function validSamplePhoto(value: unknown): value is string {
  return typeof value === 'string' && (value === '' || value.length <= 14 * 1024 * 1024 && /^data:image\/(?:png|jpeg|gif|webp);base64,[a-z0-9+/=\r\n]+$/i.test(value))
}

export function updateSampleSchema(state: MockState, token: string | null, input: UpdateSampleSchemaInput): FlowResult {
  const access = guard(state, token, input.organizationId, 'update')
  if (!access.ok) return access.result
  const current = activeSample(state, input.organizationId, input.sampleId)
  if (!current) return problem(state, 404, 'not_found')
  if (input.photo !== undefined && !validSamplePhoto(input.photo) || input.previousPhoto !== undefined && !validSamplePhoto(input.previousPhoto)) return problem(state, 400, 'invalid_sample', { field: 'photo' })
  const previousPhoto = current.photo ?? ''
  const photoChanged = input.photo !== undefined && input.photo !== previousPhoto
  const photoWrite = input.photo !== undefined && input.photo !== (current.photo ?? '')
  const allowed = ['sampleType', 'material', 'field', 'well', 'formation', 'interval', 'collectedAt', 'receivedAt', 'stage', 'inspection', 'inspectionNote', 'location', 'supplier', 'container', 'quantity', 'externalCode', 'conditions', 'document', 'subsampleInterval']
  if (Object.keys(input.values).some(key => !allowed.includes(key))) return problem(state, 400, 'invalid_body')
  const patch = Object.fromEntries(Object.entries(input.values).map(([key, value]) => [key, value.trim()]))
  const config = registryConfig(state, input.organizationId)
  const customValues = {...current.customValues, ...cleanCustomValues(config, input.customValues)}
  const customChanged = JSON.stringify(customValues) !== JSON.stringify(current.customValues ?? {})
  const merged = { ...current, ...patch, customValues, ...(input.photo !== undefined ? { photo: input.photo } : {}) }
  if (merged.sampleType && !isSampleType(merged.sampleType)) return problem(state, 400, 'invalid_type')
  if (merged.stage !== current.stage && !isCurrentSampleStage(merged.stage ?? '')) return problem(state, 400, 'invalid_stage')
  if (!isSampleInspection(merged.inspection)) return problem(state, 400, 'invalid_inspection')
  if (optionalDate(merged.receivedAt) === 'invalid' || optionalDate(merged.collectedAt) === 'invalid') return problem(state, 400, 'invalid_date')
  for (const key of config.fields.filter(f => f.system && (f.requiredOverride ?? f.required) && f.type !== 'document' && !(merged.stage === 'Запланирован отбор' && ['receivedAt','location'].includes(f.id))).map(f => f.id)) {
    if (allowed.includes(key) && !String(merged[key as keyof Sample] ?? '').trim()) return problem(state, 400, 'invalid_sample', { field: key })
  }
  if (['С ограничениями', 'Не соответствует'].includes(merged.inspection) && !merged.inspectionNote.trim()) return problem(state, 400, 'note_required', { field: 'inspectionNote' })
  if (current.constructorBinding && Object.keys(patch).some(key => ['sampleType','field','well','formation','interval','collectedAt','material'].includes(key) && patch[key] !== current[key as keyof Sample])) return problem(state, 400, 'inherited_mismatch')
  if (current.parentId) {
    const parent = activeSample(state, input.organizationId, current.parentId)
    if (parent && inheritedConflict(parent, { organizationId: input.organizationId, parentId: parent.id, ...patch })) return problem(state, 400, 'inherited_mismatch')
  }
  const changed = Object.keys(patch).filter(key => String(current[key as keyof Sample] ?? '') !== String(merged[key as keyof Sample] ?? ''))
  if (!changed.length && !photoChanged && !photoWrite && !customChanged && !input.documentFields?.some(group => group.files.length) && !input.removeDocumentIds?.length) return done(state, 200, { sample: current })
  const at = new Date().toISOString()
  const labels: Record<string, string> = { sampleType: 'Тип пробы', material: 'Материал', field: 'Место отбора', well: 'Объект отбора', formation: 'Материал / марка', interval: 'Интервал / размер', collectedAt: 'Дата отбора', receivedAt: 'Дата поступления', stage: 'Статус пробы', inspection: 'Входной контроль', inspectionNote: 'Замечание', location: 'Местонахождение', supplier: 'Передающая сторона', container: 'Тара и её номер', quantity: 'Количество / объём', externalCode: 'Исходная маркировка', conditions: 'Условия отбора', document: 'Примечание', subsampleInterval: 'Интервал подпробы' }
  const sample = { ...merged, ...(merged.sampleType ? { kind: kindForSampleType(merged.sampleType) } : {}), events: [...current.events, ...(customChanged ? [{at, actor: personName(access.user), text: 'Изменены дополнительные поля'}] : []), ...(photoChanged ? [{ at, actor: personName(access.user), text: input.photo ? previousPhoto ? 'Заменено фото пробы' : 'Добавлено фото пробы' : 'Удалено фото пробы' }] : []), ...changed.map(key => ({ at, actor: personName(access.user), text: `${labels[key]}: ${current[key as keyof Sample] || 'не указано'} → ${merged[key as keyof Sample] || 'не указано'}` }))] }
  try {
    const next = applySchemaDocuments({ ...state, samples: samplesOf(state).map(item => item.id === sample.id ? sample : item) }, input.organizationId, sample.id, personName(access.user), at, input.documentFields, input.removeDocumentIds)
    const invalid = validateExtraFields(next, token, input.organizationId, sample.id)
    if (invalid) return problem(state, 400, 'invalid_sample', {field:invalid})
    return done(next, 200, { sample: sampleProjection(next, token, input.organizationId, [activeSample(next, input.organizationId, sample.id)!])[0] })
  } catch (error) { return domainProblem(state, error) }
}

export function changeSampleStatus(state: MockState, token: string | null, input: ChangeSampleStatusInput): FlowResult {
  return applyControl(state, token, input.organizationId, input.sampleId, (sample, at, actor) => {
    if (!isCurrentSampleStage(input.stage)) throw new Error('stage')
    if (optionalDate(input.receivedAt) === 'invalid') throw new Error('invalid-date')
    return changeControl(
      samplesOf(state),
      sample.id,
      input.organizationId,
      sample.inspection,
      sample.inspectionNote,
      input.location ?? sample.location,
      at,
      { stage: input.stage, actor, receivedAt: input.receivedAt ?? sample.receivedAt },
    )
  })
}

export function changeSampleInspection(state: MockState, token: string | null, input: ChangeSampleInspectionInput): FlowResult {
  return applyControl(state, token, input.organizationId, input.sampleId, (sample, at, actor) => {
    if (!isSampleInspection(input.inspection)) throw new Error('invalid-inspection')
    if (typeof input.inspectionNote !== 'string') throw new Error('invalid-body')
    return changeControl(
      samplesOf(state),
      sample.id,
      input.organizationId,
      input.inspection,
      input.inspectionNote,
      sample.location,
      at,
      { actor, receivedAt: sample.receivedAt },
    )
  })
}

export function changeSamplePlace(state: MockState, token: string | null, input: ChangeSamplePlaceInput): FlowResult {
  return applyControl(state, token, input.organizationId, input.sampleId, (sample, at, actor) => {
    if (typeof input.location !== 'string' || typeof input.receivedAt !== 'string') throw new Error('invalid-body')
    if (optionalDate(input.receivedAt) === 'invalid') throw new Error('invalid-date')
    return changeControl(
      samplesOf(state),
      sample.id,
      input.organizationId,
      sample.inspection,
      sample.inspectionNote,
      input.location,
      at,
      { actor, receivedAt: input.receivedAt },
    )
  })
}

export function deleteSampleRecord(state: MockState, token: string | null, organizationId: number, sampleId: string): FlowResult {
  const access = guard(state, token, organizationId, 'update')
  if (!access.ok) return access.result
  if (!activeSample(state, organizationId, sampleId)) return problem(state, 404, 'not_found')
  const at = new Date().toISOString()
  const actor = personName(access.user)
  try {
    const samples = deleteSample(samplesOf(state), sampleId, organizationId, at, actor)
    const sample = samples.find((item) => item.id === sampleId)
    return done({ ...state, samples }, 200, { sample })
  } catch (error) {
    return domainProblem(state, error)
  }
}

export function listSampleDocuments(state: MockState, token: string | null, organizationId: number, sampleId: string): FlowResult {
  const opened = readSample(state, token, organizationId, sampleId)
  if (opened.status !== 200) return opened
  return done(state, 200, { documents: documentsFor(state, organizationId, sampleId) })
}

function isAttachmentType(value: string): value is AttachmentType {
  return (ATTACHMENT_TYPES as readonly string[]).includes(value)
}

export function addSampleDocuments(state: MockState, token: string | null, input: AddSampleDocumentsInput): FlowResult {
  const access = guard(state, token, input.organizationId, 'update')
  if (!access.ok) return access.result
  if (!isAttachmentType(input.type)) return problem(state, 400, 'invalid_type')
  if (input.documentDate && optionalDate(input.documentDate) === 'invalid') return problem(state, 400, 'invalid_date')
  const ids = [...new Set(input.sampleIds.map((id) => id.trim()).filter(Boolean))]
  if (!ids.length) return problem(state, 400, 'invalid_sample')
  const at = new Date().toISOString()
  const actor = personName(access.user)
  try {
    const saved = addSampleAttachments(
      { samples: samplesOf(state), attachments: attachmentsOf(state) },
      { organizationId: input.organizationId, actor, at },
      ids,
      input.type,
      input.documentNumber ?? '',
      input.documentDate ?? '',
      input.files,
    )
    const known = new Set(attachmentsOf(state).map((file) => file.id))
    const added = saved.attachments.filter((file) => !known.has(file.id))
    return done(
      { ...state, samples: saved.samples, sampleAttachments: saved.attachments },
      201,
      { documents: added.map(documentView) },
    )
  } catch (error) {
    return domainProblem(state, error)
  }
}

export function linkSampleDocument(state: MockState, token: string | null, input: SampleDocumentLinkInput): FlowResult {
  const access = guard(state, token, input.organizationId, 'update')
  if (!access.ok) return access.result
  const at = new Date().toISOString()
  const actor = personName(access.user)
  try {
    const saved = linkSampleAttachment(
      { samples: samplesOf(state), attachments: attachmentsOf(state) },
      { organizationId: input.organizationId, actor, at },
      input.sampleId,
      input.fileId,
    )
    return done(
      { ...state, samples: saved.samples, sampleAttachments: saved.attachments },
      200,
      { documents: documentsFor({ ...state, sampleAttachments: saved.attachments }, input.organizationId, input.sampleId) },
    )
  } catch (error) {
    return domainProblem(state, error)
  }
}

export function unlinkSampleDocument(state: MockState, token: string | null, input: SampleDocumentLinkInput): FlowResult {
  const access = guard(state, token, input.organizationId, 'update')
  if (!access.ok) return access.result
  const at = new Date().toISOString()
  const actor = personName(access.user)
  try {
    const saved = unlinkSampleAttachment(
      { samples: samplesOf(state), attachments: attachmentsOf(state) },
      { organizationId: input.organizationId, actor, at },
      input.sampleId,
      input.fileId,
    )
    return done(
      { ...state, samples: saved.samples, sampleAttachments: saved.attachments },
      200,
      { documents: documentsFor({ ...state, sampleAttachments: saved.attachments }, input.organizationId, input.sampleId) },
    )
  } catch (error) {
    return domainProblem(state, error)
  }
}

export function readSampleDocumentContent(
  state: MockState,
  token: string | null,
  organizationId: number,
  sampleId: string,
  fileId: string,
): FlowResult & { bytes?: Uint8Array; mimeType?: string } {
  const opened = readSample(state, token, organizationId, sampleId)
  if (opened.status !== 200) return opened
  const file = attachmentsOf(state).find((item) =>
    item.id === fileId && item.organizationId === organizationId && item.sampleIds.includes(sampleId))
  if (!file) return problem(state, 404, 'not_found')
  return { state, status: 200, body: null, bytes: file.bytes, mimeType: file.mimeType }
}
