import { directoryRef } from '../../../entities/admin/model/constructor-refs'
import type { MockState } from '../db/types'

export function constructorUsesDirectoryRecord(state: MockState, organizationId: number, recordId: string): boolean {
  const needle = directoryRef(recordId)
  return state.constructorRecords.some((record) =>
    record.organizationId === organizationId
    && record.values.some((value) => value.value === needle),
  )
}

export function constructorUsesDirectory(state: MockState, organizationId: number, directoryId: string): boolean {
  return state.constructorFields.some((field) =>
    field.organizationId === organizationId && field.directoryId === directoryId,
  )
}
