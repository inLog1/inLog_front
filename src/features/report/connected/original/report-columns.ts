import type { AdminPanelGroup, AdminPanelNodeTab } from '../../../../entities/admin/model/types'
import { parameterFieldLabel, parameterFieldVisible, parameterViewForNode } from './study-categories'

/** Reuse the current field definition while retaining the selected tab association. */
export function refreshReportColumns(selected: AdminPanelGroup[], fields: AdminPanelGroup[][], tabs: AdminPanelNodeTab[]): AdminPanelGroup[] {
  const current = new Map(fields.flat().map(field => [field.id, field]))
  return selected.flatMap(saved => {
    if (saved.structure_element) return [saved]
    const latest = current.get(saved.id)
    if (!latest || latest.group !== saved.group || latest.structure_element) return []
    const tab = tabs.find(item => item.id === saved.parent_tab)
    const view = tab && parameterViewForNode(tab)
    if (view && !parameterFieldVisible(view.value, latest.name_en)) return []
    const name = view ? parameterFieldLabel(view.value, latest.name_en, latest.name_ru) : latest.name_en === 'Identifier' ? 'ID' : latest.name_ru
    return [{ ...saved, ...latest, name_ru: name, parent_tab: saved.parent_tab, parent_node: saved.parent_node }]
  })
}

