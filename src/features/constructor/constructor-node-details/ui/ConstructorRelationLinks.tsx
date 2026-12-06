import { useTranslation } from 'react-i18next'
import type { ConstructorRelationKind, ConstructorRelationLink } from '../model/relation-links'
import { Button } from '../../../../shared/ui/button'

const KIND_KEY: Record<ConstructorRelationKind, string> = {
  parent: 'db-constructor.relation-parent',
  child: 'db-constructor.relation-child',
  structural: 'db-constructor.relation-structural',
  tab: 'db-constructor.relation-tab',
}

export function ConstructorRelationLinks({
  links,
  onOpen,
}: {
  links: ConstructorRelationLink[]
  onOpen: (link: ConstructorRelationLink) => void
}) {
  const { t } = useTranslation()
  if (links.length === 0) return null
  return (
    <ul className="mt-3 space-y-1">
      {links.map((link) => (
        <li key={`${link.kind}-${link.nodeId}-${link.tabId ?? 'node'}`} className="flex items-center gap-2 text-sm">
          <span className="w-28 shrink-0 text-xs text-muted-foreground">{t(KIND_KEY[link.kind])}</span>
          <span className="min-w-0 flex-1 truncate" title={link.label}>{link.label}</span>
          <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => onOpen(link)}>
            {t('db-constructor.open-node')}
          </Button>
        </li>
      ))}
    </ul>
  )
}
