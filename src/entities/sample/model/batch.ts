import type { SampleType } from './catalog'
import { parseDirectoryRecordRef, starterSampleInspectionRole, starterSampleStageRole } from './catalog'
import { findRegistrationDuplicates } from './duplicates'
import { displayWell, inheritedSampleOrigin, sampleStageIsDisposed, sampleTypeOf } from './origin'
import { isActiveSampleField } from './section-schema'
import { schemaFieldRequired } from './sample-schema'
import type { SampleRegistryConfig, SampleRegistryField } from './registry-config'
import type { Sample, SampleKind } from './types'

/** CSV parsing stays here. XLSX is read with exceljs on the workbook stage and then validated as rows. */
export const MAX_BATCH_BYTES = 2 * 1024 * 1024
export const MAX_BATCH_ROWS = 1000

export const SAMPLE_BATCH_COLUMNS = [
  ['code', 'Исходная маркировка'],
  ['kind', 'Тип пробы'],
  ['material', 'Уточнение типа'],
  ['field', 'Месторождение / участок'],
  ['well', 'Скважина'],
  ['formation', 'Пласт'],
  ['interval', 'Интервал отбора, м'],
  ['collectedAt', 'Дата отбора'],
  ['receivedAt', 'Дата поступления'],
  ['container', 'Тара и её номер'],
  ['quantity', 'Количество / объём'],
  ['supplier', 'Передающая сторона'],
  ['document', 'Сопроводительный документ'],
  ['location', 'Местонахождение'],
  ['conditions', 'Условия отбора и примечания'],
  ['parentCode', 'ID родительской пробы'],
  ['subsampleInterval', 'Интервал подпробы, м'],
] as const

type ColumnKey = (typeof SAMPLE_BATCH_COLUMNS)[number][0]
type BatchFields = Record<ColumnKey, string> & Record<string, string>

export type SampleBatchDirectoryRecord = {
  id: string
  label: string
  archived?: boolean
  role?: string
}

export type SampleBatchContext = {
  config?: SampleRegistryConfig
  directories?: Record<string, readonly SampleBatchDirectoryRecord[]>
}

export type SampleBatchRow = {
  line: number
  fields: BatchFields
  errors: string[]
}

export type SampleBatchResult = {
  rows: SampleBatchRow[]
  error?: string
}

export type SampleBatchInputRow = {
  cells: string[]
  line: number
  errors?: string[]
}

export type SampleBatchColumnMap = {
  header: string[]
  indexOf: (key: string) => number
  keyOfHeader: (label: string) => string | undefined
}

const SYSTEM_COLUMN_IDS = new Set<string>(SAMPLE_BATCH_COLUMNS.map(([key]) => key === 'kind' ? 'sampleType' : key === 'code' ? 'externalCode' : key))
const SKIP_IMPORT_FIELDS = new Set(['code', 'photo', 'sampleDocuments'])
const COLUMN_ALIASES: Record<ColumnKey, readonly string[]> = {
  code: ['Исходная маркировка', 'ID заказчика / исходная маркировка', 'ID', 'Лабораторный шифр'],
  kind: ['Тип пробы', 'Вид пробы'],
  material: ['Уточнение типа', 'Материал', 'Уточнение вида'],
  field: ['Месторождение / участок'],
  well: ['Скважина'],
  formation: ['Пласт'],
  interval: ['Интервал отбора, м', 'Интервал или глубина, м'],
  collectedAt: ['Дата отбора'],
  receivedAt: ['Дата поступления'],
  container: ['Тара и её номер'],
  quantity: ['Количество / объём'],
  supplier: ['Передающая сторона'],
  document: ['Сопроводительный документ'],
  location: ['Местонахождение'],
  conditions: ['Условия отбора и примечания'],
  parentCode: ['ID родительской пробы'],
  subsampleInterval: ['Интервал подпробы, м'],
}

export function inspectBatchFileSize(size: number): 'ok' | 'file-size' {
  return size > MAX_BATCH_BYTES ? 'file-size' : 'ok'
}

