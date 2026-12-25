import { useTranslation } from 'react-i18next'
import { personnelError, useGetPersonnelConfigQuery, useUpdatePersonnelConfigMutation } from '../../../entities/personnel'
import { IDENTITY_FIELD_KEYS, type PersonnelConfig, type PersonnelField } from '../../../entities/personnel/model/types'
import { resolvedStructure } from '../../../entities/personnel/model/structure'
import { personnelConfigWrite } from '../../../entities/personnel/model/config-write'
import { AttributeSettingsDialog, type AttributeSettingsValue } from './AttributeSettingsDialog'
import { useCatalogSourceEditor } from '../model/use-catalog-source-editor'

export function PersonnelAttributeEditor({ config, field, onClose }: { config: PersonnelConfig; field: PersonnelField; onClose: () => void }) {
  const { t } = useTranslation()
  const [save] = useUpdatePersonnelConfigMutation()
  const { refetch } = useGetPersonnelConfigQuery({ organizationId: config.organizationId })
  const identity = (IDENTITY_FIELD_KEYS as readonly string[]).includes(field.key)
  const linked = field.origin?.type === 'attribute'
  const source = useCatalogSourceEditor(config.organizationId, field.origin?.type === 'attribute' ? field.origin.attributeId : undefined, field.directoryKey ?? undefined)
  const submit = async (value: AttributeSettingsValue) => {
    const structure = resolvedStructure(config)
    const destination = structure.blocks.find((block) => block.id === (value.groupId ?? field.blockId))
    if (!destination || (identity && destination.id !== field.blockId)) throw new Error(t('personnel.errors.system_field'))
    const order = destination.id === field.blockId ? field.order : Math.max(-1, ...structure.fields.filter((item) => item.blockId === destination.id).map((item) => item.order)) + 1
    let sourceSaved = false
    try {
      let current = config
      if (linked || field.type === 'directory') {
        await source.save(value); sourceSaved = true
        const fresh = await refetch().unwrap()
        if (!fresh.config) throw new Error('source_unavailable')
        current = fresh.config
      }
      const currentStructure = resolvedStructure(current)
      await save(personnelConfigWrite({ ...current, ...currentStructure,
        fields: currentStructure.fields.map((item) => item.id === field.id ? { ...item, label: value.label, type: value.type ?? item.type, required: value.required, visible: value.visible, blockId: destination.id, tabId: destination.tabId, order, constraints: value.constraints } : item),
        columns: current.columns.filter((id) => id !== field.id || (value.visible && !field.archived && destination.kind !== 'repeating')),
      })).unwrap()
    } catch (caught) {
      const code = personnelError(caught).code
      throw new Error((sourceSaved ? `${t('directories.catalog.source-saved-card-failed')} ` : '') + (code === 'mock_writer_held' ? t('personnel.catalog-other-tab') : t(`personnel.errors.${code}`, { defaultValue: t('personnel.errors.generic') })))
    }
  }
  return <AttributeSettingsDialog initial={{ label: field.label, required: field.required, visible: field.visible, type: field.type === 'directory' ? undefined : field.type, constraints: field.constraints, groupId: field.blockId ?? undefined }}
    groups={resolvedStructure(config).blocks.filter((block) => !block.archived).map((block) => ({ id: block.id, label: block.label }))} lockedGroup={identity}
    typeLabel={t(`personnel.types.${field.type}`)} constraintType={field.type === 'directory' ? undefined : field.type}
    lockedType={field.system} lockedRequired={identity || field.archived} lockedVisible={identity || field.archived}
    description={t('directories.catalog.edit-linked-description')} onClose={onClose} onSave={submit} />
}
