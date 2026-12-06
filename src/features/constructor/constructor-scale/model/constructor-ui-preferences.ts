/**
 * Constructor chrome for one person in one organization.
 * Records, permissions and directory values are not stored here.
 */

export type ConstructorUiPreferences = {
  /** null means the tree has not been customized and opens fully expanded. */
  expandedIds: number[] | null
  showFields: boolean
  treeScale: number | null
  panelScale: number | null
  /** Width of the tree panel, in percent. */
  treePanelPercent: number | null
}

export type ConstructorPreferenceStore = {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export const DEFAULT_CONSTRUCTOR_UI_PREFERENCES: ConstructorUiPreferences = {
  expandedIds: null,
  showFields: true,
  treeScale: null,
  panelScale: null,
  treePanelPercent: null,
}

export function constructorUiPreferenceKey(userId: number, organizationId: number): string {
  return `inlog:constructor-ui:${userId}:${organizationId}`
}

function browserStore(): ConstructorPreferenceStore | null {
  try {
    if (typeof localStorage === 'undefined') return null
    return localStorage
  } catch {
    return null
  }
}

function finitePercent(value: unknown, min: number, max: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  const rounded = Math.round(value)
  if (rounded < min || rounded > max) return null
  return rounded
}

function idList(value: unknown): number[] | null {
  if (value == null) return null
  if (!Array.isArray(value)) return null
  const ids = value.filter((item): item is number => Number.isInteger(item) && item > 0)
  return [...new Set(ids)]
}

export function parseConstructorUiPreferences(raw: string | null): ConstructorUiPreferences {
  if (!raw) return { ...DEFAULT_CONSTRUCTOR_UI_PREFERENCES }
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ...DEFAULT_CONSTRUCTOR_UI_PREFERENCES }
    }
    return {
      expandedIds: idList(parsed.expandedIds),
      showFields: parsed.showFields !== false,
      treeScale: finitePercent(parsed.treeScale, 50, 150),
      panelScale: finitePercent(parsed.panelScale, 50, 150),
      treePanelPercent: finitePercent(parsed.treePanelPercent, 20, 60),
    }
  } catch {
    return { ...DEFAULT_CONSTRUCTOR_UI_PREFERENCES }
  }
}

export function readConstructorUiPreferences(
  userId: number,
  organizationId: number,
  store: ConstructorPreferenceStore | null = browserStore(),
): ConstructorUiPreferences {
  if (!store) return { ...DEFAULT_CONSTRUCTOR_UI_PREFERENCES }
  try {
    return parseConstructorUiPreferences(store.getItem(constructorUiPreferenceKey(userId, organizationId)))
  } catch {
    return { ...DEFAULT_CONSTRUCTOR_UI_PREFERENCES }
  }
}

export function writeConstructorUiPreferences(
  userId: number,
  organizationId: number,
  preferences: ConstructorUiPreferences,
  store: ConstructorPreferenceStore | null = browserStore(),
): void {
  if (!store) return
  try {
    store.setItem(constructorUiPreferenceKey(userId, organizationId), JSON.stringify(preferences))
  } catch {
    /* The view still changes when the browser refuses storage. */
  }
}

export function patchConstructorUiPreferences(
  userId: number,
  organizationId: number,
  patch: Partial<ConstructorUiPreferences>,
  store: ConstructorPreferenceStore | null = browserStore(),
): ConstructorUiPreferences {
  const next = { ...readConstructorUiPreferences(userId, organizationId, store), ...patch }
  writeConstructorUiPreferences(userId, organizationId, next, store)
  return next
}

export function pruneExpandedIds(expandedIds: number[] | null, nodeIds: readonly number[]): number[] | null {
  if (expandedIds == null) return null
  const live = new Set(nodeIds)
  return expandedIds.filter((id) => live.has(id))
}

export function resetConstructorTreePreferences(
  userId: number,
  organizationId: number,
  store: ConstructorPreferenceStore | null = browserStore(),
): ConstructorUiPreferences {
  const current = readConstructorUiPreferences(userId, organizationId, store)
  const next: ConstructorUiPreferences = {
    ...current,
    expandedIds: null,
    showFields: true,
    treeScale: 100,
    treePanelPercent: null,
  }
  writeConstructorUiPreferences(userId, organizationId, next, store)
  return next
}
