import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { personnelError } from '../../../entities/personnel'
import type { DirectoryCatalogSection } from '../../../entities/personnel/model/types'
import { registrationSteps } from '../../../entities/sample/model/registry-config'
import { sampleGroupId, sampleSchemaGroupsFromConfig, type SampleStructureOperation } from '../../../entities/sample/model/section-schema'
import { useApplySampleRegistryStructureMutation, useGetSampleRegistryConfigQuery } from '../../../entities/sample/model/sampleApi'
import { SampleFieldComposerDialog } from './SampleFieldComposerDialog'
import { CatalogGroupTree, type CatalogGroupAction } from './CatalogGroupTree'

export function SampleGroups({ organizationId, section, selectedId, query, editable, onSelect }: {
  organizationId: number; section: string; selectedId: string | null; query: string; editable: boolean; onSelect: (id: string | null) => void
}) {
  const { t } = useTranslation()
  const result = useGetSampleRegistryConfigQuery(organizationId)
  const [apply] = useApplySampleRegistryStructureMutation()
  const [fieldGroupId, setFieldGroupId] = useState<string | null>(null)
  const config = result.currentData
  if (!config) return null
  const schemaGroups = sampleSchemaGroupsFromConfig(config)
  const allGroups = registrationSteps(config).map((step) => ({ id: sampleGroupId(step.id), label: step.label, sections: step.catalogSections ?? ['samples'], protected: schemaGroups.find((group) => group.id === sampleGroupId(step.id))?.system, count: config.fields.filter((field) => field.section === sampleGroupId(step.id)).length }))
  const groups = allGroups.filter((group) => group.sections.includes(section as DirectoryCatalogSection))
  const run = async (operation: SampleStructureOperation) => {
    try { await apply({ organizationId, expectedRevision: config.revision ?? 0, operation }).unwrap() } catch (caught) {
      throw new Error(personnelError(caught).code === 'mock_writer_held' ? t('personnel.catalog-other-tab') : t('directories.samples.save-error'))
    }
  }
  const action = async (operation: CatalogGroupAction) => {
    if (operation.type === 'create') await run({ type: 'add-group', label: operation.label })
    if (operation.type === 'rename') await run({ type: 'rename-group', groupId: operation.id, label: operation.label })
    if (operation.type === 'delete') await run({ type: 'delete-group', groupId: operation.id, transferTo: operation.target })
    if (operation.type === 'sections') await run({ type: 'group-sections', groupId: operation.id, sections: operation.sections as DirectoryCatalogSection[] })
    if (operation.type === 'reorder') {
      let index = 0
      await run({ type: 'reorder-groups', groupIds: allGroups.map((group) => groups.some((item) => item.id === group.id) ? operation.ids[index++] : group.id) })
    }
  }
  return <>
    <CatalogGroupTree groups={groups} selectedId={selectedId} section={section} query={query} editable={editable} allowCreate={section === 'samples'} onSelect={onSelect} onAction={action} onAddField={setFieldGroupId} />
    {fieldGroupId ? <SampleFieldComposerDialog organizationId={organizationId} groupId={fieldGroupId} onClose={() => setFieldGroupId(null)} /> : null}
  </>
}
