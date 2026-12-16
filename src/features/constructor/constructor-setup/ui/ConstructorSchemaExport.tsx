import { useState } from 'react'
import { useDispatch } from 'react-redux'
import { Download } from 'lucide-react'
import { toast } from 'sonner'
import { useTranslation } from 'react-i18next'
import { adminApi, useGetAdminPanelNodesQuery } from '../../../../entities/admin/model/adminSlice'
import { personnelApi } from '../../../../entities/personnel/model/personnelApi'
import type { AppDispatch } from '../../../../app/store/store'
import type { AdminPanelGroup } from '../../../../entities/admin/model/types'
import { Button } from '../../../../shared/ui/button'

/**
 * Export format `inlog-db-constructor-schema` version 1.
 * `demo_report_tab_mode`, `demo_relation_target_id`, `demo_relation_target_tab_id` and
 * `demo_directory_id` are compatibility aliases of the product fields. They are not stored.
 */
function exportField(field: AdminPanelGroup) {
  return {
    id: field.id,
    group: field.group,
    name_en: field.name_en,
    name_ru: field.name_ru,
    structure_element: field.structure_element,
    type: field.type,
    directory_id: field.directory_id ?? null,
    relation_target_id: field.relation_target_id ?? null,
    relation_target_ids: field.relation_target_ids ?? [],
    relation_target_tab_id: field.relation_target_tab_id ?? null,
    system_relation: field.system_relation === true,
    auto_relation: field.auto_relation === true,
    demo_directory_id: field.directory_id ?? null,
    demo_relation_target_id: field.relation_target_id ?? null,
    demo_relation_target_tab_id: field.relation_target_tab_id ?? null,
  }
}

export function ConstructorSchemaExport({ organizationId }: { organizationId: number }) {
  const { t } = useTranslation()
  const dispatch = useDispatch<AppDispatch>()
  const nodes = useGetAdminPanelNodesQuery({ organizationId })
  const [busy, setBusy] = useState(false)
  const download = async () => {
    setBusy(true)
    try {
      const structure = nodes.currentData ?? []
      const fields = (await Promise.all(structure.map(async node => {
        const request = dispatch(adminApi.endpoints.getAdminPanelGroups.initiate({ organizationId, group: node.id }, { forceRefetch: true }))
        try { return await request.unwrap() } finally { request.unsubscribe() }
      }))).flat()
      const ids = [...new Set(fields.flatMap(field => field.directory_id ? [field.directory_id] : []))]
      let directoriesIncomplete = false
      const directories = []
      for (const directoryId of ids) {
        const request = dispatch(personnelApi.endpoints.getDirectory.initiate({ organizationId, directoryId }, { forceRefetch: true }))
        try {
          const result = await request.unwrap()
          directories.push({
            id: result.directory.id,
            title: result.directory.title,
            entries: result.records.map(record => ({ id: record.id, label: record.label, archived: record.archived })),
          })
        } catch {
          directoriesIncomplete = true
          directories.push({ id: directoryId, title: null, entries: null })
        } finally {
          request.unsubscribe()
        }
      }
      const payload = {
        format: 'inlog-db-constructor-schema',
        formatVersion: 1,
        exportedAt: new Date().toISOString(),
        organizationId,
        directoriesIncomplete,
        contents: {
          nodes: structure.map(node => ({
            id: node.id,
            name_en: node.name_en,
            name_ru: node.name_ru,
            parent: node.parent,
            related_groups: node.related_groups,
            behavior_profile: node.behavior_profile ?? node.demo_behavior_profile ?? null,
            report_tab_mode: node.report_tab_mode ?? null,
            demo_report_tab_mode: node.report_tab_mode ?? node.demo_report_tab_mode ?? null,
            required_relation_field_ids: node.required_relation_field_ids ?? [],
            tabs: (node.pre_made_structure_elements ?? []).map(tab => ({
              id: tab.id,
              name_en: tab.name_en,
              name_ru: tab.name_ru,
              related_structure_elements: tab.related_structure_elements ?? [],
              report_tab_mode: tab.report_tab_mode ?? null,
            })),
          })),
          fields: fields.map(exportField),
          directories,
        },
        excluded: ['constructorRecords', 'reportResults', 'users', 'sessions'],
      }
      const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' }))
      const link = document.createElement('a')
      link.href = url
      link.download = `inlog-db-structure-${new Date().toISOString().slice(0, 10)}.json`
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      toast.success(directoriesIncomplete ? t('db-constructor-links.export-partial') : t('db-constructor-links.export-ready'))
    } catch {
      toast.error(t('db-constructor-links.export-failed'))
    } finally { setBusy(false) }
  }
  return <Button type="button" variant="outline" size="sm" disabled={busy || !nodes.currentData?.length} onClick={() => void download()}><Download className="mr-1.5 h-4 w-4" />{t('db-constructor-links.export')}</Button>
}

