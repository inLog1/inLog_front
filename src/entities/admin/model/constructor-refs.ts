/** Stable encodings stored in constructor record values. Labels are never the identity. */

export const DIRECTORY_REF_PREFIX = '@directory:'
export const RECORD_REF_PREFIX = '@record:'

const DIRECTORY_REF = /^@directory:([A-Za-z0-9:_-]+)$/
const RECORD_REF = /^@record:([1-9]\d*)$/

export function directoryRef(entryId: string): string {
  return `${DIRECTORY_REF_PREFIX}${entryId}`
}

export function parseDirectoryRef(value: string): string | null {
  const match = DIRECTORY_REF.exec(value)
  return match ? match[1] : null
}

export function recordRef(recordId: number): string {
  return `${RECORD_REF_PREFIX}${recordId}`
}

export function parseRecordRef(value: string): number | null {
  const match = RECORD_REF.exec(value)
  if (!match) return null
  const id = Number(match[1])
  return Number.isSafeInteger(id) ? id : null
}

export function isIntegerText(value: string): boolean {
  return /^-?\d+$/.test(value)
}

/** A decimal is a finite base-10 number with an optional fraction. Empty is not a number. */
export function isDecimalText(value: string): boolean {
  return /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value)
}

/** A failed or missing dependents preview is not permission to call DELETE. */
export function previewFailureBlocksDelete(status: number | string | null): boolean {
  void status
  return true
}

export function deletionToken(ids: readonly number[]): string {
  return [...ids].sort((left, right) => left - right).join(',')
}

export type ConstructorRecordRef = {
  id: number
  values: ReadonlyArray<{ value: string }>
}

/** Records that point at the root, including records that point at those records. The root is not included. */
export function dependentRecordIds(records: readonly ConstructorRecordRef[], rootId: number): number[] {
  const pending = [rootId]
  const seen = new Set<number>([rootId])
  const dependents: number[] = []
  while (pending.length > 0) {
    const current = pending.shift()
    if (current == null) break
    const needle = recordRef(current)
    for (const record of records) {
      if (seen.has(record.id)) continue
      if (!record.values.some((item) => item.value === needle)) continue
      seen.add(record.id)
      dependents.push(record.id)
      pending.push(record.id)
    }
  }
  return dependents
}
