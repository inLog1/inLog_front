import { departmentPlacement, type OrgStructureConfig } from './org-structure'

/**
 * CSV/JSON import of a whole department tree.
 * File identifiers link parents inside the file. They are not stored as department ids.
 * The caller writes every row in one step, or writes nothing.
 * An organization that already has an active department is refused by the handler (`structure_exists`).
 */

export type OrgImportIssue = { code: string; row?: number; detail?: string }

export type OrgImportRow = {
  externalId: string
  name: string
  code: string
  kindId: string | null
  kindLabel: string | null
  parentExternalId: string | null
  parentName: string | null
  depth: number
  attributes: Record<string, string>
}

export type OrgImportPlan = { errors: OrgImportIssue[]; rows: OrgImportRow[] }

const ALIASES = {
  name: ['название', 'наименование', 'name', 'title'],
  id: ['идентификатор', 'id', 'externalid', 'external_id', 'ссылка'],
  parent: ['родитель', 'parent', 'parentid', 'parent_id', 'родительid'],
  code: ['код', 'code'],
  kind: ['вид', 'тип', 'kind', 'type'],
  organization: ['организация', 'organization', 'organizationid', 'organization_id'],
}

function issue(code: string, row?: number, detail?: string): OrgImportIssue {
  return { code, ...(row != null ? { row } : {}), ...(detail ? { detail } : {}) }
}

function columnOf(columns: readonly string[], aliases: readonly string[]): string {
  return columns.find((column) => aliases.includes(column.trim().toLocaleLowerCase('ru'))) ?? ''
}

function parseCsv(text: string): { columns: string[]; rows: Record<string, string>[] } | OrgImportIssue {
  const table: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const headerLine = text.split(/\r?\n/, 1)[0] ?? ''
  const delimiter = headerLine.includes(';') ? ';' : ','
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          cell += '"'
          index += 1
        } else quoted = false
      } else cell += char ?? ''
      continue
    }
    if (char === '"') {
      if (cell.trim()) return issue('csv_quotes')
      quoted = true
      continue
    }
    if (char === delimiter) {
      row.push(cell)
      cell = ''
      continue
    }
    if (char === '\n' || char === '\r') {
      if (char === '\r' && text[index + 1] === '\n') index += 1
      row.push(cell)
      table.push(row)
      row = []
      cell = ''
      continue
    }
    cell += char ?? ''
  }
  if (quoted) return issue('csv_quotes')
  if (cell.length > 0 || row.length > 0) {
    row.push(cell)
    table.push(row)
  }
  const columns = (table.shift() ?? []).map((item) => item.trim())
  const rows = table
    .filter((line) => line.some((item) => item.trim()))
    .map((line, index) => {
      if (line.length !== columns.length) return issue('csv_width', index + 1)
      return Object.fromEntries(columns.map((column, columnIndex) => [column, line[columnIndex] ?? '']))
    })
  const broken = rows.find((item): item is OrgImportIssue => 'code' in item)
  if (broken) return broken
  return { columns, rows: rows as Record<string, string>[] }
}

function parseJson(text: string): { columns: string[]; rows: Record<string, string>[] } | OrgImportIssue {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return issue('invalid_json')
  }
  if (!Array.isArray(parsed) || parsed.length === 0 || parsed.some((item) => !item || typeof item !== 'object' || Array.isArray(item))) {
    return issue('bad_json_shape')
  }
  const columns = [...new Set(parsed.flatMap((item) => Object.keys(item as object)))]
  const rows: Record<string, string>[] = []
  for (const item of parsed) {
    const source = item as Record<string, unknown>
    const row: Record<string, string> = {}
    for (const column of columns) {
      const value = source[column]
      if (value == null) {
        row[column] = ''
        continue
      }
      if (typeof value === 'number') {
        if (!Number.isFinite(value) || (Number.isInteger(value) && !Number.isSafeInteger(value))) return issue('unsafe_integer')
        row[column] = String(value)
        continue
      }
      if (typeof value === 'boolean') {
        row[column] = value ? 'true' : 'false'
        continue
      }
      if (typeof value !== 'string') return issue('json_value')
      row[column] = value
    }
    rows.push(row)
  }
  return { columns, rows }
}

function readTable(fileName: string, text: string): { columns: string[]; rows: Record<string, string>[] } | OrgImportIssue {
  const source = text.replace(/^\uFEFF/, '')
  if (!source.trim()) return issue('empty_file')
  if (/\.json$/i.test(fileName)) return parseJson(source)
  if (/\.csv$/i.test(fileName)) return parseCsv(source)
  return issue('invalid_format')
}

