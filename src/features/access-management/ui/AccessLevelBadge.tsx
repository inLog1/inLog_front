import { useTranslation } from 'react-i18next'
import { cn } from '../../../shared/lib/utils'
import type { SectionAccessLevel } from '../model/section-access'

const COLORS: Record<SectionAccessLevel, string> = {
  none: 'bg-muted text-muted-foreground',
  read: 'bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-100',
  full: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100',
  custom: 'bg-violet-100 text-violet-900 dark:bg-violet-950 dark:text-violet-100',
}

export function AccessLevelBadge({ level, count, title }: { level: SectionAccessLevel; count?: number; title?: string }) {
  const { t } = useTranslation()
  return (
    <span title={title} className={cn('inline-flex rounded-full px-2 py-1 text-xs font-medium', COLORS[level])}>
      {t(`access.levels.${level}`)}
      {count == null ? null : ` · ${count}`}
    </span>
  )
}
