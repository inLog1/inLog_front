import type { AdminPanelGroup } from "../../../../entities/admin/model/types"

export interface ColumnConfig {
    key: string
    title: {
      en: string
      ru: string
    }
    inputType: AdminPanelGroup['type']
    width?: number
    dropdownOptions?: string[]
    directoryId?: string | null
    relationMatchSourceKey?: string
    relationMatchTargetKey?: string
    relationMatchTargetKeys?: string[]
    optionItems?: Array<{ value: string; label: string; archived?: boolean; fieldValues?: Record<string, string> }>
  }