export function prepareOrgImport(
  config: OrgStructureConfig,
  organizationId: number,
  fileName: string,
  text: string,
): OrgImportPlan {
  if (text.length > 2 * 1024 * 1024) return { errors: [issue('file_size')], rows: [] }
  const table = readTable(fileName, text)
  if ('code' in table) return { errors: [table], rows: [] }
  const { columns, rows } = table
  if (columns.length === 0 || columns.some((column) => !column) || new Set(columns).size !== columns.length) {
    return { errors: [issue('columns')], rows: [] }
  }
  if (rows.length === 0 || rows.length > 1000) return { errors: [issue('row_limit')], rows: [] }
  const nameColumn = columnOf(columns, ALIASES.name)
  const idColumn = columnOf(columns, ALIASES.id)
  const parentColumn = columnOf(columns, ALIASES.parent)
  const codeColumn = columnOf(columns, ALIASES.code)
  const kindColumn = columnOf(columns, ALIASES.kind)
  const organizationColumn = columnOf(columns, ALIASES.organization)
  if (!nameColumn || !idColumn) return { errors: [issue('map_required')], rows: [] }

  const errors: OrgImportIssue[] = []
  const byExternal = new Map<string, { index: number; name: string; code: string; parent: string; kindId: string | null; kindLabel: string | null; attributes: Record<string, string> }>()
  rows.forEach((row, index) => {
    const rowNumber = index + 1
    const externalId = row[idColumn]?.trim() ?? ''
    const name = row[nameColumn]?.trim() ?? ''
    const code = codeColumn ? (row[codeColumn]?.trim() ?? '') : ''
    const parent = parentColumn ? (row[parentColumn]?.trim() ?? '') : ''
    const kindText = kindColumn ? (row[kindColumn]?.trim() ?? '') : ''
    const organizationText = organizationColumn ? (row[organizationColumn]?.trim() ?? '') : ''
    if (!externalId || externalId.length > 200 || !name || name.length > 200 || code.length > 80) {
      errors.push(issue('row_fields', rowNumber))
    }
    if (organizationText && organizationText !== String(organizationId)) errors.push(issue('foreign_organization', rowNumber, organizationText))
    if (externalId && byExternal.has(externalId)) errors.push(issue('duplicate_id', rowNumber, externalId))
    let kindId: string | null = null
    let kindLabel: string | null = null
    if (kindText) {
      const byId = config.nodeTypes.filter((type) => type.id === kindText || type.key === kindText)
      const byLabel = config.nodeTypes.filter((type) => type.label.trim().toLocaleLowerCase('ru') === kindText.toLocaleLowerCase('ru'))
      const matches = byId.length > 0 ? byId : byLabel
      if (matches.length !== 1) errors.push(issue(matches.length > 1 ? 'ambiguous_kind' : 'unknown_kind', rowNumber, kindText))
      kindId = matches[0]?.id ?? null
      kindLabel = matches[0]?.label ?? null
    }
    const attributes: Record<string, string> = {}
    if (kindId) {
      const fields = config.fields.filter((field) => field.typeId === kindId && !field.archived)
      for (const field of fields) {
        const column = columns.find((item) => item.trim().toLocaleLowerCase('ru') === field.label.trim().toLocaleLowerCase('ru'))
        const value = column ? (row[column]?.trim() ?? '') : ''
        if (value.length > 300) errors.push(issue('attribute_value', rowNumber, field.label))
        if (field.required && field.visible && !value) errors.push(issue('required_attribute', rowNumber, field.label))
        if (column) attributes[field.id] = value
      }
    }
    if (externalId) byExternal.set(externalId, { index, name, code, parent, kindId, kindLabel, attributes })
  })
  if (errors.length > 0) return { errors, rows: [] }

  const roots = [...byExternal.entries()].filter(([, row]) => !row.parent)
  if (roots.length !== 1) return { errors: [issue('root_count')], rows: [] }
  for (const [externalId, row] of byExternal) {
    if (!row.parent) continue
    if (row.parent === externalId) errors.push(issue('self_parent', row.index + 1))
    else if (!byExternal.has(row.parent)) errors.push(issue('missing_parent', row.index + 1, row.parent))
  }
  if (errors.length > 0) return { errors, rows: [] }

  const rootId = roots[0]?.[0] ?? ''
  const ordered: OrgImportRow[] = []
  const seen = new Set<string>()
  const visit = (externalId: string, parentExternalId: string | null, depth: number) => {
    if (seen.has(externalId)) {
      errors.push(issue('cycle'))
      return
    }
    seen.add(externalId)
    const row = byExternal.get(externalId)
    if (!row) return
    ordered.push({
      externalId,
      name: row.name,
      code: row.code,
      kindId: row.kindId,
      kindLabel: row.kindLabel,
      parentExternalId,
      parentName: parentExternalId ? byExternal.get(parentExternalId)?.name ?? null : null,
      depth,
      attributes: row.attributes,
    })
    for (const [childId, child] of byExternal) {
      if (child.parent === externalId) visit(childId, externalId, depth + 1)
    }
  }
  visit(rootId, null, 0)
  if (errors.length > 0 || seen.size !== byExternal.size) {
    return { errors: errors.length > 0 ? errors : [issue('cycle')], rows: [] }
  }

  const planned = ordered.map((row) => ({
    id: `import:${row.externalId}`,
    organizationId,
    parentId: row.parentExternalId ? `import:${row.parentExternalId}` : null,
    kindId: row.kindId,
    archived: false,
  }))
  for (const row of ordered) {
    const id = `import:${row.externalId}`
    const parentId = row.parentExternalId ? `import:${row.parentExternalId}` : null
    const placement = departmentPlacement(config, planned, organizationId, id, parentId, row.kindId)
    if (placement) errors.push(issue(placement, undefined, row.name))
  }
  if (errors.length > 0) return { errors, rows: [] }
  return { errors: [], rows: ordered }
}
