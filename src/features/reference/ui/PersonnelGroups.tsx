import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { personnelError, PersonnelFieldComposer, useGetDirectoriesQuery, useUpdatePersonnelConfigMutation, type PersonnelConfigResponse } from '../../../entities/personnel'
import { personnelConfigWrite } from '../../../entities/personnel/model/config-write'
import { resolvedStructure } from '../../../entities/personnel/model/structure'
import { IDENTITY_FIELD_KEYS, type DirectoryCatalogSection, type PersonnelConfig, type PersonnelField } from '../../../entities/personnel/model/types'
import { Button } from '../../../shared/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../../shared/ui/dialog'
import { CatalogGroupTree, type CatalogGroupAction } from './CatalogGroupTree'
import { useGetSampleRegistryConfigQuery } from '../../../entities/sample/model/sampleApi'
import { sampleAttributeSourceGroups } from '../../../entities/sample/model/section-schema'

export function PersonnelGroups({ data, section, query, selectedId, onSelect }: {
  data: PersonnelConfigResponse; section: string; query: string; selectedId: string | null; onSelect: (id: string | null) => void
}) {
  const { t } = useTranslation()
  const [save, saving] = useUpdatePersonnelConfigMutation()
  const [fieldGroupId, setFieldGroupId] = useState<string | null>(null)
  const [newField, setNewField] = useState<PersonnelField | null>(null)
  const [error, setError] = useState('')
  const directories = useGetDirectoriesQuery({ organizationId: data.config?.organizationId ?? 0 }, { skip: !data.config })
  const sampleSources = useGetSampleRegistryConfigQuery(data.config?.organizationId ?? 0, { skip: !data.config })
  const config = data.config
  if (!config) return null
  const structure = resolvedStructure(config)
  const groups = structure.blocks.filter((block) => !block.archived && (block.catalogSections ?? ['personnel']).includes(section as DirectoryCatalogSection)).sort((a, b) => a.order - b.order)
  const persist = async (next: PersonnelConfig) => {
    try { await save(personnelConfigWrite(next)).unwrap() } catch (caught) {
      const code = personnelError(caught).code
      throw new Error(code === 'mock_writer_held' ? t('personnel.catalog-other-tab') : t(`personnel.errors.${code}`, { defaultValue: t('personnel.errors.generic') }))
    }
  }
  const action = async (operation: CatalogGroupAction) => {
    const next = { ...config, ...structure }
    if (operation.type === 'create') {
      const tab = config.tabs.find((item) => item.builtinKey === 'employee') ?? config.tabs[0]
      if (!tab) throw new Error(t('personnel.errors.generic'))
      next.blocks = [...structure.blocks, { id: `new:block:${crypto.randomUUID()}`, tabId: tab.id, label: operation.label, kind: 'single', order: Math.max(-1, ...structure.blocks.map((block) => block.order)) + 1, system: false, visible: true, archived: false, catalogSections: [section as DirectoryCatalogSection] }]
    } else if (operation.type === 'reorder') {
      const positions = new Map(operation.ids.map((id, index) => [id, groups[index].order]))
      next.blocks = structure.blocks.map((block) => ({ ...block, order: positions.get(block.id) ?? block.order }))
    } else {
      const block = structure.blocks.find((item) => item.id === operation.id)
      if (!block) throw new Error(t('personnel.errors.generic'))
      if (operation.type === 'rename') next.blocks = structure.blocks.map((item) => item.id === block.id ? { ...item, label: operation.label } : item)
      if (operation.type === 'sections') next.blocks = structure.blocks.map((item) => item.id === block.id ? { ...item, catalogSections: operation.sections as DirectoryCatalogSection[] } : item)
      if (operation.type === 'delete') {
        const target = structure.blocks.find((item) => item.id === operation.target && item.kind === block.kind && !item.archived)
        if (structure.fields.some((field) => field.blockId === block.id) && !target) throw new Error(t('personnel.group-transfer'))
        next.blocks = block.system ? structure.blocks.map((item) => item.id === block.id ? { ...item, visible: false, archived: true } : item) : structure.blocks.filter((item) => item.id !== block.id)
        const offset = Math.max(-1, ...structure.fields.filter((field) => field.blockId === target?.id).map((field) => field.order)) + 1
        next.fields = structure.fields.map((field) => field.blockId === block.id && target ? { ...field, blockId: target.id, tabId: target.tabId, order: offset + field.order } : field)
      }
    }
    await persist(next)
  }
  const addField = async (field: PersonnelField) => {
    setNewField(field); setError('')
    const block = structure.blocks.find((item) => item.id === fieldGroupId)
    if (!block) return
    try {
      await persist({ ...config, ...structure, fields: [...structure.fields, { ...field, blockId: block.id, tabId: block.tabId, order: Math.max(-1, ...structure.fields.filter((item) => item.blockId === block.id).map((item) => item.order)) + 1 }] })
      setFieldGroupId(null)
    } catch (caught) { setError((caught as Error).message) }
  }
  return <>
    <CatalogGroupTree groups={groups.map((block) => ({ id: block.id, label: block.label, sections: block.catalogSections ?? ['personnel'], count: structure.fields.filter((field) => field.blockId === block.id).length, protected: block.id.endsWith(':personal') || structure.fields.some((field) => field.blockId === block.id && (IDENTITY_FIELD_KEYS as readonly string[]).includes(field.key)), transferKind: block.kind }))}
      selectedId={selectedId} section={section} query={query} editable={data.permissions?.structure === true} allowCreate={section === 'personnel'} onSelect={onSelect} onAction={action}
      onAddField={(id) => { setFieldGroupId(id); setNewField(null); setError('') }} />
    <Dialog open={fieldGroupId != null} onOpenChange={(open) => { if (!open && !saving.isLoading) setFieldGroupId(null) }}><DialogContent className="max-h-[90dvh] overflow-y-auto">
      <DialogHeader><DialogTitle>{t('personnel.add-field')}</DialogTitle></DialogHeader>
      {!newField ? <PersonnelFieldComposer organizationId={config.organizationId} directories={directories.currentData?.directories ?? []} additionalGroups={sampleSources.currentData ? sampleAttributeSourceGroups(sampleSources.currentData) : []} onCancel={() => setFieldGroupId(null)} onCreate={(field) => void addField(field)} /> : <Button type="button" disabled={saving.isLoading} onClick={() => void addField(newField)}>{t('directories.save')}</Button>}
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    </DialogContent></Dialog>
  </>
}
