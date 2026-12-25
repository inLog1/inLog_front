import type { ConfigWrite } from './personnelApi'
import type { PersonnelConfig } from './types'
import { resolvedStructure } from './structure'

export function personnelConfigWrite(config: PersonnelConfig): ConfigWrite {
  const structure = resolvedStructure(config)
  return {
    organizationId: config.organizationId, expectedRevision: config.revision,
    tabs: config.tabs.map(({ id, label, order, visible, archived, access, builtinKey }) => ({ id, label, order, visible, archived, access, builtinKey })),
    blocks: structure.blocks.map(({ id, tabId, label, kind, order, visible, archived, access, catalogSections }) => ({ id, tabId, label, kind, order, visible, archived, access, catalogSections })),
    fields: structure.fields.map(({ id, label, tabId, blockId, group, type, directoryKey, required, visible, archived, order, constraints, access, origin }) => ({ id, label, tabId, blockId, group, type, directoryKey, required, visible, archived, order, constraints, access, origin })),
    columns: config.columns, sectionViews: config.sectionViews?.map(({ id, label, order, visible }) => ({ id, label, order, visible })),
    tableConfigs: config.tableConfigs, scheduleViews: config.scheduleViews?.map(({ id, label, order, visible, access }) => ({ id, label, order, visible, access })),
  }
}
