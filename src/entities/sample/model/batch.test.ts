import { describe, expect, it } from 'vitest'
import {
  MAX_BATCH_BYTES,
  SAMPLE_BATCH_COLUMNS,
  applySampleBatchDirectoryChoices,
  batchSamples,
  countKnownMarkings,
  inspectBatchFileSize,
  parseSampleBatch,
  parseSampleBatchCsv,
  sampleBatchCsvFromPreview,
  sampleBatchTemplateCsv,
} from './batch'
import { defaultSampleRegistryConfig } from './registry-config'
import { makeSample } from './fixture'

function line(code: string, overrides: Record<string, string> = {}) {
  const fields: Record<string, string> = {
    code,
    kind: 'Вода',
    material: 'Пластовая вода',
    field: 'Северное',
    well: '001',
    receivedAt: '11.11.2026',
    location: 'Склад',
    ...overrides,
  }
  return SAMPLE_BATCH_COLUMNS.map(([key]) => fields[key] ?? '').join(';')
}

const csv = (...lines: string[]) => sampleBatchTemplateCsv() + lines.join('\r\n')

describe('sample CSV batch', () => {
  it('accepts rows, keeps the marking and normalizes the receipt date', () => {
    const result = parseSampleBatch(csv(...Array.from({ length: 100 }, (_, index) => line(`Ф-${index + 1}`))), [], 101)
    expect(result.error).toBeUndefined()
    expect(result.rows).toHaveLength(100)
    expect(result.rows.every((row) => !row.errors.length)).toBe(true)
    const items = batchSamples(result.rows, 101, '2026-11-11T12:00:00Z')
    expect(items[0]).toMatchObject({
      code: '',
      externalCode: 'Ф-1',
      well: '001',
      receivedAt: '2026-11-11',
      sampleType: 'Вода',
      kind: 'Флюид',
      inspection: 'Не проведён',
      organizationId: 101,
    })
    expect(items.every((item) => item.code === '')).toBe(true)
  })

  it('handles quoted delimiters and a line break inside a cell', () => {
    const result = parseSampleBatch(csv(line('NEW', { conditions: '"Газ; режим ""А""\nпроверить"' })), [], 101)
    expect(result.rows[0].fields.conditions).toBe('Газ; режим "А"\nпроверить')
    expect(result.rows[0].errors).toEqual([])
  })

  it('keeps the receipt details from the file', () => {
    const details = { container: 'Контейнер 5', quantity: '5 л', supplier: 'Передающая сторона', document: 'Акт № 12', conditions: 'Условия отбора' }
    const result = parseSampleBatch(csv(line('SOURCE', details)), [], 101)
    expect(batchSamples(result.rows, 101, '2026-11-12T12:00:00Z')[0]).toMatchObject(details)
  })

  it('reports a bad date and an empty place, and still allows a repeated marking', () => {
    const existing = [makeSample({ externalCode: 'К-26-001' })]
    const result = parseSampleBatch(csv(line('К-26-001'), line('NEW', { receivedAt: '31.02.2026', location: '' }), line('new')), existing, 101)
    expect(result.rows.map((row) => row.line)).toEqual([2, 3, 4])
    expect(result.rows[0].errors).toEqual([])
    expect(result.rows[1].errors.join(' ')).toContain('Дата поступления')
    expect(result.rows[1].errors.join(' ')).toContain('Местонахождение')
    expect(result.rows[2].errors).toEqual([])
    expect(() => batchSamples(result.rows, 101, '')).toThrow('invalid-batch')
    expect(countKnownMarkings(result.rows, [makeSample({ externalCode: ' к-26-001 ' })], 101)).toBe(1)
    expect(countKnownMarkings(result.rows, [makeSample({ externalCode: ' к-26-001 ' })], 102)).toBe(0)
  })

  it('accepts previous headings and treats an old id column as the original marking', () => {
    const oldHeader = sampleBatchTemplateCsv()
      .replace('Исходная маркировка;', 'Лабораторный шифр;')
      .replace('Тип пробы;Уточнение типа', 'Тип пробы;Материал')
      .replace('Интервал отбора, м', 'Интервал или глубина, м')
    const result = parseSampleBatch(oldHeader + line('OLD', { kind: 'Флюид', material: 'Пластовая вода' }), [], 101)
    expect(result.rows[0].errors).toEqual([])
    expect(batchSamples(result.rows, 101, '')[0]).toMatchObject({
      externalCode: 'OLD',
      code: '',
      kind: 'Флюид',
      sampleType: 'Вода',
      material: 'Пластовая вода',
    })
    const previousHeader = sampleBatchTemplateCsv().replace('Исходная маркировка;', 'ID;')
    expect(batchSamples(parseSampleBatch(previousHeader + line('OLD-2'), [], 101).rows, 101, '')[0].externalCode).toBe('OLD-2')
    const olderLabel = sampleBatchTemplateCsv().replace('Исходная маркировка;', 'ID заказчика / исходная маркировка;')
    expect(batchSamples(parseSampleBatch(olderLabel + line('OLD-3'), [], 101).rows, 101, '')[0].externalCode).toBe('OLD-3')
    const previousTypes = sampleBatchTemplateCsv().replace('Тип пробы;Уточнение типа', 'Вид пробы;Уточнение вида')
    expect(batchSamples(parseSampleBatch(previousTypes + line('OLD-4'), [], 101).rows, 101, '')[0]).toMatchObject({
      externalCode: 'OLD-4',
      sampleType: 'Вода',
    })
  })

  it('allows an empty marking and rejects two marking columns', () => {
    expect(parseSampleBatch(csv(line('')), [], 101).rows[0].errors).toEqual([])
    const noMarking = sampleBatchTemplateCsv().replace('Исходная маркировка;', '') + line('').slice(1)
    expect(parseSampleBatch(noMarking, [], 101).rows[0].errors).toEqual([])
    expect(parseSampleBatch(sampleBatchTemplateCsv().replace('Тип пробы;', 'ID;Тип пробы;') + line('A'), [], 101).error).toContain('только один')
  })

  it('rejects an exact repeat and accepts the same marking with different registration data', () => {
    const original = parseSampleBatch(csv(line('ABC')), [], 101)
    const existing = batchSamples(original.rows, 101, '2026-11-12T12:00:00Z')
    const repeat = parseSampleBatch(csv(line('ABC')), existing, 101)
    expect(repeat.rows[0].errors.join(' ')).toContain('уже есть')
    const repeatedRows = parseSampleBatch(csv(line('ABC'), line('ABC')), [], 101)
    expect(repeatedRows.rows[0].errors).toEqual([])
    expect(repeatedRows.rows[1].errors.join(' ')).toContain('повторяется')
    expect(parseSampleBatch(csv(line('ABC', { container: 'Другая тара' })), existing, 101).rows[0].errors).toEqual([])
  })

  it('rejects a malformed file, a batch over the row limit, and a file over 2 MB', () => {
    expect(parseSampleBatch('wrong;header\na;b', [], 101).error).toContain('Заголовки')
    expect(parseSampleBatch(csv(line('new', { conditions: '"незакрыто' })), [], 101).error).toContain('кавычки')
    expect(parseSampleBatch(csv(...Array.from({ length: 1001 }, (_, index) => line(`R-${index}`))), [], 101).error).toContain('1000')
    expect(inspectBatchFileSize(MAX_BATCH_BYTES)).toBe('ok')
    expect(inspectBatchFileSize(MAX_BATCH_BYTES + 1)).toBe('file-size')
  })

  it('rejects a disposed parent stored as a directory role and an ambiguous type label', () => {
    const disposed = makeSample({ code: 'PRB-2026-000099', stage: 'Утилизирована' })
    expect(parseSampleBatch(csv(line('SUB', { parentCode: disposed.code, kind: '', field: '', well: '' })), [disposed], 101).rows[0].errors.join(' ')).toContain('Родительская проба')
    const config = {
      fields: [{ id: 'sampleType', label: 'Тип пробы', type: 'select' as const, section: 'origin', source: 'directory' as const, directoryId: 'dir:101:sample-types', visible: true, filterable: true, sortable: true, required: true }],
      stages: [],
    }
    const ambiguous = parseSampleBatch(csv(line('AMB', { kind: 'Вода' })), [], 101, {
      config,
      directories: { 'dir:101:sample-types': [{ id: 'a', label: 'Вода' }, { id: 'b', label: 'Вода' }] },
    })
    expect(ambiguous.rows[0].errors.join(' ')).toContain('неоднозначна')
    const chosen = parseSampleBatch(csv(line('AMB', { kind: '@directory:b' })), [], 101, {
      config,
      directories: { 'dir:101:sample-types': [{ id: 'a', label: 'Вода' }, { id: 'b', label: 'Вода' }] },
    })
    expect(chosen.rows[0].errors).toEqual([])
    expect(chosen.rows[0].fields.kind).toBe('@directory:b')
  })

  it('BUG-02 BUG-06: keeps old headings, fluid clarification and preview values through submit mapping', () => {
    const oldHeader = sampleBatchTemplateCsv()
      .replace('Исходная маркировка;', 'Лабораторный шифр;')
      .replace('Тип пробы;Уточнение типа', 'Тип пробы;Материал')
      .replace('Интервал отбора, м', 'Интервал или глубина, м')
    const csvText = oldHeader + line('OLD-KEEP', { kind: 'Флюид', material: 'Пластовая вода', interval: '10-12' })
    const parsed = parseSampleBatch(csvText, [], 101, {
      config: {
        ...defaultSampleRegistryConfig(),
        fields: defaultSampleRegistryConfig().fields.map((field) => field.id === 'sampleType' ? { ...field, directoryId: 'dir:101:sample-types' } : field),
      },
      directories: { 'dir:101:sample-types': [{ id: 'water', label: 'Вода' }] },
    })
    expect(parsed.rows[0].errors).toEqual([])
    expect(parsed.rows[0].fields.code).toBe('OLD-KEEP')
    expect(parsed.rows[0].fields.interval).toBe('10-12')
    expect(parsed.rows[0].fields.kind).toBe('@directory:water')
    expect(parsed.rows[0].fields.material).toBe('Пластовая вода')
    const inputRows = parseSampleBatchCsv(csvText)
    const submitted = sampleBatchCsvFromPreview(inputRows[0].cells, parsed.rows, defaultSampleRegistryConfig())
    const again = parseSampleBatch(submitted, [], 101)
    expect(again.rows[0].fields.code).toBe('OLD-KEEP')
    expect(again.rows[0].fields.interval).toBe('10-12')
    expect(again.rows[0].fields.material).toBe('Пластовая вода')
    const chosen = applySampleBatchDirectoryChoices(inputRows, { 2: { kind: '@directory:water' } }, defaultSampleRegistryConfig())
    expect(chosen[1].cells[inputRows[0].cells.indexOf('Тип пробы')]).toBe('@directory:water')
  })

  it('BUG-03: planned receipt skips location and receipt date, including a custom status role', () => {
    const config = defaultSampleRegistryConfig()
    const planned = parseSampleBatch(
      `${sampleBatchTemplateCsv(['Статус пробы'])}${line('PLAN', { receivedAt: '', location: '' })};Запланирован отбор`,
      [],
      101,
      { config, directories: { [config.fields.find((field) => field.id === 'stage')!.directoryId ?? '']: [] } },
    )
    expect(planned.rows[0].errors).toEqual([])
    const custom = parseSampleBatch(
      `${sampleBatchTemplateCsv(['Статус пробы'])}${line('PLAN-2', { receivedAt: '', location: '' })};Ожидает выезда`,
      [],
      101,
      {
        config: { ...config, fields: config.fields.map((field) => field.id === 'stage' ? { ...field, directoryId: 'dir:101:sample-stages' } : field) },
        directories: { 'dir:101:sample-stages': [{ id: 'wait', label: 'Ожидает выезда', role: 'Запланирован отбор' }] },
      },
    )
    expect(custom.rows[0].errors).toEqual([])
    expect(custom.rows[0].fields.stage).toBe('@directory:wait')
  })

  it('BUG-04: keeps the inspection note and requires it for a negative conclusion', () => {
    const config = defaultSampleRegistryConfig()
    const missing = parseSampleBatch(
      `${sampleBatchTemplateCsv(['Входной контроль', 'Замечание входного контроля'])}${line('NOTE')};Не соответствует;`,
      [],
      101,
      { config },
    )
    expect(missing.rows[0].errors.join(' ')).toContain('Замечание')
    const saved = parseSampleBatch(
      `${sampleBatchTemplateCsv(['Входной контроль', 'Замечание входного контроля'])}${line('NOTE-2')};Не соответствует;Скол тары`,
      [],
      101,
      { config },
    )
    expect(saved.rows[0].errors).toEqual([])
    expect(saved.rows[0].fields.inspectionNote).toBe('Скол тары')
    expect(batchSamples(saved.rows, 101, '')[0].inspectionNote).toBe('Скол тары')
  })

  it('does not submit inherited origin snapshots for subsample rows', () => {
    const parent = makeSample({ field: 'Трубное производство', well: '1 — Корень-А' })
    const parsed = parseSampleBatch(csv(line('SUB-ORIGIN', { parentCode: parent.code, kind: '', field: '', well: '' })), [parent], 101)
    expect(parsed.rows[0].errors).toEqual([])
    expect(parsed.rows[0].fields.field).toBe('Трубное производство')
    const submitted = sampleBatchCsvFromPreview(parseSampleBatchCsv(csv(line('SUB-ORIGIN', { parentCode: parent.code, kind: '', field: '', well: '' })))[0].cells, parsed.rows)
    const again = parseSampleBatch(submitted, [parent], 101)
    expect(again.rows[0].errors).toEqual([])
    expect(submitted).not.toContain('Трубное производство')
    expect(submitted).not.toContain('1 — Корень-А')
  })

  it('BUG-07: inherits an archived parent type and rejects a new archived choice', () => {
    const parent = makeSample({ sampleType: '@directory:archived-water', kind: 'Флюид', material: 'Пластовая вода' })
    const config = {
      ...defaultSampleRegistryConfig(),
      fields: defaultSampleRegistryConfig().fields.map((field) => field.id === 'sampleType' ? { ...field, directoryId: 'dir:101:sample-types' } : field),
    }
    const directories = { 'dir:101:sample-types': [{ id: 'archived-water', label: 'Вода', archived: true }, { id: 'oil', label: 'Нефть' }] }
    const inherited = parseSampleBatch(csv(line('SUB', { parentCode: parent.code, kind: '', field: '', well: '' })), [parent], 101, { config, directories })
    expect(inherited.rows[0].errors).toEqual([])
    expect(inherited.rows[0].fields.kind).toBe('@directory:archived-water')
    const same = parseSampleBatch(csv(line('SUB-2', { parentCode: parent.code, kind: '@directory:archived-water', field: '', well: '' })), [parent], 101, { config, directories })
    expect(same.rows[0].errors).toEqual([])
    const fresh = parseSampleBatch(csv(line('NEW', { kind: '@directory:archived-water' })), [], 101, { config, directories })
    expect(fresh.rows[0].errors.join(' ')).toContain('архивная')
  })

  it('resolves connected list values of descriptive system fields', () => {
    const config = {
      ...defaultSampleRegistryConfig(),
      fields: defaultSampleRegistryConfig().fields.map((field) => field.id === 'supplier' ? { ...field, type: 'select' as const, directoryId: 'dir:101:suppliers' } : field),
    }
    const parsed = parseSampleBatch(csv(line('SUP', { supplier: 'Подрядчик' })), [], 101, {
      config,
      directories: { 'dir:101:suppliers': [{ id: 'sup-1', label: 'Подрядчик' }] },
    })
    expect(parsed.rows[0].errors).toEqual([])
    expect(parsed.rows[0].fields.supplier).toBe('@directory:sup-1')
  })
})
