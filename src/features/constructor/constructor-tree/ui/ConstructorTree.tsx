import {
    hotkeysCoreFeature,
    selectionFeature,
    syncDataLoaderFeature,
    type FeatureImplementation,
    type ItemInstance,
} from '@headless-tree/core'
import { useTree } from '@headless-tree/react'
import { FolderTree, Search, Settings2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSelector } from 'react-redux'
import type { AdminPanelNode, AdminPanelNodeRequest } from '../../../../entities/admin/model/types'
import { selectSession } from '../../../../entities/session'
import { cn } from '../../../../shared/lib/utils'
import { Button } from '../../../../shared/ui/button'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '../../../../shared/ui/dialog'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '../../../../shared/ui/dropdown-menu'
import { Input } from '../../../../shared/ui/input'
import { ConstructorScaleControl, useConstructorScale } from '../../constructor-scale'
import { constructorNodePath, searchConstructorTree } from '../model/tree-search'
import { useConstructorTreeState } from '../model/use-constructor-tree-state'
import { ConstructorTreeNode, TreeMatchText } from './ConstructorTreeNode'
import TreeNodeFormDialog from './TreeNodeFormDialog'
import { visibleCrossLinkSegments } from '../../../../shared/ui/tree-links/tree-cross-links'

type TreeNodeData = number

interface Props {
    nodes: AdminPanelNode[]
    mode?: 'single' | 'multiple'
    selectedIds?: number[]
    onSelect?: (nodeId: number) => void
    onEdit?: (node: AdminPanelNode, body: AdminPanelNodeRequest) => void
    onDelete?: (node: AdminPanelNode) => void
    onCreate?: (body: AdminPanelNodeRequest) => void
    canCreate?: boolean
    canUpdate?: boolean
    canDelete?: boolean
    className?: string
    organizationId: number
    onOpen?: (nodeId: number, tabId?: number) => void
    onResetLayout?: () => void
}

