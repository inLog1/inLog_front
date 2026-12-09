import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus, Users, X } from 'lucide-react'
import { avatarIndex, personInitials } from '../../../../entities/personnel'
import type { SchemePerson } from '../../model/org-scheme'
import { Button } from '../../../../shared/ui/button'
import { cn } from '../../../../shared/lib/utils'

const AVATAR_CLASS = [
  'bg-emerald-100 text-emerald-800',
  'bg-sky-100 text-sky-800',
  'bg-violet-100 text-violet-800',
  'bg-amber-100 text-amber-900',
  'bg-rose-100 text-rose-800',
]

export function OrgDepartmentPanel({
  name,
  people,
  headcountVisible,
  canAdd,
  onClose,
  onOpenEmployee,
  onAddEmployee,
}: {
  name: string
  people: SchemePerson[]
  headcountVisible: boolean
  canAdd: boolean
  onClose: () => void
  onOpenEmployee: (id: string) => void
  onAddEmployee: () => void
}) {
  const { t } = useTranslation()
  const [scope, setScope] = useState<'direct' | 'nested'>('nested')
  const directCount = people.filter((person) => person.direct).length
  const nestedCount = people.length
  const shown = scope === 'direct' ? people.filter((person) => person.direct) : people
  return (
    <aside className="flex h-full max-h-full min-h-0 w-full shrink-0 flex-col overflow-hidden rounded-xl border border-border bg-card" aria-label={t('orgStructure.canvas.employees')}>
      <header className="flex items-start gap-2 border-b border-border px-4 py-3">
        <Users className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold">{t('orgStructure.canvas.employees')}</h2>
            {headcountVisible ? (
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums text-muted-foreground">{nestedCount}</span>
            ) : null}
          </div>
        </div>
        <Button type="button" size="icon" variant="ghost" className="size-7 shrink-0" aria-label={t('buttons.close')} onClick={onClose}>
          <X className="size-4" />
        </Button>
      </header>
      <p className="px-4 pt-3 text-sm text-muted-foreground">{name}</p>
      {canAdd ? (
        <div className="px-4 pt-3">
          <Button type="button" variant="outline" className="w-full" onClick={onAddEmployee}>
            <Plus className="size-4" />
            {t('corporation.add-employee')}
          </Button>
        </div>
      ) : null}
      {headcountVisible ? (
        <div className="flex flex-wrap gap-1 px-4 py-3">
          <ScopeButton active={scope === 'direct'} label={t('orgStructure.canvas.direct')} count={directCount} onClick={() => setScope('direct')} />
          <ScopeButton active={scope === 'nested'} label={t('orgStructure.canvas.with-children')} count={nestedCount} onClick={() => setScope('nested')} />
        </div>
      ) : (
        <p className="px-4 py-3 text-sm text-muted-foreground">{t('orgStructure.metrics-hidden')}</p>
      )}
      {headcountVisible ? (
        shown.length === 0 ? (
          <p className="px-4 pb-4 text-sm text-muted-foreground">{t('orgStructure.canvas.no-employees')}</p>
        ) : (
          <ul className="min-h-0 flex-1 overflow-y-auto pb-2">
            {shown.map((person) => {
              const lines = [person.position, person.departmentName || person.workplaceName].filter(Boolean)
              return (
                <li key={person.id}>
                  <button type="button" className="flex w-full items-start gap-3 px-4 py-2 text-left hover:bg-accent" onClick={() => onOpenEmployee(person.id)}>
                    <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold', AVATAR_CLASS[avatarIndex(person.name)])}>
                      {personInitials(person.name)}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{person.name}</span>
                      {lines.map((line, index) => (
                        <span key={`${index}:${line}`} className="block truncate text-xs text-muted-foreground">{line}</span>
                      ))}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )
      ) : null}
    </aside>
  )
}

function ScopeButton({ active, label, count, onClick }: { active: boolean; label: string; count: number; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={cn('rounded-md px-2.5 py-1.5 text-xs', active ? 'bg-accent text-foreground' : 'text-muted-foreground hover:bg-accent/60')}
      onClick={onClick}
    >
      {label} — {count}
    </button>
  )
}
