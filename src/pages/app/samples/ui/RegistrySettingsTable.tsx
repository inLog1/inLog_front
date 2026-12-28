import type { ReactNode } from 'react'
import { useSortable } from '@dnd-kit/sortable'
import { GripVertical, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '../../../../shared/ui/button'
import { TableCell, TableRow } from '../../../../shared/ui/table'
import { settingsDragHeadClass } from './use-registry-settings-sensors'

export function SortableSettingsGroup({ id, dragLabel, disabled, children }: { id: string; dragLabel: string; disabled?: boolean; children: (drag: { attributes: ReturnType<typeof useSortable>['attributes']; listeners: ReturnType<typeof useSortable>['listeners'] }) => ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id, disabled })
  return (
    <section
      ref={setNodeRef}
      aria-label={dragLabel}
      style={{ transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined, transition, position: 'relative', zIndex: isDragging ? 1 : undefined }}
      className={isDragging ? 'rounded-lg bg-card shadow-lg' : undefined}
    >
      {children({ attributes, listeners })}
    </section>
  )
}

export function SortableSettingsRow({ id, dragLabel, disabled, children }: { id: string; dragLabel: string; disabled?: boolean; children: ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id, disabled })
  return (
    <TableRow
      ref={setNodeRef}
      style={{ transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined, transition, position: 'relative', zIndex: isDragging ? 1 : undefined }}
      className={isDragging ? 'bg-card shadow-lg' : undefined}
    >
      <TableCell className={settingsDragHeadClass}>
        <Button type="button" variant="ghost" size="icon" className="h-8 w-8 touch-none cursor-grab" disabled={disabled} aria-label={dragLabel} {...attributes} {...listeners}>
          <GripVertical className="h-4 w-4" />
        </Button>
      </TableCell>
      {children}
    </TableRow>
  )
}

export function RegistrySettingsDeleteButton({ label, disabled, disabledReason, onClick }: { label: string; disabled?: boolean; disabledReason?: string; onClick: () => void }) {
  const { t } = useTranslation()
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="h-8 w-8"
      disabled={disabled}
      aria-label={disabled && disabledReason ? disabledReason : t('samples.settings.delete-item', { name: label })}
      title={disabled ? disabledReason : undefined}
      onClick={onClick}
    >
      <Trash2 className={`h-4 w-4 ${disabled ? 'text-muted-foreground' : 'text-destructive'}`} />
    </Button>
  )
}
