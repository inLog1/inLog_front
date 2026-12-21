import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import {
    useAddAdminPanelGroupMutation,
    useAddAdminPanelRowMutation,
    useDeleteAdminPanelGroupMutation,
    useDeleteAdminPanelRowMutation,
    useLazyPreviewConstructorRecordDeletionQuery,
    useListConstructorRecordOptionsQuery,
    useUpdateAdminPanelGroupMutation,
    useUpdateAdminPanelRowMutation
} from "../../../../entities/admin/model/adminSlice";
import { directoryRef, previewFailureBlocksDelete } from "../../../../entities/admin/model/constructor-refs";
import type { AdminPanelGroup, AdminPanelRowRequest } from "../../../../entities/admin/model/types";
import { useGetDirectoriesQuery, useGetDirectoryQuery } from "../../../../entities/personnel";
import { constructorDirectoryHref } from "../../constructor-tree/model/directory-href";
import { errorsHandler } from "../../../../shared/lib/errors-handler";
import { Button } from "../../../../shared/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "../../../../shared/ui/dialog";
import ConstructorTable from "../../constructor-table/ui/ConstructorTable";
import type { ColumnConfig } from "../../constructor-table/model/types";
import { useConstructorNodeContext } from "../model/ConstructorNodeContext";

interface DataItem {
    key: string
    [key: string]: any
}

function relatedOptionLabel(id: number, label: string): string {
    const name = label.trim()
    if (/^\d+\s+—\s+/.test(name)) return name
    if (!name || name === `#${id}`) return String(id)
    return `${id} — ${name}`
}


interface Props {
    groups: AdminPanelGroup[]
    data: {
        entityId: number
        name_en: string
        name_ru: string
        organizationId: number
        type: 'group' | 'structure_element'
    }
    isShowTitle?: boolean
    addRowButtonContainer?: HTMLElement | null
    access: {
        schemaCreate: boolean
        schemaUpdate: boolean
        schemaDelete: boolean
        recordsRead: boolean
        recordsCreate: boolean
        recordsUpdate: boolean
        recordsDelete: boolean
    }
    /** Called after a record create, update or delete has been confirmed by the API. */
    onRecordsChanged?: () => void
}

