import {
  SAMPLE_INSPECTION_ROLES,
  SAMPLE_STAGE_ROLES,
  SAMPLE_TYPE_CLASSIFICATIONS,
  sampleInspectionRoleFieldId,
  sampleStageRoleFieldId,
  sampleTypeClassificationFieldId,
} from '../../../entities/sample/model/catalog'

export type SystemDirectoryChoice = {
  options: readonly string[]
  hintKey: 'directories.system-role-hint' | 'directories.classification-hint'
}

export function systemDirectoryChoice(organizationId: number, fieldId: string): SystemDirectoryChoice | null {
  if (fieldId === sampleStageRoleFieldId(organizationId)) {
    return { options: SAMPLE_STAGE_ROLES, hintKey: 'directories.system-role-hint' }
  }
  if (fieldId === sampleInspectionRoleFieldId(organizationId)) {
    return { options: SAMPLE_INSPECTION_ROLES, hintKey: 'directories.system-role-hint' }
  }
  if (fieldId === sampleTypeClassificationFieldId(organizationId)) {
    return { options: SAMPLE_TYPE_CLASSIFICATIONS, hintKey: 'directories.classification-hint' }
  }
  return null
}

export function directoryHasSystemChoice(organizationId: number, fieldIds: readonly string[]): boolean {
  return fieldIds.some((fieldId) => systemDirectoryChoice(organizationId, fieldId) != null)
}
