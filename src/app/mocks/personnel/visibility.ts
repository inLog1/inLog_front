import { stringTypesCompatible } from '../../../entities/personnel/model/field-rules'
import { canEditField, editableFieldIds, projectForViewer } from '../../../entities/personnel/model/projection'
import { fieldOnRepeatingBlock } from '../../../entities/personnel/model/structure'
import type {
  PersonnelConfig,
  PersonnelField,
  PersonnelRepeatRow,
  PersonnelValue,
} from '../../../entities/personnel/model/types'
import type { MockState } from '../db/types'
import { findCatalogAttribute, viewerIsSuperadmin, viewerRoleIds } from './config-write'

export type ViewerAccess = {
  roleIds: string[]
  superadmin: boolean
  structure: boolean
}

export function viewerAccess(state: MockState, userId: number, organizationId: number, structure: boolean): ViewerAccess {
  return {
    roleIds: viewerRoleIds(state, userId, organizationId),
    superadmin: viewerIsSuperadmin(state, userId),
    structure,
  }
}

function overlayField(state: MockState, config: PersonnelConfig, field: PersonnelField): PersonnelField {
  if (field.type === 'directory' && field.directoryKey) {
    const directory = state.directoryDefinitions.find((item) => item.organizationId === config.organizationId && item.key === field.directoryKey)
    return directory ? { ...field, label: directory.title } : field
  }
  if (field.origin?.type !== 'attribute') return field
  const attributeId = field.origin.attributeId
  const attribute = findCatalogAttribute(state, config.organizationId, attributeId)
  if (attribute) {
    if (attribute.archived) return field
    const nextType = attribute.type
    const occupied = (state.employees ?? []).some((employee) =>
      employee.organizationId === config.organizationId && occupiedValue(employee.values[field.id], employee.rows, field.id),
    )
    const type = !occupied || stringTypesCompatible(field.type, nextType) ? nextType : field.type
    return {
      ...field,
      label: attribute.label,
      ...((attributeId.startsWith('pf:') || attributeId.startsWith('sample-attribute:')) ? { required: attribute.required } : {}),
      type,
      constraints: { ...(attribute.constraints ?? {}), compareDateFieldId: field.constraints?.compareDateFieldId, compareDateOp: field.constraints?.compareDateOp },
      directoryKey: null,
    }
  }
  return field
}

function occupiedValue(
  value: PersonnelValue | undefined,
  rows: PersonnelRepeatRow[] | undefined,
  fieldId: string,
): boolean {
  if (typeof value === 'string' ? value.trim() !== '' : value != null && value !== false) return true
  return (rows ?? []).some((row) => {
    const stored = row.values[fieldId]
    return typeof stored === 'string' ? stored.trim() !== '' : stored != null && stored !== false
  })
}

export { canEditField, editableFieldIds }

export function projectConfig(state: MockState, config: PersonnelConfig, viewer: ViewerAccess): PersonnelConfig {
  const fields = config.fields.map((field) => overlayField(state, config, field))
  const overlaid = { ...config, fields }
  if (viewer.structure) return overlaid
  return projectForViewer(overlaid, viewer)
}

export function projectValues(
  config: PersonnelConfig,
  values: Record<string, PersonnelValue>,
): Record<string, PersonnelValue> {
  const allowed = new Set(config.fields.filter((field) => !fieldOnRepeatingBlock(field, config.blocks ?? [])).map((field) => field.id))
  const next: Record<string, PersonnelValue> = {}
  for (const [id, value] of Object.entries(values)) {
    if (allowed.has(id)) next[id] = value
  }
  return next
}

export function projectRows(config: PersonnelConfig, rows: PersonnelRepeatRow[] | undefined): PersonnelRepeatRow[] {
  const blocks = new Set((config.blocks ?? []).filter((block) => block.kind === 'repeating').map((block) => block.id))
  const fields = new Set(config.fields.map((field) => field.id))
  return (rows ?? []).flatMap((row) => {
    if (!blocks.has(row.blockId)) return []
    const values: Record<string, PersonnelValue> = {}
    for (const [id, value] of Object.entries(row.values)) {
      if (fields.has(id)) values[id] = value
    }
    return [{ ...row, values }]
  })
}
