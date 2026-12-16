import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useSelector } from 'react-redux'
import { makeSelectAdminPanelNodes } from '../../../../entities/admin'
import { linkReaches, linkedNodes, type TabLinkNode, type TabLinkTab } from '../../../../entities/admin/model/constructor-tab-links'
import type { AdminPanelNode, AdminPanelNodeTab } from '../../../../entities/admin/model/types'
import { Checkbox } from '../../../../shared/ui/checkbox'

interface Props {
  node: AdminPanelNode
  organizationId: number
  selected: number[]
  onChange: (ids: number[]) => void
  /** Distinguishes checkbox ids when create and edit dialogs are both mounted. */
  fieldId?: string
  /** Tab being edited. A new tab has none, so a cycle cannot point back to it yet. */
  currentTabId?: number
  /** Links already stored. Rows outside the current nodes stay visible so they can be removed. */
  savedIds?: number[]
}

function asLinkNode(node: AdminPanelNode): TabLinkNode {
  return {
    id: node.id,
    parentId: node.parent > 0 ? node.parent : null,
    relatedIds: node.related_groups ?? [],
    organizationId: node.organization,
  }
}

function tabLabel(tab: AdminPanelNodeTab, language: 'ru' | 'en'): string {
  return language === 'ru' ? tab.name_ru || tab.name_en : tab.name_en || tab.name_ru
}

function nodeLabel(node: AdminPanelNode, language: 'ru' | 'en'): string {
  return language === 'ru' ? node.name_ru || node.name_en : node.name_en || node.name_ru
}

