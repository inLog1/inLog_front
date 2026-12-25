import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useGetDirectoriesQuery, useUpdateDirectoryDefinitionMutation } from '../../../entities/personnel'
import type { DirectoryField } from '../../../entities/personnel/model/types'
import type { DirectoryView } from '../../../entities/personnel/model/personnelApi'
import { AttributeEditorDialog } from './AttributeEditorDialog'
import { AttributeConstraintCell } from './AttributeConstraintCell'
import { Button } from '../../../shared/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../../shared/ui/table'

export function GroupSourceAttributes({ organizationId, groupIds, usedIds, query }: { organizationId: number; groupIds: string[]; usedIds: string[]; query: string }) {
  const { t } = useTranslation()
  const result = useGetDirectoriesQuery({ organizationId })
  const [update] = useUpdateDirectoryDefinitionMutation()
  const [editing, setEditing] = useState<{ directory: DirectoryView; field: DirectoryField } | null>(null)
  const directories = result.currentData?.directories ?? []
  const rows = directories.filter((directory) => !directory.archived && directory.attributeGroupId && groupIds.includes(directory.attributeGroupId)).flatMap((directory) => directory.fields.filter((field) => !usedIds.includes(field.id) && !field.archived && field.label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())).map((field) => ({ directory, field })))
  if (!rows.length) return null
  return <><Table><TableHeader><TableRow>{['name', 'type', 'required', 'constraints'].map((key) => <TableHead key={key}>{t(`directories.catalog.columns.${key}`)}</TableHead>)}</TableRow></TableHeader><TableBody>{rows.map(({ directory, field }) => <TableRow key={field.id}><TableCell><Button variant="link" disabled={!directory.permissions.structure} onClick={() => setEditing({ directory, field })}>{field.label}</Button></TableCell><TableCell>{t(`directories.catalog.types.${field.type}`)}</TableCell><TableCell>{t(field.required ? 'directories.value-yes' : 'directories.value-no')}</TableCell><TableCell><AttributeConstraintCell field={field} /></TableCell></TableRow>)}</TableBody></Table>
    {editing ? <AttributeEditorDialog organizationId={organizationId} directory={editing.directory} field={editing.field} directories={directories} initialDirectoryId={editing.directory.id} onClose={() => setEditing(null)} onSubmit={async (directory, fields) => { await update({ directoryId: directory.id, body: { organizationId, expectedRevision: directory.revision, title: directory.title, description: directory.description, archived: directory.archived, fields } }).unwrap() }} /> : null}
  </>
}