const ConstructorTableWrapper = ({ groups, data, isShowTitle = true, addRowButtonContainer = null, access, onRecordsChanged }: Props) => {
    const [titleAddRowSlot, setTitleAddRowSlot] = useState<HTMLDivElement | null>(null)
    const { t } = useTranslation()
    const directoryList = useGetDirectoriesQuery({ organizationId: data.organizationId })
    const directoryHref = directoryList.data?.permissions.read
        ? (directoryId: string) => constructorDirectoryHref(data.organizationId, directoryId)
        : undefined
    const visibleGroups = useMemo(
        () => data.type === 'group' ? groups.filter((group) => !group.structure_element) : groups,
        [data.type, groups],
    )

    const tableCoumns = useMemo(() => (visibleGroups || []).map((group: AdminPanelGroup) => ({
        key: group.id.toString(),
        title: {
            en: group.name_en,
            ru: group.name_ru,
        },
        inputType: group.type,
        dropdownOptions: group.dropdown_choices,
        directoryId: group.directory_id,
        relationMatchSourceKey: group.relation_match_source_field_id ? String(group.relation_match_source_field_id) : undefined,
        relationMatchTargetKey: group.relation_match_target_field_id ? String(group.relation_match_target_field_id) : undefined,
        relationMatchTargetKeys: (group.relation_match_target_field_ids?.length
            ? group.relation_match_target_field_ids
            : group.relation_match_target_field_id ? [group.relation_match_target_field_id] : []
        ).map(String),
        relation: Boolean(group.relation_target_id || group.relation_target_ids?.length),
        automaticId: group.type === 'integer'
            && !group.relation_target_id
            && !(group.relation_target_ids?.length)
            && (group.name_en === 'Identifier' || group.name_ru === 'ID' || group.name_ru === 'Идентификатор'),
        width: 100,
    })), [visibleGroups])

    const [addAdminPanelGroupMutation] = useAddAdminPanelGroupMutation()
    const [updateAdminPanelRow] = useUpdateAdminPanelRowMutation()
    const [deleteAdminPanelGroupMutation] = useDeleteAdminPanelGroupMutation()
    const [updateAdminPanelGroupMutation] = useUpdateAdminPanelGroupMutation()
    const [addAdminPanelRow] = useAddAdminPanelRowMutation()
    const [deleteAdminPanelRow] = useDeleteAdminPanelRowMutation()


    const { nodeId, tableRowsData, refetchRows } = useConstructorNodeContext()


    const onEdit = async (column: ColumnConfig) => {
        let toastId: string | undefined
        try {
            toastId = toast.loading(t('notice-list.updating-group')) as string
            await updateAdminPanelGroupMutation({
                organizationId: data.organizationId,
                groupId: Number(column.key),
                body: {
                    name_en: column.title.en,
                    name_ru: column.title.ru,
                    [data.type]: data.entityId,
                    type: column.inputType,
                    directory_id: column.directoryId ?? undefined,
                }
            }).unwrap()
            toast.success(t('notice-list.group-updated'))
        } catch (error) {
            errorsHandler(error, t)
        } finally {
            toast.dismiss(toastId)
        }
    }

    const onCreate = async (column: ColumnConfig) => {
        let toastId: string | undefined
        try {
            toastId = toast.loading(t('notice-list.creating-group')) as string
            await addAdminPanelGroupMutation({
                organizationId: data.organizationId,
                body: {
                    name_en: column.title.en,
                    name_ru: column.title.ru,
                    // structure_element: node.id, 
                    [data.type]: data.entityId,
                    type: column.inputType,
                    dropdown_choices: column.directoryId ? undefined : column.dropdownOptions,
                    directory_id: column.directoryId ?? null,
                }
            }).unwrap()
            toast.success(t('notice-list.group-created'))
        } catch (error) {
            errorsHandler(error, t)
            throw error
        } finally {
            toast.dismiss(toastId)
        }
    }
    const onDelete = async (columnKey: string) => {
        let toastId: string | undefined
        try {
            toastId = toast.loading(t('notice-list.deleting-group')) as string
            await deleteAdminPanelGroupMutation({
                organizationId: data.organizationId,
                groupId: Number(columnKey)
            }).unwrap()
            toast.success(t('notice-list.group-deleted'))
        } catch (error) {
            errorsHandler(error, t)
        } finally {
            toast.dismiss(toastId)
        }
    }

    const onSaveRow = async (row: AdminPanelRowRequest['data']) => {
        let toastId: string | undefined
        try {
            toastId = toast.loading(t('notice-list.saving-row')) as string
            await addAdminPanelRow({
                organizationId: data.organizationId,
                body: {
                    data: row,
                    group: nodeId ?? 0,
                    structure_element: data.type === 'structure_element' ? data.entityId : undefined
                }
            }).unwrap()
            await refetchRows()
            onRecordsChanged?.()
            toast.success(t('notice-list.row-saved'))
        } catch (error) {
            errorsHandler(error, t)
            throw error
        } finally {
            toast.dismiss(toastId)
        }
    }

    const onEditRow = async (rowKey: string, body: AdminPanelRowRequest['data']) => {
        let toastId: string | undefined
        try {
            toastId = toast.loading(t('notice-list.editing-row')) as string
            await updateAdminPanelRow({
                organizationId: data.organizationId,
                rowId: Number(rowKey),
                body: {
                    data: body,
                    group: nodeId ?? 0,
                    structure_element: data.type === 'structure_element' ? data.entityId : undefined
                }
            }).unwrap()
            await refetchRows()
            onRecordsChanged?.()
            toast.success(t('notice-list.row-edited'))
        } catch (error) {
            errorsHandler(error, t)
            throw error
        } finally {
            toast.dismiss(toastId)
        }
    }

    const [previewDeletion] = useLazyPreviewConstructorRecordDeletionQuery()
    const [pendingDelete, setPendingDelete] = useState<{ rowId: string; confirm: string; dependents: Array<{ id: number; label: string }> } | null>(null)
    const [optionItems, setOptionItems] = useState<Record<string, ColumnConfig['optionItems']>>({})

    const onDeleteRow = async (rowId: string) => {
        try {
            const preview = await previewDeletion({ organizationId: data.organizationId, rowId: Number(rowId) }).unwrap()
            if (preview.dependents.length > 0) {
                setPendingDelete({ rowId, confirm: preview.confirm, dependents: preview.dependents })
                return
            }
        } catch (error) {
            const status = typeof error === 'object' && error && 'status' in error
                ? (error as { status?: unknown }).status
                : null
            if (previewFailureBlocksDelete(typeof status === 'number' || typeof status === 'string' ? status : null)) {
                toast.error(t('db-constructor.dependents-unavailable'))
                return
            }
        }
        let toastId: string | undefined
        try {
            toastId = toast.loading(t('notice-list.deleting-row')) as string
            await deleteAdminPanelRow({
                organizationId: data.organizationId,
                rowId: Number(rowId),
            }).unwrap()
            await refetchRows()
            onRecordsChanged?.()
            toast.success(t('notice-list.row-deleted'))
        } catch (error) {
            errorsHandler(error, t)
            throw error
        } finally {
            toast.dismiss(toastId)
        }
    }

    const confirmDelete = async () => {
        if (!pendingDelete) return
        let toastId: string | undefined
        try {
            toastId = toast.loading(t('notice-list.deleting-row')) as string
            await deleteAdminPanelRow({
                organizationId: data.organizationId,
                rowId: Number(pendingDelete.rowId),
                confirm: pendingDelete.confirm,
            }).unwrap()
            await refetchRows()
            onRecordsChanged?.()
            setPendingDelete(null)
            toast.success(t('notice-list.row-deleted'))
        } catch (error) {
            errorsHandler(error, t)
            setPendingDelete(null)
        } finally {
            toast.dismiss(toastId)
        }
    }

    const tableRows = useMemo(() => {
        if (!tableRowsData) return []

        const rowsById = new Map<string, DataItem>()

        Object.entries(tableRowsData).forEach(([fieldName, responseKeyValues]) => {
            const targetColumn = tableCoumns.find(
                (column) => column.title?.en === fieldName || column.title?.ru === fieldName
            )
            if (!targetColumn?.key || !Array.isArray(responseKeyValues)) return

            responseKeyValues.forEach((item) => {
                const rowKey = item?.id != null ? String(item.id) : ''
                if (!rowKey) return

                const existing = rowsById.get(rowKey) ?? { key: rowKey }
                existing[targetColumn.key] = item.value
                rowsById.set(rowKey, existing)
            })
        })

        return Array.from(rowsById.values())
    }, [tableRowsData, tableCoumns])

    const columnsWithOptions = useMemo(() => tableCoumns.map((column) => ({
        ...column,
        optionItems: optionItems[column.key],
    })), [optionItems, tableCoumns])

    return (
        <div >
            {visibleGroups.map((group) => (
                group.directory_id ? (
                    <DirectoryOptions
                        key={group.id}
                        organizationId={data.organizationId}
                        columnKey={String(group.id)}
                        directoryId={group.directory_id}
                        onOptions={setOptionItems}
                    />
                ) : (group.relation_target_ids?.length || group.relation_target_id) ? (
                    <RecordOptions
                        key={group.id}
                        organizationId={data.organizationId}
                        columnKey={String(group.id)}
                        nodeIds={group.relation_target_ids?.length ? group.relation_target_ids : [group.relation_target_id ?? 0]}
                        tabId={group.relation_target_tab_id}
                        onOptions={setOptionItems}
                    />
                ) : null
            ))}
            {isShowTitle && (
                <div className="mb-2 flex items-center justify-between gap-2">
                    <h4 className="min-w-0 text-sm font-semibold">{t('admin-page.table')}</h4>
                    <div ref={setTitleAddRowSlot} className="flex shrink-0 items-center" />
                </div>
            )}
            {!access.recordsRead && (
                <p className="mb-2 text-sm text-muted-foreground">{t('admin-page.no-records-read')}</p>
            )}
            <ConstructorTable
                addRowButtonContainer={isShowTitle ? titleAddRowSlot : addRowButtonContainer}
                initialColumns={columnsWithOptions}
                initialRows={access.recordsRead ? tableRows : []}
                organizationId={data.organizationId}
                permissions={{
                    columnCreate: access.schemaCreate,
                    columnUpdate: access.schemaUpdate,
                    columnDelete: access.schemaDelete,
                    rowCreate: access.recordsCreate,
                    rowUpdate: access.recordsUpdate,
                    rowDelete: access.recordsDelete,
                }}
                onCreate={onCreate}
                onDelete={onDelete}
                onEdit={onEdit}
                onSaveRow={onSaveRow}
                onEditRow={onEditRow}
                onDeleteRow={onDeleteRow}
                directoryHref={directoryHref}
            />
            <Dialog open={pendingDelete != null} onOpenChange={(open) => { if (!open) setPendingDelete(null) }}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{t('db-constructor.dependents-title')}</DialogTitle>
                    </DialogHeader>
                    <p className="text-sm text-muted-foreground">{t('db-constructor.dependents-body')}</p>
                    <ul className="list-disc pl-5 text-sm">
                        {pendingDelete?.dependents.map((item) => (
                            <li key={item.id}>{item.label}</li>
                        ))}
                    </ul>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setPendingDelete(null)}>{t('db-constructor.cancel-delete')}</Button>
                        <Button type="button" variant="destructive" onClick={() => { void confirmDelete() }}>{t('db-constructor.confirm-delete')}</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    )
}

