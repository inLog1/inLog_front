const encoder = new TextEncoder()
function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (const byte of bytes) { crc ^= byte; for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1)) }
  return (crc ^ 0xffffffff) >>> 0
}
/** Store-only ZIP, sufficient for a standards-compliant, dependency-free XLSX workbook. */
export function zip(files: Record<string, string>): Uint8Array<ArrayBuffer> {
  const parts: Uint8Array[] = []; const central: Uint8Array[] = []; let offset = 0
  const header = (length: number) => { const bytes = new Uint8Array(length); return [bytes, new DataView(bytes.buffer)] as const }
  for (const [name, content] of Object.entries(files)) {
    const n = encoder.encode(name); const data = encoder.encode(content); const crc = crc32(data)
    const [local, l] = header(30); l.setUint32(0, 0x04034b50, true); l.setUint16(4, 20, true); l.setUint16(6, 0x800, true); l.setUint32(14, crc, true); l.setUint32(18, data.length, true); l.setUint32(22, data.length, true); l.setUint16(26, n.length, true)
    parts.push(local, n, data)
    const [directory, d] = header(46); d.setUint32(0, 0x02014b50, true); d.setUint16(4, 20, true); d.setUint16(6, 20, true); d.setUint16(8, 0x800, true); d.setUint32(16, crc, true); d.setUint32(20, data.length, true); d.setUint32(24, data.length, true); d.setUint16(28, n.length, true); d.setUint32(42, offset, true)
    central.push(directory, n); offset += local.length + n.length + data.length
  }
  const centralSize = central.reduce((sum, part) => sum + part.length, 0); const [end, e] = header(22)
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, Object.keys(files).length, true); e.setUint16(10, Object.keys(files).length, true); e.setUint32(12, centralSize, true); e.setUint32(16, offset, true)
  const all = [...parts, ...central, end]; const result = new Uint8Array(all.reduce((sum, part) => sum + part.length, 0)); let cursor = 0
  for (const part of all) { result.set(part, cursor); cursor += part.length }
  return result
}
