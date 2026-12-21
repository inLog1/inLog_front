import type { AdminPanelGroup } from '../../../../entities/admin/model/types'
import type { ReportFilterKind } from './connected-report-model'
import { relationNames } from './relation-field'
import { isWellDepthField } from './well-depth-values'
import { isSampleDepthField } from './sample-details'

/** Use schema types, with the demo's linked IDs and text-backed depths as explicit exceptions. */
export function reportFilterKind(field: AdminPanelGroup): ReportFilterKind {
  const en = (field.name_en || '').trim().toLowerCase(), ru = (field.name_ru || '').trim().toLowerCase()
  if (en === 'object id' && field.parent_tab != null) return 'choice'
  if (field.demo_relation_target_id != null || relationNames.some(([english, russian]) => en === english || ru === russian)) return 'choice'
  if (field.type === 'dropdown' || field.demo_directory_id) return 'choice'
  if (field.type === 'date') return 'date'
  if (field.type === 'file') return 'file'
  if (field.type === 'integer' || field.type === 'decimal' || isWellDepthField(field) || isSampleDepthField(field)) return 'number'
  return 'text'
}