function DirectoryOptions({
    organizationId,
    columnKey,
    directoryId,
    onOptions,
}: {
    organizationId: number
    columnKey: string
    directoryId: string
    onOptions: (update: (current: Record<string, ColumnConfig['optionItems']>) => Record<string, ColumnConfig['optionItems']>) => void
}) {
    const query = useGetDirectoryQuery({ organizationId, directoryId })
    useEffect(() => {
        const detail = query.data
        if (detail) {
            onOptions((current) => ({
                ...current,
                [columnKey]: detail.records.map((record) => ({
                    value: directoryRef(record.id),
                    label: record.label,
                    archived: record.archived,
                })),
            }))
        } else if (query.isError) {
            onOptions((current) => ({ ...current, [columnKey]: [] }))
        }
    }, [columnKey, onOptions, query.data, query.isError])
    return null
}

function RecordOptions({
    organizationId,
    columnKey,
    nodeIds,
    tabId,
    onOptions,
}: {
    organizationId: number
    columnKey: string
    nodeIds: number[]
    tabId?: number | null
    onOptions: (update: (current: Record<string, ColumnConfig['optionItems']>) => Record<string, ColumnConfig['optionItems']>) => void
}) {
    const [parts, setParts] = useState<Record<number, NonNullable<ColumnConfig['optionItems']>>>({})
    const signature = nodeIds.join(',')
    useEffect(() => {
        const ids = signature.length === 0 ? [] : signature.split(',').map(Number)
        if (ids.some((id) => parts[id] == null)) return
        const merged = ids.flatMap((id) => parts[id] ?? [])
        onOptions((current) => ({ ...current, [columnKey]: merged }))
    }, [columnKey, onOptions, parts, signature])
    return (
        <>
            {nodeIds.map((nodeId) => (
                <RecordOptionsPart
                    key={nodeId}
                    organizationId={organizationId}
                    nodeId={nodeId}
                    tabId={tabId}
                    onPart={(items) => setParts((current) => ({ ...current, [nodeId]: items }))}
                />
            ))}
        </>
    )
}

function RecordOptionsPart({
    organizationId,
    nodeId,
    tabId,
    onPart,
}: {
    organizationId: number
    nodeId: number
    tabId?: number | null
    onPart: (items: NonNullable<ColumnConfig['optionItems']>) => void
}) {
    const query = useListConstructorRecordOptionsQuery({ organizationId, nodeId, tabId })
    const onPartRef = useRef(onPart)
    useEffect(() => {
        onPartRef.current = onPart
    }, [onPart])
    useEffect(() => {
        if (query.isError) {
            onPartRef.current([])
            return
        }
        if (!query.data) return
        onPartRef.current(query.data.map((record) => ({
            value: `@record:${record.id}`,
            label: relatedOptionLabel(record.id, record.label),
            fieldValues: record.values,
        })))
    }, [query.data, query.isError])
    return null
}

export default ConstructorTableWrapper;