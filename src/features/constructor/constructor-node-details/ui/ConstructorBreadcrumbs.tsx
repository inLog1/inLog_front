import { useTranslation } from 'react-i18next'
import type { AdminPanelNode } from '../../../../entities/admin/model/types'
import { Button } from '../../../../shared/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '../../../../shared/ui/popover'
import { constructorNodePath } from '../../constructor-tree/model/tree-search'

function crumbLabel(node: AdminPanelNode, language: 'ru' | 'en'): string {
  return language === 'ru' ? node.name_ru || node.name_en : node.name_en || node.name_ru
}

export function ConstructorBreadcrumbs({
  nodes,
  nodeId,
  onOpen,
}: {
  nodes: readonly AdminPanelNode[]
  nodeId: number
  onOpen: (nodeId: number) => void
}) {
  const { t, i18n } = useTranslation()
  const language = i18n.language === 'ru' ? 'ru' : 'en'
  const path = constructorNodePath(nodes, nodeId)
  if (path.length <= 1) return null
  const hidden = path.length > 4 ? path.slice(1, -2) : []
  const visible = hidden.length > 0 ? [path[0], ...path.slice(-2)] : path
  const full = path.map((node) => crumbLabel(node, language)).join(' / ')

  const crumb = (node: AdminPanelNode, current: boolean) => (
    <button
      key={node.id}
      type="button"
      className={current ? 'truncate font-medium text-foreground' : 'truncate text-muted-foreground hover:text-foreground hover:underline'}
      onClick={() => { if (!current) onOpen(node.id) }}
      disabled={current}
      title={crumbLabel(node, language)}
    >
      {crumbLabel(node, language)}
    </button>
  )

  return (
    <nav aria-label={t('db-constructor.breadcrumb')} title={full} className="mb-1 flex min-w-0 items-center gap-1 text-xs">
      {visible.map((node, index) => (
        <span key={node.id} className="flex min-w-0 items-center gap-1">
          {index === 1 && hidden.length > 0 && (
            <>
              <Popover>
                <PopoverTrigger asChild>
                  <Button type="button" variant="ghost" size="sm" className="h-6 px-1.5 text-xs" aria-label={t('db-constructor.breadcrumb-full')}>
                    …
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-64 p-2">
                  <p className="mb-2 text-xs text-muted-foreground">{t('db-constructor.breadcrumb-full')}</p>
                  <ol className="space-y-1">
                    {path.map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          className="w-full truncate text-left text-sm hover:underline disabled:no-underline"
                          disabled={item.id === nodeId}
                          onClick={() => onOpen(item.id)}
                        >
                          {crumbLabel(item, language)}
                        </button>
                      </li>
                    ))}
                  </ol>
                </PopoverContent>
              </Popover>
              <span className="text-muted-foreground" aria-hidden>/</span>
            </>
          )}
          {crumb(node, node.id === nodeId)}
          {index < visible.length - 1 && <span className="text-muted-foreground" aria-hidden>/</span>}
        </span>
      ))}
    </nav>
  )
}
