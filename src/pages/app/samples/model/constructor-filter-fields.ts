import type { AdminPanelGroup } from '../../../../entities/admin/model/types'
import type { SampleRegistryField } from './registry-config'

export function constructorFilterBinding(source: AdminPanelGroup): Pick<SampleRegistryField, 'filterType' | 'filterDirectoryId' | 'filterOptions'> {
  const directoryId = source.directory_id ?? source.demo_directory_id ?? undefined
  const relation = source.relation_target_id || source.demo_relation_target_id || source.relation_target_ids?.length
  const filterType = directoryId || relation || source.type === 'dropdown' ? 'select' : source.type === 'integer' || source.type === 'decimal' ? 'number' : source.type === 'date' ? 'date' : 'text'
  return { filterType, filterDirectoryId: directoryId, filterOptions: source.dropdown_choices }
}
