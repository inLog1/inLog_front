import { resolvedStructure } from './structure'
import type { CatalogAttributeType, DirectoryAttributeConstraints, DirectoryCatalogSection, DirectoryDefinition, PersonnelConfig } from './types'

export type SourceAttribute = { id: string; sourceId: string; label: string; type: CatalogAttributeType; required: boolean; constraints?: DirectoryAttributeConstraints }
export type SourceAttributeGroup = { id: string; label: string; sections: DirectoryCatalogSection[]; attributes: SourceAttribute[] }

/** The same stable groups and placements as Directories → Attributes. */
export function attributeSourceGroups(directories: DirectoryDefinition[], personnel?: PersonnelConfig, additional: SourceAttributeGroup[] = []): SourceAttributeGroup[] {
  const ordinary = directories.filter((directory) => !directory.archived).sort((a, b) => (a.attributeOrder ?? 0) - (b.attributeOrder ?? 0) || a.title.localeCompare(b.title)).map((directory) => ({
    id: directory.id, label: directory.title, sections: directory.attributeSections ?? ['other'] as DirectoryCatalogSection[],
    attributes: directory.fields.filter((field) => !field.archived).map((field) => ({ ...field, sourceId: field.id })),
  }))
  const merge = (groups: SourceAttributeGroup[]) => {
    const attached = new Set(directories.filter((directory) => groups.some((group) => group.id === directory.attributeGroupId)).map((directory) => directory.id))
    return [...groups.map((group) => ({ ...group, attributes: [...group.attributes, ...directories.filter((directory) => !directory.archived && directory.attributeGroupId === group.id).flatMap((directory) => directory.fields.filter((field) => !field.archived && !group.attributes.some((item) => item.sourceId === field.id)).map((field) => ({ ...field, sourceId: field.id })))] })), ...ordinary.filter((group) => !attached.has(group.id))]
  }
  if (!personnel) return merge(additional)
  const { blocks, fields } = resolvedStructure(personnel)
  const native = blocks.filter((block) => !block.archived).sort((a, b) => a.order - b.order).map((block) => ({
    id: block.id, label: block.label, sections: block.catalogSections ?? ['personnel'] as DirectoryCatalogSection[],
    attributes: fields.filter((field) => field.blockId === block.id && !field.archived && field.type !== 'directory').map((field) => ({
      id: field.id, sourceId: field.origin?.type === 'attribute' ? field.origin.attributeId : field.id,
      label: field.label, type: field.type as CatalogAttributeType, required: field.required, constraints: field.constraints,
    })),
  }))
  return merge([...native, ...additional])
}
