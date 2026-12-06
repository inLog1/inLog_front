import { layerAllows } from './access'
import { blockIsShown, fieldOnRepeatingBlock, tabIsShown } from './structure'
import {
  COLUMN_FIO,
  COLUMN_STATE,
  type PersonnelConfig,
  type PersonnelField,
} from './types'

export type StructureViewer = {
  roleIds: readonly string[]
  superadmin: boolean
}

/**
 * The same field, tab and block filter the working card uses after the section permission is known.
 * A structure editor is not passed here: the caller keeps the full schema for that person.
 */
export function projectForViewer(config: PersonnelConfig, viewer: StructureViewer): PersonnelConfig {
  const tabs = config.tabs.filter((tab) =>
    tabIsShown(tab) && layerAllows([tab.access], viewer.roleIds, 'view', viewer.superadmin),
  )
  const tabIds = new Set(tabs.map((tab) => tab.id))
  const blocks = (config.blocks ?? []).filter((block) => {
    const tab = tabs.find((item) => item.id === block.tabId)
    return Boolean(tab) && blockIsShown(block) && layerAllows([tab?.access, block.access], viewer.roleIds, 'view', viewer.superadmin)
  })
  const blockIds = new Set(blocks.map((block) => block.id))
  const fields = config.fields.filter((field) => {
    if (!field.visible || field.archived || !tabIds.has(field.tabId)) return false
    if (field.blockId && !blockIds.has(field.blockId)) return false
    const tab = tabs.find((item) => item.id === field.tabId)
    const block = blocks.find((item) => item.id === field.blockId)
    return layerAllows([tab?.access, block?.access, field.access], viewer.roleIds, 'view', viewer.superadmin)
  })
  const visibleIds = new Set(fields.map((field) => field.id))
  const repeating = new Set(blocks.filter((block) => block.kind === 'repeating').map((block) => block.id))
  return {
    ...config,
    tabs,
    blocks,
    fields,
    columns: config.columns.filter((column) => {
      if (column === COLUMN_FIO || column === COLUMN_STATE) return true
      const field = fields.find((item) => item.id === column)
      return Boolean(field) && !(field?.blockId && repeating.has(field.blockId)) && visibleIds.has(column)
    }),
  }
}

export function canEditField(config: PersonnelConfig, field: PersonnelField, viewer: StructureViewer): boolean {
  const tab = config.tabs.find((item) => item.id === field.tabId)
  const block = (config.blocks ?? []).find((item) => item.id === field.blockId)
  if (!field.visible || field.archived) return false
  if (tab && !tabIsShown(tab)) return false
  if (block && !blockIsShown(block)) return false
  return layerAllows([tab?.access, block?.access, field.access], viewer.roleIds, 'edit', viewer.superadmin)
}

export function editableFieldIds(config: PersonnelConfig, viewer: StructureViewer): string[] {
  return config.fields.filter((field) => canEditField(config, field, viewer)).map((field) => field.id)
}

export function repeatingStorageId(
  blocks: ReadonlyArray<{ id: string; kind: string }> | undefined,
  blockId: string | null | undefined,
): string | null {
  if (!blockId) return null
  const block = blocks?.find((item) => item.id === blockId)
  return block?.kind === 'repeating' ? block.id : null
}

export function fieldMovesAcrossRepeat(
  blocks: ReadonlyArray<{ id: string; kind: string }> | undefined,
  fromBlockId: string | null | undefined,
  toBlockId: string | null | undefined,
): boolean {
  return repeatingStorageId(blocks, fromBlockId) !== repeatingStorageId(blocks, toBlockId)
}

export function hiddenTabLabels(config: PersonnelConfig, viewer: StructureViewer): string[] {
  return config.tabs
    .filter((tab) => tabIsShown(tab) && !layerAllows([tab.access], viewer.roleIds, 'view', viewer.superadmin))
    .map((tab) => tab.label)
}

export { fieldOnRepeatingBlock }
