import { registryColumnWidth, registryPinnedOffsets } from '../model/registry-columns'
import { sampleCatalogLabel } from '../model/catalog-sync'
import { ImageIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import {
  displaySampleStage,
  sampleInspectionStoredValue,
  sampleStageStoredValue,
  type Sample,
  type VisibleSampleTreeRow,
} from '../../../../entities/sample'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../../../shared/ui/table'
import { SampleTreeToggle } from './SampleTreeToggle'
import { SampleInspectionBadge, SampleStatusBadge } from './SampleBadges'
import { SampleRowActionsMenu } from './SampleRowActionsMenu'
import type { SampleRegistryField } from '../model/registry-config'
import { registryCellValue, registryCellText, type RegistrySort } from '../model/registry-export'
import { displaySampleDirectoryValue } from '../model/catalog-fields'

const registryCellPadding = 'px-3'
const registryIdCellPadding = 'pl-2 pr-2'
const registryActionsColumnWidth = 88

export type { RegistrySort } from '../model/registry-export'

export function SampleTable({
  rows,
  samples,
  registryFields,
  sort,
  onSortChange,
  hrefFor,
  onOpen,
  onToggle,
  canUpdate,
  onEdit,
  onDelete,
}: {
  rows: readonly VisibleSampleTreeRow[]
  samples: readonly Sample[]
  registryFields: readonly SampleRegistryField[]
  sort: RegistrySort | null
  onSortChange: (fieldId: string) => void
  hrefFor: (sampleId: string) => string
  onOpen: (sampleId: string) => void
  onToggle: (sampleId: string, expanded: boolean) => void
  canUpdate: boolean
  onEdit: (sampleId: string) => void
  onDelete: (sample: Sample) => void
}) {
  const { t } = useTranslation()
  const columns = registryFields.filter(field => field.visible)
  const pinnedOffsets = registryPinnedOffsets(columns)
  const tableWidth = columns.reduce((sum, field) => sum + registryColumnWidth(field), 0) + registryActionsColumnWidth
  const cellProps = (field: SampleRegistryField, header = false) => ({
    style: { width: registryColumnWidth(field), ...(field.pinned ? { position: 'sticky' as const, left: pinnedOffsets.get(field.id) ?? 0, zIndex: header ? 20 : 10, backgroundColor: 'var(--color-card, var(--card))', boxShadow: '1px 0 0 var(--color-border, var(--border))' } : {}) },
  })
  const actionsCellStyle = (header = false) => ({
    width: registryActionsColumnWidth,
    position: 'sticky' as const,
    right: 0,
    zIndex: header ? 20 : 10,
    backgroundColor: 'var(--color-card, var(--card))',
    boxShadow: '-1px 0 0 var(--color-border, var(--border))',
  })
  return (
    <Table className="table-fixed" style={{ width: tableWidth }}>
      <colgroup>
        {columns.map(field => <col key={field.id} style={{ width: registryColumnWidth(field) }} />)}
        <col style={{ width: registryActionsColumnWidth }} />
      </colgroup>
      <TableHeader><TableRow>{columns.map(field => (
        <TableHead {...cellProps(field, true)} key={field.id} className={field.id === 'code' ? registryIdCellPadding : registryCellPadding}>
          {field.sortable ? <button type="button" className="inline-flex items-center gap-1 font-medium hover:text-foreground" onClick={() => onSortChange(field.id)}>{sampleCatalogLabel(field)}{sort?.fieldId === field.id ? (sort.direction === 'asc' ? ' ↑' : ' ↓') : null}</button> : sampleCatalogLabel(field)}
        </TableHead>
      ))}<TableHead style={actionsCellStyle(true)} className={`${registryCellPadding} text-right`}>{t('samples.actions.column')}</TableHead></TableRow></TableHeader>
      <TableBody>{rows.map(row => {
        const item = row.sample
        const parent = item.parentId ? samples.find(sample => sample.id === item.parentId) : undefined
        return <TableRow key={item.id} className={`cursor-pointer ${row.depth > 0 ? 'bg-muted/30' : ''} ${row.matches ? '' : 'text-muted-foreground'}`} onClick={event => {
          if (event.target instanceof Element && event.target.closest('a, button, [role="menu"]')) return
          onOpen(item.id)
        }}>{columns.map(field => {
          const value = registryCellValue(item, field)
          if (field.id === 'code') return <TableCell {...cellProps(field)} key={field.id} className={registryIdCellPadding}>
            <div className="flex min-w-0 items-start gap-1" style={row.depth > 0 ? { paddingLeft: `${Math.min(row.depth, 6) * 16}px` } : undefined}>
              {row.hasChildren ? <SampleTreeToggle expanded={row.expanded} label={t(row.expanded ? 'samples.tree.collapse' : 'samples.tree.expand', { code: item.code })} onToggle={() => onToggle(item.id, row.expanded)} /> : null}
              <div className="min-w-0">
                <Link to={hrefFor(item.id)} className="block min-w-0 truncate font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" title={item.code} onClick={event => event.stopPropagation()}>{value}</Link>
                {item.parentId && row.depth === 0 ? <p className="truncate text-xs text-muted-foreground">{t('samples.tree.child')}{' · '}{parent ? <Link className="underline-offset-4 hover:underline" to={hrefFor(parent.id)} onClick={event => event.stopPropagation()}>{parent.code}</Link> : t('samples.tree.parent-missing')}</p> : null}
              </div>
            </div>
          </TableCell>
          if (field.id === 'photo') return <TableCell {...cellProps(field)} key={field.id} className={registryCellPadding}>{value ? <img src={value} alt="Фото пробы" className="h-8 w-8 rounded-md border border-border object-cover" /> : <span role="img" aria-label="Фото не добавлено" title="Фото не добавлено" className="flex h-8 w-8 items-center justify-center rounded-md border border-border bg-muted/40 text-muted-foreground"><ImageIcon className="h-4 w-4" aria-hidden="true" /></span>}</TableCell>
          if (field.id === 'stage') return <TableCell {...cellProps(field)} key={field.id} className={registryCellPadding}><SampleStatusBadge value={displaySampleStage(((field.directoryId ? displaySampleDirectoryValue(field.directoryId, sampleStageStoredValue(item) ?? '') : item.stage) || undefined) as Sample['stage'] | undefined)} /></TableCell>
          if (field.id === 'inspection') return <TableCell {...cellProps(field)} key={field.id} className={registryCellPadding}><SampleInspectionBadge value={(field.directoryId ? displaySampleDirectoryValue(field.directoryId, sampleInspectionStoredValue(item)) : item.inspection) as typeof item.inspection} /></TableCell>
          const display = registryCellText(item, field, t)
          return <TableCell {...cellProps(field)} key={field.id} className={`truncate ${registryCellPadding}`} title={display}>{display}</TableCell>
        })}<TableCell style={actionsCellStyle()} className={`${registryCellPadding} text-right`} onClick={event => event.stopPropagation()}>
          <SampleRowActionsMenu
            sampleCode={item.code}
            canUpdate={canUpdate}
            onEdit={() => onEdit(item.id)}
            onDelete={() => onDelete(item)}
          />
        </TableCell></TableRow>
      })}</TableBody>
    </Table>
  )
}
