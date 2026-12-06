import { useCallback, useMemo, useState } from 'react'
import type { AdminPanelNode } from '../../../../entities/admin/model/types'
import {
  DEFAULT_CONSTRUCTOR_UI_PREFERENCES,
  patchConstructorUiPreferences,
  pruneExpandedIds,
  readConstructorUiPreferences,
  resetConstructorTreePreferences,
  type ConstructorUiPreferences,
} from '../../constructor-scale/model/constructor-ui-preferences'

export function useConstructorTreeState(userId: number | null, organizationId: number, nodes: readonly AdminPanelNode[]) {
  const nodeIds = useMemo(() => nodes.map((node) => node.id), [nodes])
  const folderIds = useMemo(
    () => nodes.filter((node) => nodes.some((child) => child.parent === node.id)).map((node) => node.id),
    [nodes],
  )
  const scope = `${userId ?? 'none'}:${organizationId}`
  const [loadedScope, setLoadedScope] = useState(scope)
  const [prefs, setPrefs] = useState<ConstructorUiPreferences>(() => (
    userId == null ? { ...DEFAULT_CONSTRUCTOR_UI_PREFERENCES } : readConstructorUiPreferences(userId, organizationId)
  ))
  if (loadedScope !== scope) {
    setLoadedScope(scope)
    setPrefs(userId == null ? { ...DEFAULT_CONSTRUCTOR_UI_PREFERENCES } : readConstructorUiPreferences(userId, organizationId))
  }

  const expandedIds = useMemo(() => {
    if (prefs.expandedIds == null) return folderIds
    return pruneExpandedIds(prefs.expandedIds, nodeIds) ?? []
  }, [prefs.expandedIds, nodeIds, folderIds])
  if (
    userId != null
    && prefs.expandedIds != null
    && expandedIds.length !== prefs.expandedIds.length
  ) {
    setPrefs(patchConstructorUiPreferences(userId, organizationId, { expandedIds }))
  }

  const write = useCallback((patch: Partial<ConstructorUiPreferences>) => {
    if (userId == null) {
      setPrefs((current) => ({ ...current, ...patch }))
      return
    }
    setPrefs(patchConstructorUiPreferences(userId, organizationId, patch))
  }, [userId, organizationId])

  const setExpandedIds = useCallback((ids: number[]) => write({ expandedIds: ids }), [write])
  const setShowFields = useCallback((value: boolean) => write({ showFields: value }), [write])

  return {
    expandedIds,
    showFields: prefs.showFields,
    setExpandedIds,
    setShowFields,
    reset: () => {
      if (userId == null) {
        setPrefs({ ...DEFAULT_CONSTRUCTOR_UI_PREFERENCES })
        return { ...DEFAULT_CONSTRUCTOR_UI_PREFERENCES }
      }
      const next = resetConstructorTreePreferences(userId, organizationId)
      setPrefs(next)
      return next
    },
  }
}