/** Same original marking in this organization. A warning, not by itself an exact duplicate. */
export function countKnownMarkings(rows: readonly SampleBatchRow[], current: readonly Sample[], organizationId: number): number {
  const normalize = (value: string) => value.trim().toLocaleLowerCase('ru')
  const known = new Set(
    current
      .filter((item) => item.organizationId === organizationId && !item.deletedAt && item.externalCode?.trim())
      .map((item) => normalize(item.externalCode!)),
  )
  return rows.filter((row) => row.fields.code.trim() && known.has(normalize(row.fields.code))).length
}

function isRootConstructorFillField(field: SampleRegistryField): boolean {
  return Boolean(field.constructorRead && field.constructorFill !== false && !field.archived && field.constructorRead.steps.length === 0)
}

export function sampleBatchImportFields(config?: SampleRegistryConfig): SampleRegistryField[] {
  if (!config) return []
  return config.fields.filter((field) => {
    if (!isActiveSampleField(field) || field.constructorFieldId || field.type === 'document') return false
    if (field.constructorRead) return isRootConstructorFillField(field) && !SYSTEM_COLUMN_IDS.has(field.id)
    if (SKIP_IMPORT_FIELDS.has(field.id) || SYSTEM_COLUMN_IDS.has(field.id)) return false
    return true
  })
}

export function sampleBatchDirectoryFields(config?: SampleRegistryConfig): Array<{ key: string; label: string; directoryId: string }> {
  if (!config) return []
  const extras = sampleBatchImportFields(config)
  const columns = SAMPLE_BATCH_COLUMNS.flatMap(([key]) => {
    const field = fieldByColumn(config, key)
    return field?.directoryId ? [{ key, label: field.label, directoryId: field.directoryId }] : []
  })
  return [
    ...columns,
    ...extras.filter((field) => field.directoryId).map((field) => ({ key: field.id, label: field.label, directoryId: field.directoryId! })),
  ]
}

function sameBatchSampleType(given: string, expected: string, expectedLabel?: string): boolean {
  if (given === expected) return true
  if (given.toLocaleLowerCase('ru') === expected.toLocaleLowerCase('ru')) return true
  if (expectedLabel && given.toLocaleLowerCase('ru') === expectedLabel.toLocaleLowerCase('ru')) return true
  const givenId = parseDirectoryRecordRef(given)
  const expectedId = parseDirectoryRecordRef(expected)
  if (givenId && expectedId) return givenId === expectedId
  return given.startsWith('@directory:') !== expected.startsWith('@directory:')
}

export function parseSampleBatchCsv(text: string): SampleBatchInputRow[] {
  const input = text.replace(/^\uFEFF/, '')
  const firstLine = input.split(/\r?\n/, 1)[0] ?? ''
  const separator = firstLine.includes(';') ? ';' : ','
  const rows: SampleBatchInputRow[] = []
  let cells: string[] = []
  let value = ''
  let quoted = false
  let closed = false
  let line = 1
  let start = 1
  for (let index = 0; index < input.length; index += 1) {
    const char = input[index]
    if (quoted) {
      if (char === '"' && input[index + 1] === '"') {
        value += '"'
        index += 1
      } else if (char === '"') {
        quoted = false
        closed = true
      } else {
        value += char
        if (char === '\n') line += 1
      }
      continue
    }
    if (char === '"') {
      if (value.trim() || closed) throw new Error('Некорректные кавычки в CSV-файле.')
      value = ''
      quoted = true
      continue
    }
    if (char === separator) {
      cells.push(value.trim())
      value = ''
      closed = false
      continue
    }
    if (char === '\n' || char === '\r') {
      if (char === '\r' && input[index + 1] === '\n') index += 1
      cells.push(value.trim())
      rows.push({ cells, line: start })
      cells = []
      value = ''
      closed = false
      line += 1
      start = line
      continue
    }
    if (closed && !/\s/.test(char)) throw new Error('Некорректные символы после кавычек в CSV-файле.')
    if (!closed) value += char
  }
  if (quoted) throw new Error('Не закрыты кавычки в CSV-файле.')
  if (value || cells.length) {
    cells.push(value.trim())
    rows.push({ cells, line: start })
  }
  return rows
}

