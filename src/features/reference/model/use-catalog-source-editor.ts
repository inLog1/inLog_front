import { useGetDirectoriesQuery, useGetPersonnelConfigQuery, useUpdatePersonnelConfigMutation, useUpdateDirectoryDefinitionMutation } from '../../../entities/personnel/model/personnelApi'
import { personnelConfigWrite } from '../../../entities/personnel/model/config-write'
import { useApplySampleRegistryStructureMutation, useGetSampleRegistryConfigQuery } from '../../../entities/sample/model/sampleApi'
import { sampleFieldType } from '../../../entities/sample/model/catalog-fields'
import { fieldWrite } from './attribute-catalog'
import type { AttributeSettingsValue } from '../ui/AttributeSettingsDialog'

/** Edit the source by stable identity; consumers keep their own field ids and values. */
export function useCatalogSourceEditor(organizationId: number, attributeId?: string, directoryIdOrKey?: string) {
  const result = useGetDirectoriesQuery({ organizationId })
  const [update] = useUpdateDirectoryDefinitionMutation()
  const personnel = useGetPersonnelConfigQuery({ organizationId }, { skip: !attributeId?.startsWith('pf:') })
  const samples = useGetSampleRegistryConfigQuery(organizationId, { skip: !attributeId?.startsWith('sample-attribute:') })
  const [updatePersonnel] = useUpdatePersonnelConfigMutation()
  const [updateSample] = useApplySampleRegistryStructureMutation()
  const directory = result.currentData?.directories.find((item) => attributeId
    ? item.fields.some((field) => field.id === attributeId)
    : item.id === directoryIdOrKey || item.key === directoryIdOrKey)
  const nativePersonnel = personnel.currentData?.config?.fields.find((field) => field.id === attributeId)
  const nativeSample = samples.currentData?.fields.find((field) => `sample-attribute:${field.id}` === attributeId)
  const attribute = directory?.fields.find((field) => field.id === attributeId) ?? (nativePersonnel && nativePersonnel.type !== 'directory' ? { ...nativePersonnel, type: nativePersonnel.type } : undefined) ?? (nativeSample && nativeSample.type !== 'select' && nativeSample.type !== 'constructor' ? { ...nativeSample, type: nativeSample.type === 'document' ? 'file' as const : nativeSample.type } : undefined)
  const save = async (value: AttributeSettingsValue) => {
    const config = personnel.currentData?.config
    if (nativePersonnel && config) {
      await updatePersonnel(personnelConfigWrite({ ...config, fields: config.fields.map((field) => field.id === nativePersonnel.id ? { ...field, label: value.label, type: value.type ?? field.type, required: value.required, constraints: value.constraints } : field) })).unwrap()
      return
    }
    if (nativeSample && samples.currentData) {
      await updateSample({ organizationId, expectedRevision: samples.currentData.revision ?? 0, operation: { type: 'update-field', fieldId: nativeSample.id, patch: { label: value.label, required: value.required, requiredOverride: value.required, constraints: value.constraints, ...(value.type ? { type: sampleFieldType(value.type) } : {}) } } }).unwrap()
      return
    }
    if (!directory || (attributeId && !attribute)) throw new Error('source_unavailable')
    await update({ directoryId: directory.id, body: {
      organizationId, expectedRevision: directory.revision,
      title: attribute ? directory.title : value.label, description: directory.description, archived: directory.archived,
      fields: directory.fields.map((field) => field.id === attribute?.id ? {
        ...fieldWrite(field), label: value.label, type: value.type ?? field.type,
        required: value.required, constraints: value.constraints ?? {},
      } : fieldWrite(field)),
    } }).unwrap()
  }
  return { directory, attribute, save }
}