const ConstructorTree = ({
    nodes = [],
    selectedIds = [],
    onSelect,
    onEdit,
    onDelete,
    onCreate,
    canCreate = true,
    canUpdate = true,
    canDelete = true,
    className = '',
    organizationId,
    onOpen,
    onResetLayout,
}: Props) => {
    const { t, i18n } = useTranslation()
    const currentLang = i18n.language === 'ru' ? 'ru' : 'en'
    const userId = useSelector(selectSession).subjectId

    const [currentNodes, setCurrentNodes] = useState<AdminPanelNode[]>(nodes)
    const [forceUpdateKey, setForceUpdateKey] = useState(0)
    const [query, setQuery] = useState('')
    const [hoveredNodeId, setHoveredNodeId] = useState<number | null>(null)
    const [searchExpanded, setSearchExpanded] = useState<number[] | null>(null)
    const treeState = useConstructorTreeState(userId, organizationId, currentNodes)
    const [scaleViewport, setScaleViewport] = useState<HTMLDivElement | null>(null)
    const scaleContentRef = useRef<HTMLDivElement>(null)
    const scale = useConstructorScale('constructor-tree', scaleViewport, organizationId)
    const search = useMemo(
        () => searchConstructorTree(currentNodes, query, currentLang),
        [currentNodes, query, currentLang],
    )
    const searching = query.trim().length > 0
    const displayedExpanded = searching ? (searchExpanded ?? search.expandIds) : treeState.expandedIds
    const expandedItemIds = useMemo(() => displayedExpanded.map(String), [displayedExpanded])
    const expansionRef = useRef({ searching, displayedExpanded, setSearchExpanded, setExpandedIds: treeState.setExpandedIds })
    useEffect(() => {
        expansionRef.current = { searching, displayedExpanded, setSearchExpanded, setExpandedIds: treeState.setExpandedIds }
    }, [searching, displayedExpanded, setSearchExpanded, treeState.setExpandedIds])
    const fitTree = () => {
        const content = scaleContentRef.current
        if (!scaleViewport || !content) return
        const previousZoom = content.style.zoom
        const previousWidth = content.style.width
        const previousMinWidth = content.style.minWidth
        content.style.zoom = '100%'
        content.style.width = 'max-content'
        content.style.minWidth = '0px'
        const needed = content.scrollWidth
        content.style.zoom = previousZoom
        content.style.width = previousWidth
        content.style.minWidth = previousMinWidth
        if (needed > 0) scale.setPercent((scaleViewport.clientWidth / needed) * 100)
    }

    if (currentNodes !== nodes) {
        setCurrentNodes(nodes)
        setForceUpdateKey((prev) => prev + 1)
    }

    const { nodesMap, rootIds } = useMemo(() => {
        const map = new Map<number, AdminPanelNode>()
        currentNodes.forEach(node => {
            map.set(node.id, node)
        })

        const roots = currentNodes
            .filter(node => node.parent === null || !map.has(node.parent))
            .map(node => node.id)

        return { nodesMap: map, rootIds: roots }
    }, [currentNodes])

    const [dialogState, setDialogState] = useState<{
        open: boolean
        mode: 'create' | 'edit'
        node?: AdminPanelNode
        parentNode?: AdminPanelNode
    }>({
        open: false,
        mode: 'create',
    })

    const [deleteDialogState, setDeleteDialogState] = useState<{
        open: boolean
        node?: AdminPanelNode
    }>({
        open: false,
    })

    if (dialogState.open && dialogState.mode === 'create' && !canCreate) {
        setDialogState({ open: false, mode: 'create' })
    }
    if (dialogState.open && dialogState.mode === 'edit' && !canUpdate) {
        setDialogState({ open: false, mode: 'edit' })
    }
    if (deleteDialogState.open && !canDelete) {
        setDeleteDialogState({ open: false })
    }

    const handleOpenCreateDialog = useCallback((parentNode?: AdminPanelNode) => {
        setDialogState({
            open: true,
            mode: 'create',
            parentNode,
        })
    }, [])

    const handleOpenEditDialog = useCallback((node: AdminPanelNode) => {
        setDialogState({
            open: true,
            mode: 'edit',
            node,
        })
    }, [])

    const handleCloseDialog = useCallback(() => {
        setDialogState({
            open: false,
            mode: 'create',
        })
    }, [])

    const handleOpenDeleteDialog = useCallback((node: AdminPanelNode) => {
        setDeleteDialogState({
            open: true,
            node,
        })
    }, [])

    const handleCloseDeleteDialog = useCallback(() => {
        setDeleteDialogState({
            open: false,
        })
    }, [])

    const handleConfirmCreate = useCallback(async (formData: { name_ru: string; name_en: string; related_groups: string[]; parent?: string }) => {
        await onCreate?.({
            name_ru: formData.name_ru,
            name_en: formData.name_en,
            parent: formData.parent ? Number(formData.parent) : dialogState.parentNode?.id || 0,
            organization: dialogState.parentNode?.organization || currentNodes[0]?.organization || 0,
            related_groups: formData.related_groups.map(Number) || [],
        })
        handleCloseDialog()
    }, [onCreate, dialogState.parentNode, currentNodes, handleCloseDialog])

    const handleConfirmEdit = useCallback(async (formData: { name_ru: string; name_en: string; related_groups: string[]; parent?: string }) => {
        if (dialogState.node) {
            await onEdit?.(dialogState.node, {
                name_ru: formData.name_ru,
                name_en: formData.name_en,
                organization: dialogState.node.organization,
                parent: formData.parent ? Number(formData.parent) : 0,
                related_groups: formData.related_groups.map(Number) || [],
            })
            handleCloseDialog()
        }
    }, [onEdit, dialogState.node, handleCloseDialog])

    const handleConfirmDelete = useCallback(() => {
        if (deleteDialogState.node) {
            onDelete?.(deleteDialogState.node)
            handleCloseDeleteDialog()
        }
    }, [onDelete, deleteDialogState.node, handleCloseDeleteDialog])

    const getItemName = useCallback((item: ItemInstance<TreeNodeData>) => {
        const node = nodesMap.get(item.getItemData())
        if (!node) return ''
        return currentLang === 'ru' ? node.name_ru : node.name_en
    }, [nodesMap, currentLang])

    const isItemFolder = useCallback((item: ItemInstance<TreeNodeData>) => {
        const node = nodesMap.get(item.getItemData())
        if (!node) return false
        return currentNodes.some(child => child.parent === node.id)
    }, [nodesMap, currentNodes])

    const getChildren = useCallback((itemId: string) => {
        if (itemId === '__root__') {
            return rootIds.map(id => id.toString())
        }
        const nodeId = Number(itemId)
        const children = currentNodes.filter(node => node.parent === nodeId)
        return children.map(child => child.id.toString())
    }, [currentNodes, rootIds])

    const dataLoader = useMemo(() => ({
        getItem: (itemId: string) => {
            if (itemId === '__root__') return 0
            return Number(itemId) as TreeNodeData
        },
        getChildren,
    }), [getChildren])

    const customClickBehavior: FeatureImplementation = useMemo(() => ({
        itemInstance: {
            getProps: ({ tree, item, prev }) => ({
                ...prev?.(),
                onDoubleClick: (e: MouseEvent) => {
                    e.stopPropagation()
                    if (item.isFolder()) {
                        if (item.isExpanded()) {
                            item.collapse()
                        } else {
                            item.expand()
                        }
                    }
                },
                onClick: () => {
                    const selectedItemId = item.getItemMeta().itemId
                    tree.setSelectedItems([selectedItemId])
                    item.setFocused()

                    if (selectedItemId) {
                        onSelect?.(Number(selectedItemId))
                    }
                },
            }),
        },
    }), [onSelect])

    const tree = useTree<TreeNodeData>({
        rootItemId: '__root__',
        getItemName,
        isItemFolder,
        dataLoader,
        state: { expandedItems: expandedItemIds },
        features: [
            syncDataLoaderFeature,
            selectionFeature,
            hotkeysCoreFeature,
            customClickBehavior,
        ],
        setExpandedItems: (updater) => {
            const mode = expansionRef.current
            const current = mode.displayedExpanded.map(String)
            const next = typeof updater === 'function' ? updater(current) : updater
            const ids = next.map(Number).filter((id) => Number.isInteger(id) && id > 0)
            const unchanged = ids.length === mode.displayedExpanded.length
                && ids.every((id, index) => id === mode.displayedExpanded[index])
            if (unchanged) return
            if (mode.searching) mode.setSearchExpanded(ids)
            else mode.setExpandedIds(ids)
        },
    })

    const folderIds = useMemo(
        () => currentNodes.filter((node) => currentNodes.some((child) => child.parent === node.id)).map((node) => node.id),
        [currentNodes],
    )
    const allNodesCount = currentNodes.length
    const selectedId = selectedIds[0]
    const pathIds = useMemo(() => {
        if (!selectedId) return new Set<number>()
        return new Set(constructorNodePath(currentNodes, selectedId).slice(0, -1).map((node) => node.id))
    }, [currentNodes, selectedId])

    const handleToggle = useCallback((item: { isExpanded: () => boolean; expand: () => void; collapse: () => void }) => {
        if (item.isExpanded()) item.collapse()
        else item.expand()
    }, [])

    const resetTree = () => {
        setQuery('')
        setSearchExpanded(null)
        treeState.reset()
        scale.setPercent(scale.defaultPercent)
        onResetLayout?.()
    }

    useEffect(() => {
        tree.rebuildTree()
    }, [forceUpdateKey, tree])

    useEffect(() => {
        if (!selectedIds.length) return
        tree.setSelectedItems(selectedIds.map(String))
    }, [selectedIds, forceUpdateKey, tree])

    const savedExpanded = treeState.expandedIds
    const persistExpanded = treeState.setExpandedIds
    useEffect(() => {
        if (searching || selectedId == null) return
        const ancestors = constructorNodePath(currentNodes, selectedId).slice(0, -1).map((node) => node.id)
        const missing = ancestors.filter((id) => !savedExpanded.includes(id))
        if (missing.length > 0) persistExpanded([...savedExpanded, ...missing])
    }, [searching, selectedId, currentNodes, savedExpanded, persistExpanded])

    const openHit = (nodeId: number, tabId?: number) => {
        if (onOpen) onOpen(nodeId, tabId)
        else onSelect?.(nodeId)
    }

    const visibleItems = tree.getItems().filter(item => nodesMap.has(item.getItemData())
        && (!searching || search.visibleNodeIds.includes(item.getItemData())))
    const crossLinks = visibleCrossLinkSegments(visibleItems.map(item => ({
        id: item.getItemData(), depth: item.getItemMeta().level,
    })), currentNodes, 24)

    return (
        <>
            <div className={cn("flex h-full min-h-0 w-full min-w-0 flex-col", className)}>
                {allNodesCount > 0 && (
                    <div className="mb-2 shrink-0 space-y-2 border-b border-border/50 px-2 py-1">
                        <div className="relative">
                            <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
                            <Input
                                value={query}
                                onChange={(event) => {
                                    setQuery(event.target.value)
                                    setSearchExpanded(null)
                                }}
                                placeholder={t('db-constructor.search-tree')}
                                aria-label={t('db-constructor.search-tree')}
                                className="h-8 pl-7 text-xs"
                            />
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                    <Button type="button" variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" aria-label={t('db-constructor.tree-menu')}>
                                        <Settings2 className="h-3.5 w-3.5" />
                                        {t('db-constructor.tree-menu')}
                                    </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="start" className="w-56">
                                    <DropdownMenuItem disabled={folderIds.length === 0} onClick={() => treeState.setExpandedIds(folderIds)}>
                                        {t('buttons.expand-all')}
                                    </DropdownMenuItem>
                                    <DropdownMenuItem disabled={folderIds.length === 0} onClick={() => treeState.setExpandedIds([])}>
                                        {t('buttons.collapse-all')}
                                    </DropdownMenuItem>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem onClick={() => scale.setPercent(scale.defaultPercent)}>
                                        {t('db-constructor.reset-tree-scale')}
                                    </DropdownMenuItem>
                                    <DropdownMenuItem onClick={resetTree}>
                                        {t('db-constructor.reset-tree-settings')}
                                    </DropdownMenuItem>
                                </DropdownMenuContent>
                            </DropdownMenu>
                            <ConstructorScaleControl scale={scale} surface="tree" canFit={allNodesCount > 0} onFit={fitTree} />
                        </div>
                        {searching && search.hits.length > 0 && (
                            <ul className="max-h-36 space-y-1 overflow-auto pb-1" aria-label={t('db-constructor.search-results')}>
                                {search.hits.map((hit) => (
                                    <li key={`${hit.kind}-${hit.nodeId}-${hit.tabId ?? 0}-${hit.fieldId ?? 0}`}>
                                        <button
                                            type="button"
                                            className="flex w-full min-w-0 flex-col rounded px-1 py-0.5 text-left hover:bg-accent"
                                            onClick={() => openHit(hit.nodeId, hit.tabId)}
                                        >
                                            <span className="truncate text-xs font-medium">
                                                <TreeMatchText text={hit.label} query={query} />
                                            </span>
                                            {hit.path.length > 0 && (
                                                <span className="truncate text-[11px] text-muted-foreground">{hit.path.join(' / ')}</span>
                                            )}
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                        {searching && search.hits.length === 0 && (
                            <p className="pb-2 text-xs text-muted-foreground">{t('db-constructor.search-empty')}</p>
                        )}
                    </div>
                )}

                {allNodesCount === 0 ? (
                    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 py-12 text-center">
                        <FolderTree className="h-12 w-12 text-muted-foreground/50 mb-3" />
                        <p className="text-muted-foreground">
                            {t('admin-page.no-nodes-available')}
                        </p>
                        {canCreate ? (
                            <Button type="button" variant="outline" onClick={() => handleOpenCreateDialog()}>
                                {t('admin-page.create-node')}
                            </Button>
                        ) : (
                            <p className="text-sm text-muted-foreground">{t('admin-page.no-schema-create')}</p>
                        )}
                    </div>
                ) : (
                    <div ref={setScaleViewport} className="min-h-0 min-w-0 w-full flex-1 overflow-x-auto overflow-y-auto" aria-label={t('db-constructor.tree-label')}>
                        <div
                            ref={scaleContentRef}
                            className="flex w-max min-w-full flex-col"
                            style={{
                                zoom: `${scale.percent}%`,
                                width: 'max-content',
                                minWidth: `max(${10000 / scale.percent}%, max-content)`,
                            }}
                        >
                        <div {...tree.getContainerProps()} className="flex w-max min-w-full flex-col">
                            {visibleItems.map((item: ItemInstance<TreeNodeData>) => {
                                const nodeId = item.getItemData()
                                const node = nodesMap.get(nodeId)
                                const level = item.getItemMeta().level

                                if (!node) return null
                                if (searching && !search.visibleNodeIds.includes(node.id)) return null

                                return (
                                    <ConstructorTreeNode
                                        key={`${item.getId()}-${forceUpdateKey}`}
                                        item={item}
                                        node={node}
                                        nodes={currentNodes}
                                        crossLinks={crossLinks.get(node.id) ?? []}
                                        activeNodeId={hoveredNodeId}
                                        onActiveNodeChange={setHoveredNodeId}
                                        visibleNodeIds={searching ? search.visibleNodeIds : undefined}
                                        query={query}
                                        onPath={pathIds.has(node.id)}
                                        onToggle={handleToggle}
                                        onEdit={canUpdate ? () => handleOpenEditDialog(node) : undefined}
                                        onDelete={canDelete && level > 0 ? () => handleOpenDeleteDialog(node) : undefined}
                                        onCreate={canCreate ? () => handleOpenCreateDialog(node) : undefined}
                                    />
                                )
                            })}
                        </div>
                        </div>
                    </div>
                )}
            </div>
            <TreeNodeFormDialog
                open={dialogState.open}
                onOpenChange={handleCloseDialog}
                mode={dialogState.mode}
                node={dialogState.node}
                parentNode={dialogState.parentNode}
                allNodes={currentNodes}
                onConfirm={dialogState.mode === 'create' ? handleConfirmCreate : handleConfirmEdit}
                isLoading={false}
            />

            <Dialog open={deleteDialogState.open} onOpenChange={handleCloseDeleteDialog}>
                <DialogContent className="sm:max-w-[425px]">
                    <DialogHeader>
                        <DialogTitle>{t('admin-page.delete-node-title')}</DialogTitle>
                        <DialogDescription>
                            {deleteDialogState.node && (
                                <p>
                                    {t('admin-page.delete-node-warning')}
                                </p>
                            )}
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button variant="outline" onClick={handleCloseDeleteDialog}>
                            {t('buttons.cancel')}
                        </Button>
                        <Button
                            variant="destructive"
                            onClick={handleConfirmDelete}
                        >
                            {t('buttons.delete')}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    )
}

export default ConstructorTree