const ConstructorTabLinksField = ({
  node,
  organizationId,
  selected,
  onChange,
  fieldId = 'tab',
  currentTabId,
  savedIds = [],
}: Props) => {
  const { t, i18n } = useTranslation()
  const language = i18n.language === 'ru' ? 'ru' : 'en'
  const selectNodes = useMemo(() => makeSelectAdminPanelNodes(organizationId), [organizationId])
  const listed = useSelector(selectNodes)
  const nodes = useMemo(() => {
    const pool = listed.map((item) => item.id === node.id ? node : item)
    return pool.some((item) => item.id === node.id) ? pool : [...pool, node]
  }, [listed, node])

  const groups = useMemo(() => {
    const sameOrganization = nodes.filter((item) => item.organization === node.organization)
    const byId = new Map(sameOrganization.map((item) => [item.id, item]))
    const ownTabs = (node.pre_made_structure_elements ?? []).filter((tab) => tab.id != null && tab.id > 0 && tab.id !== currentTabId)
    const linked = linkedNodes(asLinkNode(node), sameOrganization.map(asLinkNode)).flatMap((item) => {
      const source = byId.get(item.id)
      if (!source || source.id === node.id) return []
      return [{
        node: source,
        tabs: (source.pre_made_structure_elements ?? []).filter((tab) => tab.id != null && tab.id > 0 && tab.id !== currentTabId),
      }]
    })
    return ownTabs.length > 0 ? [{ node, tabs: ownTabs }, ...linked] : linked
  }, [node, nodes, currentTabId])

  const linkTabs = useMemo<TabLinkTab[]>(() => nodes.flatMap((item) => (
    item.pre_made_structure_elements ?? []
  ).flatMap((tab) => (
    tab.id != null && tab.id > 0
      ? [{ id: tab.id, nodeId: item.id, relatedIds: tab.related_structure_elements ?? [] }]
      : []
  ))), [nodes])

  const offeredIds = useMemo(() => new Set(groups.flatMap((group) => group.tabs.map((tab) => tab.id as number))), [groups])
  const availableCount = groups.reduce((sum, group) => sum + group.tabs.length, 0)
  const previous = savedIds.filter((id) => id !== currentTabId && !offeredIds.has(id))

  const toggle = (id: number, checked: boolean) => {
    if (checked) {
      onChange(selected.includes(id) ? selected : [...selected, id])
      return
    }
    onChange(selected.filter((item) => item !== id))
  }

  return (
    <details className="rounded-lg border border-border bg-muted/20">
      <summary className="cursor-pointer px-3 py-2 text-sm font-medium">
        {t('db-constructor.link-tabs')}
        {selected.length > 0 ? (
          <span className="font-normal text-muted-foreground">
            {' · '}
            {t('db-constructor.link-tabs-selected', { count: selected.length })}
          </span>
        ) : null}
      </summary>
      <div className="space-y-3 border-t border-border p-3">
        <p className="text-xs text-muted-foreground">{t('db-constructor.link-tabs-hint')}</p>
        {groups.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('db-constructor.link-tabs-no-nodes')}</p>
        ) : null}
        {groups.length > 0 || previous.length > 0 ? (
          <>
            {groups.length > 0 && availableCount === 0 ? (
              <p className="text-xs text-muted-foreground">{t('db-constructor.link-tabs-empty')}</p>
            ) : null}
            <div className="max-h-52 space-y-3 overflow-y-auto">
              {groups.map((group) => (
                <fieldset key={group.node.id} className="min-w-0 space-y-1 rounded-md border border-border p-3">
                  <legend className="px-1 text-sm font-semibold">{nodeLabel(group.node, language)}</legend>
                  {group.tabs.length > 0 ? group.tabs.map((tab) => {
                    const id = tab.id as number
                    const cycle = currentTabId != null && linkReaches(linkTabs, id, currentTabId)
                    return (
                      <TabLinkChoice
                        key={id}
                        id={id}
                        fieldId={fieldId}
                        label={tabLabel(tab, language)}
                        checked={selected.includes(id)}
                        disabled={cycle && !selected.includes(id)}
                        note={cycle && !selected.includes(id) ? t('db-constructor.link-tabs-cycle') : undefined}
                        onToggle={toggle}
                      />
                    )
                  }) : (
                    <p className="text-xs text-muted-foreground">{t('db-constructor.link-tabs-node-empty')}</p>
                  )}
                </fieldset>
              ))}
              {previous.length > 0 ? (
                <fieldset className="min-w-0 space-y-1 rounded-md border border-border p-3">
                  <legend className="px-1 text-sm font-semibold">{t('db-constructor.link-tabs-previous')}</legend>
                  <p className="text-xs text-muted-foreground">{t('db-constructor.link-tabs-previous-hint')}</p>
                  {previous.map((id) => (
                    <TabLinkChoice
                      key={id}
                      id={id}
                      fieldId={fieldId}
                      label={previousLabel(nodes, id, language, t('db-constructor.link-tabs-missing', { id }))}
                      checked={selected.includes(id)}
                      onToggle={toggle}
                    />
                  ))}
                </fieldset>
              ) : null}
            </div>
          </>
        ) : null}
      </div>
    </details>
  )
}

function previousLabel(
  nodes: readonly AdminPanelNode[],
  tabId: number,
  language: 'ru' | 'en',
  missing: string,
): string {
  for (const node of nodes) {
    const tab = node.pre_made_structure_elements?.find((item) => item.id === tabId)
    if (!tab) continue
    return `${nodeLabel(node, language)} / ${tabLabel(tab, language)}`
  }
  return missing
}

function TabLinkChoice({
  id,
  fieldId,
  label,
  checked,
  disabled = false,
  note,
  onToggle,
}: {
  id: number
  fieldId: string
  label: string
  checked: boolean
  disabled?: boolean
  note?: string
  onToggle: (id: number, checked: boolean) => void
}) {
  const inputId = `${fieldId}-link-tab-${id}`
  return (
    <div className="flex items-start gap-2 py-1 text-sm">
      <Checkbox
        id={inputId}
        checked={checked}
        disabled={disabled}
        onCheckedChange={(value) => onToggle(id, value === true)}
      />
      <label htmlFor={inputId} className={disabled ? 'text-muted-foreground' : undefined}>
        {label}
        {note ? <span className="ml-2 text-xs text-muted-foreground">{note}</span> : null}
      </label>
    </div>
  )
}

export default ConstructorTabLinksField
