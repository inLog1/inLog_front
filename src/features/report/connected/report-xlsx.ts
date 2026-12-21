import type { ConnectedResult } from './connected-report-model'
import { zip } from './zip'
import { reportDate, reportFile } from '../../../shared/lib/report-cell'

// XML 1.0 does not permit these control characters in cell text.
// eslint-disable-next-line no-control-regex
const xml = (value: string) => value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const col = (index: number): string => index < 26 ? String.fromCharCode(65 + index) : col(Math.floor(index / 26) - 1) + String.fromCharCode(65 + index % 26)
const textCell = (address: string, value: string, style: number) => `<c r="${address}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`
const numberCell = (address: string, value: number, style: number) => `<c r="${address}" s="${style}"><v>${value}</v></c>`
const display = (value: string, type: string) => {
  if (!value) return ''
  if (type === 'date') return reportDate(value)
  if (type !== 'file') return /^@record:\d+$/.test(value) ? value.slice(8) : value
  const file = reportFile(value)
  if (file) {
    if (file.name) return file.name
    if (file.href.startsWith('data:')) return 'Файл'
    const basename = file.href.split(/[/?#]/).filter(Boolean).at(-1) || 'Файл'
    try { return decodeURIComponent(basename) } catch { return basename }
  }
  // A malformed attachment must never leak its encoded payload into the workbook.
  return value.startsWith('data:') || value.startsWith('{') ? 'Файл' : value
}

/** Export exactly the visible path, filtered rows and columns of the report. */
export function reportWorkbook(result: ConnectedResult): Uint8Array<ArrayBuffer> {
  const paths = result.columns.map(column => column.headers ?? [column.label.split(' · ')[0], '', column.label.split(' · ').slice(1).join(' · ') || column.label])
  const widths = [6, ...result.columns.map((column, index) => {
    const header = paths[index][2] || column.label
    const values = result.rows.flatMap(row => {
      const cell = row.values[column.key]
      return cell?.items?.length && cell.items.length > 1 ? cell.items.map(item => display(item.value, cell.type)) : [display(cell?.value ?? '', cell?.type ?? '')]
    })
    const longest = Math.max(header.length, ...values.slice(0, 300).map(value => Math.max(...value.split('\n').map(part => part.length))))
    return Math.min(38, Math.max(14, Math.ceil(longest * 0.85) + 3))
  })]
  const merges: string[] = ['A1:A3']
  const first = '<row r="1" ht="30" customHeight="1">' + textCell('A1', '#', 2)
  const second = '<row r="2" ht="26" customHeight="1">'
  let top = first, middle = second
  for (let start = 0; start < paths.length;) {
    let end = start + 1
    while (end < paths.length && paths[end][0] === paths[start][0]) end++
    const left = col(start + 1), right = col(end)
    const hasTabs = paths.slice(start, end).some(path => Boolean(path[1]))
    top += textCell(`${left}1`, paths[start][0] || result.columns[start].label, 2)
    if (!hasTabs) merges.push(`${left}1:${right}2`)
    else if (end > start + 1) merges.push(`${left}1:${right}1`)
    if (hasTabs) {
      for (let tabStart = start; tabStart < end;) {
        let tabEnd = tabStart + 1
        while (tabEnd < end && paths[tabEnd][1] === paths[tabStart][1]) tabEnd++
        middle += textCell(`${col(tabStart + 1)}2`, paths[tabStart][1] || ' ', 3)
        if (tabEnd > tabStart + 1) merges.push(`${col(tabStart + 1)}2:${col(tabEnd)}2`)
        tabStart = tabEnd
      }
    }
    start = end
  }
  top += '</row>'; middle += '</row>'
  const fieldLines = Math.max(1, ...paths.map((path, index) => Math.ceil((path[2] || result.columns[index].label).length / Math.max(8, widths[index + 1] - 3))))
  const fields = `<row r="3" ht="${Math.min(90, Math.max(36, fieldLines * 15 + 8))}" customHeight="1">${paths.map((path, index) => textCell(`${col(index + 1)}3`, path[2] || result.columns[index].label, 4)).join('')}</row>`
  const body = result.rows.map((row, index) => {
    const r = index + 4
    const cells = [numberCell(`A${r}`, index + 1, index % 2 ? 6 : 5)]
    let lines = 1
    result.columns.forEach((column, c) => {
      const cell = row.values[column.key]
      const values = cell?.items?.length && cell.items.length > 1 ? cell.items.map((item, itemIndex) => `${itemIndex + 1}. ${display(item.value, cell.type)}`) : [display(cell?.value ?? '', cell?.type ?? '')]
      const value = values.join('\n')
      const width = widths[c + 1]
      lines = Math.max(lines, ...values.map(item => Math.max(1, Math.ceil(item.length / Math.max(8, width - 3)))))
      const address = `${col(c + 1)}${r}`
      const numeric = cell && values.length === 1 && ['integer', 'decimal', 'number', 'float'].includes(cell.type) && /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value) && Number.isFinite(Number(value))
      cells.push(numeric ? numberCell(address, Number(value), index % 2 ? 6 : 5) : textCell(address, value, index % 2 ? 1 : 0))
    })
    return `<row r="${r}" ht="${Math.min(360, Math.max(23, lines * 15 + 8))}" customHeight="1">${cells.join('')}</row>`
  }).join('')
  const sheet = `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="20"/><cols>${widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join('')}</cols><sheetData>${top}${middle}${fields}${body}</sheetData><autoFilter ref="A3:${col(widths.length - 1)}${Math.max(3, result.rows.length + 3)}"/><mergeCells count="${merges.length}">${merges.map(ref => `<mergeCell ref="${ref}"/>`).join('')}</mergeCells><pageMargins left="0.35" right="0.35" top="0.5" bottom="0.5" header="0.2" footer="0.2"/></worksheet>`
  const styles = `<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="10"/><color rgb="FF233345"/><name val="Aptos"/></font><font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Aptos"/></font></fonts><fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFFFFF"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF3F7FA"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FF182B3D"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFDCE5EA"/></left><right style="thin"><color rgb="FFDCE5EA"/></right><top style="thin"><color rgb="FFDCE5EA"/></top><bottom style="thin"><color rgb="FFDCE5EA"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="7"><xf numFmtId="0" fontId="0" fillId="2" borderId="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="3" borderId="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="0" fontId="1" fillId="4" borderId="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="3" borderId="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="2" borderId="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="2" borderId="1" applyAlignment="1"><alignment vertical="top"/></xf><xf numFmtId="0" fontId="0" fillId="3" borderId="1" applyAlignment="1"><alignment vertical="top"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`
  return zip({
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Отчёт" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml': sheet,
    'xl/styles.xml': styles,
  })
}

export function downloadReportXlsx(result: ConnectedResult, filename: string) {
  const url = URL.createObjectURL(new Blob([reportWorkbook(result)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `${filename}.xlsx`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

