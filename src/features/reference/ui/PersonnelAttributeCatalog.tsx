import { GroupSourceAttributes } from './GroupSourceAttributes'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useGetDirectoriesQuery, useGetPersonnelConfigQuery } from '../../../entities/personnel'
import { resolvedStructure } from '../../../entities/personnel/model/structure'
import { Input } from '../../../shared/ui/input'
import { Button } from '../../../shared/ui/button'
import type { PersonnelConfig, PersonnelField } from '../../../entities/personnel/model/types'
import { PersonnelAttributeEditor } from './PersonnelAttributeEditor'
import { AttributeConstraintCell } from './AttributeConstraintCell'
import { PageState } from '../../../shared/ui/page'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../../shared/ui/table'

/** A catalog view of the saved personnel schema. Field ids and values stay in their original storage. */
export function PersonnelAttributeCatalog({ organizationId, groupId, query, onQuery }: {
  organizationId: number
  groupId: string | null
  query: string
  onQuery: (query: string) => void
}) {
  const { t } = useTranslation()
  const result = useGetPersonnelConfigQuery({ organizationId })
  const sources = useGetDirectoriesQuery({ organizationId })
  const [editing, setEditing] = useState<{ config: PersonnelConfig; field: PersonnelField } | null>(null)
  if (result.isLoading) return <PageState kind="loading" description={t('directories.loading')} />
  if (result.isError) return <PageState kind="error" description={t('personnel.errors.generic')} />
  const config = result.currentData?.config
  if (!config) return <PageState kind="empty" description={t('personnel.missing')} />
  const { blocks, fields } = resolvedStructure(config)
  const group = blocks.find((block) => block.id === groupId)
  const needle = query.trim().toLowerCase()
  const rows = fields.filter((field) => (!groupId || field.blockId === groupId) && (!needle || field.label.toLowerCase().includes(needle))).sort((a, b) => a.order - b.order)
  const hasSourceRows = sources.currentData?.directories.some((directory) => !directory.archived && directory.attributeGroupId && (groupId ? directory.attributeGroupId === groupId : blocks.some((block) => block.id === directory.attributeGroupId)) && directory.fields.some((attribute) => !attribute.archived && attribute.label.toLowerCase().includes(needle) && !rows.some((field) => field.origin?.type === 'attribute' && field.origin.attributeId === attribute.id)))
  return <div className="space-y-3">
    <h3 className="flex h-8 items-center text-sm font-semibold">{group?.label ?? t('directories.sections.personnel')}</h3>
    <Input value={query} onChange={(event) => onQuery(event.target.value)} placeholder={t('directories.catalog.search-attribute')} aria-label={t('directories.catalog.search-attribute')} />
    {rows.length === 0 ? hasSourceRows ? null : <PageState kind="empty" description={t('directories.catalog.empty-attributes')} /> : <Table>
      <TableHeader><TableRow>
        <TableHead>{t('directories.catalog.columns.group')}</TableHead>
        <TableHead>{t('directories.catalog.columns.name')}</TableHead>
        <TableHead>{t('directories.catalog.columns.type')}</TableHead>
        <TableHead>{t('directories.catalog.columns.required')}</TableHead>
        <TableHead>{t('directories.catalog.columns.constraints')}</TableHead>
        <TableHead>{t('directories.catalog.columns.status')}</TableHead>
      </TableRow></TableHeader>
      <TableBody>{rows.map((field) => <TableRow key={field.id} className={result.currentData?.permissions?.structure ? 'cursor-pointer' : undefined} onClick={() => { if (result.currentData?.permissions?.structure) setEditing({ config, field }) }}>
        <TableCell>{blocks.find((block) => block.id === field.blockId)?.label ?? t('personnel.constructor.no-block')}</TableCell>
        <TableCell className="font-medium">{result.currentData?.permissions?.structure ? <Button type="button" variant="link" className="h-auto justify-start p-0 text-left" onClick={() => setEditing({ config, field })}>{field.label}</Button> : field.label}</TableCell>
        <TableCell>{t(`personnel.types.${field.type}`)}</TableCell>
        <TableCell>{t(field.required ? 'directories.value-yes' : 'directories.value-no')}</TableCell>
        <TableCell><AttributeConstraintCell field={field} /></TableCell>
        <TableCell>{t(field.archived ? 'directories.catalog.state-archived' : field.visible ? 'directories.catalog.state-active' : 'personnel.constructor.hidden-title')}</TableCell>
      </TableRow>)}</TableBody>
    </Table>}
    <GroupSourceAttributes organizationId={organizationId} groupIds={groupId ? [groupId] : blocks.map((block) => block.id)} usedIds={fields.filter((field) => !groupId || field.blockId === groupId).flatMap((field) => field.origin?.type === 'attribute' ? [field.origin.attributeId] : [])} query={query} />
    {editing ? <PersonnelAttributeEditor key={`${editing.config.organizationId}:${editing.field.id}`} config={editing.config} field={editing.field} onClose={() => setEditing(null)} /> : null}
  </div>
}
