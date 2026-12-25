import { useTranslation } from 'react-i18next'
import { personnelError, useCreateDirectoryDefinitionMutation, useDeleteDirectoryDefinitionMutation, useUpdateDirectoryDefinitionMutation } from '../../../entities/personnel'
import type { DirectoryView } from '../../../entities/personnel/model/personnelApi'
import type { DirectoryCatalogSection, DirectoryPermissions } from '../../../entities/personnel/model/types'
import { canAddAttribute, canDeleteAttributeGroup, canEditDirectoryStructure, fieldWrite } from '../model/attribute-catalog'
import { CatalogGroupTree, type CatalogGroupAction } from './CatalogGroupTree'

export function DirectoryGroups({ organizationId, directories, permissions, section, query, selectedId, onSelect, onAddField }: {
  organizationId: number; directories: DirectoryView[]; permissions: DirectoryPermissions; section: string; query: string; selectedId: string | null; onSelect: (id: string | null) => void; onAddField: (id: string) => void
}) {
  const { t } = useTranslation()
  const [create] = useCreateDirectoryDefinitionMutation()
  const [update] = useUpdateDirectoryDefinitionMutation()
  const [remove] = useDeleteDirectoryDefinitionMutation()
  const groups = directories.filter((item) => !item.archived && !item.attributeGroupId && (item.attributeSections ?? ['other']).includes(section as DirectoryCatalogSection)).sort((a, b) => (a.attributeOrder ?? 0) - (b.attributeOrder ?? 0) || a.title.localeCompare(b.title))
  const change = async (directory: DirectoryView, patch: Record<string, unknown>) => update({ directoryId: directory.id, body: { organizationId, expectedRevision: directory.revision, title: directory.title, description: directory.description, archived: directory.archived, fields: directory.fields.map(fieldWrite), ...patch } }).unwrap()
  const action = async (operation: CatalogGroupAction) => {
    try {
      if (operation.type === 'create') { await create({ organizationId, title: operation.label, sections: ['other'], attributeSections: [section as DirectoryCatalogSection], fields: [] }).unwrap(); return }
      if (operation.type === 'reorder') { for (let index = 0; index < operation.ids.length; index++) { const group = groups.find((item) => item.id === operation.ids[index]); if (group) await change(group, { attributeOrder: index }) } return }
      const group = directories.find((item) => item.id === operation.id)
      if (!group) throw new Error(t('directories.errors.generic'))
      if (operation.type === 'rename') await change(group, { title: operation.label })
      if (operation.type === 'sections') await change(group, { attributeSections: operation.sections })
      if (operation.type === 'delete') {
        const target = directories.find((item) => item.id === operation.target)
        if (target) await change(group, { transferTo: target.id, targetRevision: target.revision })
        else await remove({ organizationId, directoryId: group.id, expectedRevision: group.revision }).unwrap()
      }
    } catch (caught) {
      const code = personnelError(caught).code
      throw new Error(code === 'mock_writer_held' ? t('personnel.catalog-other-tab') : t(`directories.errors.${code}`, { defaultValue: t('directories.errors.generic') }))
    }
  }
  return <CatalogGroupTree groups={groups.map((item) => ({ id: item.id, label: item.title, count: item.fields.length, sections: item.attributeSections ?? ['other'], protected: !canDeleteAttributeGroup(item, item.permissions ?? permissions) }))}
    section={section} query={query} selectedId={selectedId} editable={canEditDirectoryStructure(permissions)} allowCreate={section !== 'personnel' && section !== 'samples'} onSelect={onSelect} onAction={action} onAddField={(id) => { const directory = directories.find((item) => item.id === id); if (directory && canAddAttribute(directory, directory.permissions ?? permissions)) onAddField(id) }} />
}
