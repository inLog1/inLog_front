import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { useGetAdminPanelNodesQuery } from '../../../entities/admin/model/adminSlice'
import { Input } from '../../../shared/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../../shared/ui/table'

export function ConstructorAttributeCatalog({ organizationId }: { organizationId: number }) {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const nodes = useGetAdminPanelNodesQuery({ organizationId })
  const nodeRows = nodes.currentData
  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return (nodeRows ?? []).flatMap((node) => {
      const own = (node.structure_element_fields ?? []).map((field) => ({
        id: field.id,
        name: field.name_ru || field.name_en,
        type: field.type,
        node: node.name_ru || node.name_en,
        tab: '',
        directory: field.directory_id ?? '',
        nodeId: node.id,
      }))
      const nested = (node.pre_made_structure_elements ?? []).flatMap((tab) =>
        (tab.structure_element_fields ?? []).map((field) => ({
          id: field.id,
          name: field.name_ru || field.name_en,
          type: field.type,
          node: node.name_ru || node.name_en,
          tab: tab.name_ru || tab.name_en,
          directory: field.directory_id ?? '',
          nodeId: node.id,
        })),
      )
      return [...own, ...nested].filter((row) =>
        !needle
        || row.name.toLowerCase().includes(needle)
        || row.type.toLowerCase().includes(needle)
        || row.node.toLowerCase().includes(needle)
        || row.tab.toLowerCase().includes(needle)
        || row.directory.toLowerCase().includes(needle),
      )
    })
  }, [nodeRows, query])

  if (!nodeRows && (nodes.isLoading || nodes.isFetching)) return <p className="text-sm text-muted-foreground">{t('common.loading')}</p>
  if (nodes.isError || !nodeRows) return <p className="text-sm text-destructive">{t('workspace.section-error')}</p>

  return (
    <div className="flex min-h-0 flex-col gap-3">
      <p className="text-sm text-muted-foreground">{t('db-constructor.read-only')}</p>
      <Input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={t('db-constructor.attributes-search')}
        aria-label={t('db-constructor.attributes-search')}
      />
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('db-constructor.attributes-empty')}</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('directories.catalog.columns.name')}</TableHead>
              <TableHead>{t('directories.column-type')}</TableHead>
              <TableHead>{t('db-constructor.column-node')}</TableHead>
              <TableHead>{t('db-constructor.column-tab')}</TableHead>
              <TableHead>{t('db-constructor.column-directory')}</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell>{row.name}</TableCell>
                <TableCell>{row.type}</TableCell>
                <TableCell>{row.node}</TableCell>
                <TableCell>{row.tab}</TableCell>
                <TableCell>{row.directory}</TableCell>
                <TableCell>
                  <Link className="text-sm underline" to={`/admin/constructor?org=${organizationId}&node=${row.nodeId}`}>
                    {t('db-constructor.open-field')}
                  </Link>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  )
}