function dateValue(raw: string): string | null {
  if (!raw) return ''
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(raw)
  const ru = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(raw)
  if (!iso && !ru) return null
  const year = Number(iso ? iso[1] : ru![3])
  const month = Number(iso ? iso[2] : ru![2])
  const day = Number(iso ? iso[3] : ru![1])
  const date = new Date(Date.UTC(year, month - 1, day))
  if (year < 1900 || date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function columnLabel(key: ColumnKey): string {
  return SAMPLE_BATCH_COLUMNS.find(([column]) => column === key)?.[1] ?? key
}

function registryFieldId(key: string): string {
  return key === 'kind' ? 'sampleType' : key === 'code' ? 'externalCode' : key
}

function batchFieldKey(fieldId: string): string {
  return fieldId === 'sampleType' ? 'kind' : fieldId === 'externalCode' ? 'code' : fieldId
}

function directoryRecords(context: SampleBatchContext | undefined, directoryId: string | undefined): readonly SampleBatchDirectoryRecord[] | undefined {
  if (!directoryId || !context?.directories) return undefined
  return context.directories[directoryId]
}

function findDirectoryRecord(raw: string, records: readonly SampleBatchDirectoryRecord[] | undefined): SampleBatchDirectoryRecord | undefined {
  const value = raw.trim()
  if (!value || !records) return undefined
  const recordId = parseDirectoryRecordRef(value) ?? (records.some((item) => item.id === value) ? value : undefined)
  if (recordId) return records.find((item) => item.id === recordId)
  const matches = records.filter((item) => item.label.toLocaleLowerCase('ru') === value.toLocaleLowerCase('ru'))
  return matches.length === 1 ? matches[0] : undefined
}

function resolveDirectoryValue(
  raw: string,
  records: readonly SampleBatchDirectoryRecord[] | undefined,
  label: string,
  allowedArchivedId?: string,
): { value: string } | { error: string } {
  const value = raw.trim()
  if (!value) return { value: '' }
  if (!records) return { value }
  const recordId = parseDirectoryRecordRef(value) ?? (records.some((item) => item.id === value) ? value : undefined)
  if (recordId) {
    const entry = records.find((item) => item.id === recordId)
    if (!entry) return { error: `${label}: запись справочника недоступна` }
    if (entry.archived && entry.id !== allowedArchivedId) return { error: `${label}: архивная запись справочника недоступна для новой регистрации` }
    return { value: `@directory:${entry.id}` }
  }
  const matches = records.filter((item) => item.label.toLocaleLowerCase('ru') === value.toLocaleLowerCase('ru'))
  if (matches.length > 1) return { error: `${label}: подпись неоднозначна, укажите ID записи справочника` }
  if (matches.length === 1) {
    if (matches[0].archived && matches[0].id !== allowedArchivedId) return { error: `${label}: архивная запись справочника недоступна для новой регистрации` }
    return { value: `@directory:${matches[0].id}` }
  }
  return { error: `${label}: значение отсутствует в справочнике организации` }
}

function fieldByColumn(config: SampleRegistryConfig | undefined, key: string): SampleRegistryField | undefined {
  if (!config) return undefined
  return config.fields.find((field) => field.id === registryFieldId(key))
}

function headerLabelsFor(key: string, config?: SampleRegistryConfig): string[] {
  const labels = new Set<string>()
  if ((SAMPLE_BATCH_COLUMNS as readonly (readonly [string, string])[]).some(([column]) => column === key)) {
    for (const alias of COLUMN_ALIASES[key as ColumnKey]) labels.add(alias)
  }
  const field = fieldByColumn(config, key) ?? config?.fields.find((item) => item.id === key)
  if (field?.label) labels.add(field.label)
  labels.add(key)
  labels.add(registryFieldId(key))
  return [...labels]
}

export function sampleBatchColumnMap(header: readonly string[], config?: SampleRegistryConfig): SampleBatchColumnMap {
  const keys = [
    ...SAMPLE_BATCH_COLUMNS.map(([key]) => key),
    ...sampleBatchImportFields(config).map((field) => field.id),
  ]
  const indexByKey = new Map<string, number>()
  const keyByHeader = new Map<string, string>()
  for (const key of keys) {
    const labels = headerLabelsFor(key, config)
    const index = header.findIndex((item) => labels.includes(item))
    if (index >= 0) {
      indexByKey.set(key, index)
      if (!keyByHeader.has(header[index])) keyByHeader.set(header[index], key)
    }
    for (const label of labels) {
      if (header.includes(label) && !keyByHeader.has(label)) keyByHeader.set(label, key)
    }
  }
  return {
    header: [...header],
    indexOf: (key) => indexByKey.get(key) ?? -1,
    keyOfHeader: (label) => keyByHeader.get(label),
  }
}

export function sampleBatchCsvHasParentCodes(text: string, config?: SampleRegistryConfig): boolean {
  const rows = parseSampleBatchCsv(text)
  if (!rows.length) return false
  const map = sampleBatchColumnMap(rows[0].cells, config)
  const index = map.indexOf('parentCode')
  if (index < 0) return false
  return rows.slice(1).some((row) => (row.cells[index] ?? '').trim())
}

function batchRole(
  raw: string,
  records: readonly SampleBatchDirectoryRecord[] | undefined,
  starter: (value?: string) => string | undefined,
): string {
  const value = raw.trim()
  if (!value) return ''
  return findDirectoryRecord(value, records)?.role || starter(value) || value
}

function requiredImportKeys(
  config: SampleRegistryConfig | undefined,
  legacy: boolean,
  parent: boolean,
  stage: string,
  inspection: string,
): string[] {
  if (!config) {
    const planned = (starterSampleStageRole(stage) ?? stage) === 'Запланирован отбор'
    if (parent) return planned ? [] : ['receivedAt', 'location']
    const keys = legacy ? ['material', 'field', 'well', 'receivedAt', 'location'] : ['field', 'well', 'receivedAt', 'location']
    return planned ? keys.filter((key) => key !== 'receivedAt' && key !== 'location') : keys
  }
  return config.fields
    .filter((field) => schemaFieldRequired(field, { stage, inspection }))
    .filter((field) => !(parent && ['sampleType', 'field', 'well', 'formation', 'interval', 'collectedAt'].includes(field.id)))
    .filter((field) => !field.constructorRead || isRootConstructorFillField(field))
    .map((field) => batchFieldKey(field.id))
}

function inferFluidType(kind: string, material: string): string {
  if (kind !== 'Флюид') return kind
  const inferred = sampleTypeOf({ kind: 'Флюид', material })
  return inferred === 'Не указан' ? kind : inferred
}

export function parseSampleBatch(text: string, current: readonly Sample[], organizationId: number, context?: SampleBatchContext): SampleBatchResult {
  let data: SampleBatchInputRow[]
  try {
    data = parseSampleBatchCsv(text)
  } catch (error) {
    return { rows: [], error: error instanceof Error ? error.message : 'Не удалось прочитать файл.' }
  }
  return validateSampleBatchRows(data, current, organizationId, context)
}

export function validateSampleBatchRows(data: readonly SampleBatchInputRow[], current: readonly Sample[], organizationId: number, context?: SampleBatchContext): SampleBatchResult {
  if (!data.length) return { rows: [], error: 'Файл пуст.' }
  const header = data[0].cells
  const columns = sampleBatchColumnMap(header, context?.config)
  const legacy = header.includes('Тип пробы') && header.includes('Материал') && !header.includes('Уточнение типа') && !header.includes('Уточнение вида')
  const markingHeaders = COLUMN_ALIASES.code.filter((label) => header.includes(label))
  if (markingHeaders.length > 1) return { rows: [], error: 'Укажите только один столбец исходной маркировки.' }
  const extraFields = sampleBatchImportFields(context?.config)
  const missing = SAMPLE_BATCH_COLUMNS
    .filter(([key]) => key !== 'code' && key !== 'parentCode' && key !== 'subsampleInterval' && columns.indexOf(key) < 0)
    .map(([, label]) => label)
  if (missing.length || new Set(header).size !== header.length) {
    const detail = missing.length ? `: отсутствуют ${missing.join(', ')}` : ': есть повторяющиеся столбцы'
    return { rows: [], error: `Заголовки не совпадают с шаблоном${detail}.` }
  }
  const inputRows = data.slice(1).filter((row) => row.cells.some(Boolean) || row.errors?.length)
  if (!inputRows.length) return { rows: [], error: 'В файле нет строк с пробами.' }
  if (inputRows.length > MAX_BATCH_ROWS) return { rows: [], error: 'За один раз можно загрузить не более 1000 проб.' }
  const typeField = fieldByColumn(context?.config, 'kind')
  const stageField = fieldByColumn(context?.config, 'stage')
  const inspectionField = fieldByColumn(context?.config, 'inspection')
  const rows = inputRows.map((row) => {
    const fields = Object.fromEntries(SAMPLE_BATCH_COLUMNS.map(([key]) => {
      const index = columns.indexOf(key)
      return [key, index >= 0 ? (row.cells[index] ?? '') : '']
    })) as BatchFields
    for (const field of extraFields) {
      const index = columns.indexOf(field.id)
      fields[field.id] = index >= 0 ? (row.cells[index] ?? '') : (fields[field.id] ?? '')
    }
    const errors = [...(row.errors ?? [])]
    if (row.cells.length > header.length) errors.push('Лишние значения в строке')
    const parent = fields.parentCode
      ? current.find((item) => item.organizationId === organizationId && !item.deletedAt && !sampleStageIsDisposed(item.stage) && item.code.toLocaleLowerCase('ru') === fields.parentCode.trim().toLocaleLowerCase('ru'))
      : undefined
    if (fields.subsampleInterval && !fields.parentCode) errors.push('Интервал подпробы указывается только для подпробы')
    for (const key of ['collectedAt', 'receivedAt'] as const) {
      const normalized = dateValue(fields[key])
      if (normalized === null) errors.push(`${key === 'collectedAt' ? 'Дата отбора' : 'Дата поступления'}: укажите ДД.ММ.ГГГГ или ГГГГ-ММ-ДД`)
      else fields[key] = normalized
    }
    const parentType = parent ? sampleTypeOf(parent) : ''
    const parentTypeId = parseDirectoryRecordRef(parentType) ?? (parentType.startsWith('@directory:') ? parentType.slice('@directory:'.length) : undefined)
    if (fields.kind) fields.kind = inferFluidType(fields.kind, fields.material)
    if (fields.kind) {
      const resolved = resolveDirectoryValue(fields.kind, directoryRecords(context, typeField?.directoryId), 'Тип пробы', parent ? parentTypeId : undefined)
      if ('error' in resolved) errors.push(resolved.error)
      else fields.kind = resolved.value || fields.kind
    }
    for (const key of SAMPLE_BATCH_COLUMNS.map(([column]) => column)) {
      if (key === 'kind' || key === 'collectedAt' || key === 'receivedAt' || key === 'parentCode' || key === 'code') continue
      const field = fieldByColumn(context?.config, key)
      if (!field?.directoryId || !fields[key]) continue
      const resolved = resolveDirectoryValue(fields[key], directoryRecords(context, field.directoryId), field.label)
      if ('error' in resolved) errors.push(resolved.error)
      else fields[key] = resolved.value
    }
    for (const key of ['stage', 'inspection'] as const) {
      const field = fieldByColumn(context?.config, key)
      if (!fields[key] || !field?.directoryId) continue
      const resolved = resolveDirectoryValue(fields[key], directoryRecords(context, field.directoryId), field.label)
      if ('error' in resolved) errors.push(resolved.error)
      else fields[key] = resolved.value
    }
    for (const field of extraFields) {
      if (field.type === 'date' && fields[field.id]) {
        const normalized = dateValue(fields[field.id])
        if (normalized === null) errors.push(`${field.label}: укажите ДД.ММ.ГГГГ или ГГГГ-ММ-ДД`)
        else fields[field.id] = normalized
      }
      if (field.directoryId && fields[field.id]) {
        const resolved = resolveDirectoryValue(fields[field.id], directoryRecords(context, field.directoryId), field.label)
        if ('error' in resolved) errors.push(resolved.error)
        else fields[field.id] = resolved.value
      }
    }
    if (parent) {
      const origin = inheritedSampleOrigin(parent)
      for (const key of ['field', 'well', 'formation', 'interval', 'collectedAt'] as const) {
        const given = key === 'well' ? displayWell(fields[key]) : fields[key].trim()
        const expected = key === 'well' ? displayWell(origin[key]) : origin[key].trim()
        if (given && given.toLocaleLowerCase('ru') !== expected.toLocaleLowerCase('ru')) {
          errors.push(`${columnLabel(key)}: значение подпробы должно совпадать с родительской пробой; оставьте поле пустым`)
        }
        fields[key] = origin[key]
      }
    }
    const stageRole = batchRole(fields.stage || 'Поступила', directoryRecords(context, stageField?.directoryId), starterSampleStageRole) || 'Поступила'
    const inspectionRole = batchRole(fields.inspection || 'Не проведён', directoryRecords(context, inspectionField?.directoryId), starterSampleInspectionRole) || 'Не проведён'
    const requiredKeys = requiredImportKeys(context?.config, legacy, Boolean(parent), stageRole, inspectionRole)
    for (const key of requiredKeys) {
      if (key === 'kind' && parent) continue
      if (!fields[key]) errors.push(`Не заполнено: ${key === 'kind' ? 'Тип пробы' : (fieldByColumn(context?.config, key)?.label ?? extraFields.find((field) => field.id === key)?.label ?? columnLabel(key as ColumnKey))}`)
    }
    if (!context?.config) {
      for (const key of (legacy ? ['material', 'field', 'well', 'receivedAt', 'location'] : ['field', 'well', 'receivedAt', 'location']) as ColumnKey[]) {
        if (stageRole === 'Запланирован отбор' && (key === 'receivedAt' || key === 'location')) continue
        if (!fields[key] && !errors.some((item) => item.includes(columnLabel(key)))) errors.push(`Не заполнено: ${columnLabel(key)}`)
      }
    }
    if (!fields.kind && !parent && !errors.some((item) => item.includes('Тип пробы'))) errors.push('Не заполнено: Тип пробы')
    if (parent && sampleTypeOf(parent) === 'Не указан') errors.push('Тип родительской пробы не указан')
    const parentLabel = parent && typeField?.directoryId
      ? directoryRecords(context, typeField.directoryId)?.find((item) => item.id === (parseDirectoryRecordRef(parentType) ?? parentType))?.label
      : undefined
    if (parent && fields.kind && !sameBatchSampleType(fields.kind, parentType, parentLabel)) errors.push('Тип подпробы должен совпадать с типом родительской пробы; оставьте поле пустым')
    if (parent && sampleTypeOf(parent) !== 'Не указан' && !fields.kind) fields.kind = sampleTypeOf(parent)
    if (fields.kind && fields.kind === 'Флюид') {
      errors.push('Тип пробы: выберите значение из списка в шаблоне')
    }
    if (fields.parentCode && !parent) errors.push('Родительская проба не найдена в реестре или недоступна')
    return { line: row.line, fields, errors }
  })
  const valid = rows.filter((row) => !row.errors.length)
  const items = batchSamples(valid, organizationId, '', undefined, current)
  for (const index of findRegistrationDuplicates(items, current, organizationId)) {
    valid[index].errors.push('Такая проба с той же исходной маркировкой и данными уже есть в реестре или повторяется в файле')
  }
  return { rows }
}

export function applySampleBatchDirectoryChoices(
  inputRows: readonly SampleBatchInputRow[],
  choices: Record<number, Record<string, string>>,
  config?: SampleRegistryConfig,
): SampleBatchInputRow[] {
  const header = inputRows[0]?.cells ?? []
  const columns = sampleBatchColumnMap(header, config)
  return inputRows.map((row, index) => {
    if (index === 0) return row
    const selected = choices[row.line]
    if (!selected) return row
    const cells = [...row.cells]
    for (const [key, value] of Object.entries(selected)) {
      const column = columns.indexOf(key)
      if (column >= 0) cells[column] = value
    }
    return { ...row, cells }
  })
}

export function sampleBatchCsvFromPreview(
  header: readonly string[],
  rows: readonly SampleBatchRow[],
  config?: SampleRegistryConfig,
): string {
  const columns = sampleBatchColumnMap(header, config)
  const escape = (value: string) => `"${value.replaceAll('"', '""')}"`
  const inheritedOrigin = new Set(['kind', 'field', 'well', 'formation', 'interval', 'collectedAt'])
  const lines = [header, ...rows.map((row) => header.map((label) => {
    const key = columns.keyOfHeader(label)
    if (!key) return ''
    if (row.fields.parentCode.trim() && inheritedOrigin.has(key)) return ''
    return row.fields[key] ?? ''
  }))]
  return `\uFEFF${lines.map((line) => line.map(escape).join(';')).join('\r\n')}`
}

export function batchSamples(
  rows: readonly SampleBatchRow[],
  organizationId: number,
  at: string,
  actor?: string,
  current: readonly Sample[] = [],
): Sample[] {
  if (rows.some((row) => row.errors.length)) throw new Error('invalid-batch')
  return rows.map(({ fields }) => {
    const parent = fields.parentCode
      ? current.find((item) => item.organizationId === organizationId && !item.deletedAt && item.code.toLocaleLowerCase('ru') === fields.parentCode.trim().toLocaleLowerCase('ru'))
      : undefined
    if (fields.parentCode && !parent) throw new Error('invalid-parent')
    const directoryType = parseDirectoryRecordRef(fields.kind)
    const kind: SampleKind = parent?.kind ?? (fields.kind === 'Керн' || directoryType?.endsWith('sample-type-core') ? 'Керн' : 'Флюид')
    const material = fields.material || fields.kind || (parent ? sampleTypeOf(parent) : '')
    const type: SampleType | 'Не указан' = parent
      ? sampleTypeOf(parent)
      : directoryType
        ? fields.kind
        : fields.kind === 'Флюид'
          ? sampleTypeOf({ kind, material })
          : fields.kind as SampleType
    const origin = parent ? inheritedSampleOrigin(parent) : undefined
    return {
      id: crypto.randomUUID(),
      organizationId,
      code: '',
      externalCode: fields.code.trim() || undefined,
      ...(parent ? { parentId: parent.id } : {}),
      kind,
      material,
      ...(type !== 'Не указан' ? { sampleType: type } : {}),
      field: origin?.field ?? fields.field,
      well: origin?.well ?? fields.well,
      formation: origin?.formation ?? fields.formation,
      interval: origin?.interval ?? fields.interval,
      ...(fields.subsampleInterval ? { subsampleInterval: fields.subsampleInterval } : {}),
      collectedAt: origin?.collectedAt ?? fields.collectedAt,
      receivedAt: fields.receivedAt,
      container: fields.container,
      quantity: fields.quantity,
      supplier: fields.supplier,
      document: fields.document,
      conditions: fields.conditions,
      location: fields.location,
      inspection: (fields.inspection || 'Не проведён') as Sample['inspection'],
      inspectionNote: fields.inspectionNote ?? '',
      stage: (fields.stage || 'Поступила') as Sample['stage'],
      events: [{ at, actor: actor?.trim() || undefined, text: 'Зарегистрировано поступление. Статус: Поступила' }],
    }
  })
}

export function sampleBatchTemplateCsv(extraLabels: readonly string[] = []): string {
  return `\uFEFF${[...SAMPLE_BATCH_COLUMNS.map(([, label]) => label), ...extraLabels].join(';')}\r\n`
}

export function sampleBatchTemplateRows(extraLabels: readonly string[] = []): string[][] {
  return [[...SAMPLE_BATCH_COLUMNS.map(([, label]) => label), ...extraLabels]]
}
