import {
    hotkeysCoreFeature,
    selectionFeature,
    syncDataLoaderFeature
} from '@headless-tree/core'
import { useTree } from '@headless-tree/react'
import { visibleCrossLinkSegments } from '../../../../shared/ui/tree-links/tree-cross-links'
import { ChevronsUpDown, FolderTree } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useDispatch } from 'react-redux'
import { toast } from 'sonner'
import type { AppDispatch } from '../../../../app/store/store'
import { adminApi } from '../../../../entities/admin/model/adminSlice'
import type { AdminPanelGroup, AdminPanelNode, AdminPanelNodeTab } from '../../../../entities/admin/model/types'
import { cn } from '../../../../shared/lib/utils'
import { Button } from '../../../../shared/ui/button'
import { Checkbox } from '../../../../shared/ui/checkbox'
import ReportTreeNode from './ReportTreeNode'
import { removeReportNode, reportNodeAvailable } from '../../connected/original/report-paths'
import { validReportTabs } from '../../connected/original/report-tab-availability'

type TreeNodeData = number

interface Props {
    className?: string
    nodes: AdminPanelNode[]
    /** Same open folders as the constructor tree for this person and organization. */
    expandedIds: number[]
    onExpandedChange: (ids: number[]) => void
    createReport: (data: { nodes: AdminPanelNode[], tabs: AdminPanelNodeTab[], columns: AdminPanelGroup[] }) => void
    selection?: { nodes: AdminPanelNode[]; tabs: AdminPanelNodeTab[]; columns: AdminPanelGroup[] }
    actionLabel?: string
    canGenerate?: boolean
}

const ReportTree = ({
    nodes = [],
    expandedIds,
    onExpandedChange,
    createReport,
    selection,
    actionLabel,
    canGenerate = true,
    className = '',
}: Props) => {
    const { t, i18n } = useTranslation()
    const dispatch = useDispatch<AppDispatch>()
    const currentLang = i18n.language === 'ru' ? 'ru' : 'en'
    const [currentNodes, setCurrentNodes] = useState<AdminPanelNode[]>(nodes)
    const [forceUpdateKey, setForceUpdateKey] = useState(0)
    const [selectedNodes, setSelectedNodes] = useState<AdminPanelNode[]>([])
    const [selectedTabs, setSelectedTabs] = useState<AdminPanelNodeTab[]>([])
    const [selectedColumns, setSelectedColumns] = useState<AdminPanelGroup[]>([])
    const [isDisabledCreateReport, setIsDisabledCreateReport] = useState(false)

    const [isSelectAllEntities, setSelectAllEntities] = useState(false)
    const [selectAllBusy, setSelectAllBusy] = useState(false)

    useEffect(() => {
        if (!selection) return
        setSelectedNodes(selection.nodes)
        setSelectedTabs(selection.tabs)
        setSelectedColumns(selection.columns)
        const nodeIds = new Set(selection.nodes.map(node => node.id))
        const tabIds = new Set(selection.tabs.map(tab => tab.id))
        const fieldIds = new Set(selection.columns.map(column => column.id))
        setSelectAllEntities(nodes.length > 0 && nodes.every(node => nodeIds.has(node.id)
            && (node.structure_element_fields ?? []).every(field => fieldIds.has(field.id))
            && (node.pre_made_structure_elements ?? []).every(tab => tabIds.has(tab.id)
                && (tab.structure_element_fields ?? []).every(field => fieldIds.has(field.id)))))
    }, [selection, nodes])

    useEffect(() => {
        setCurrentNodes(nodes)
        setForceUpdateKey(prev => prev + 1)
    }, [nodes])

    useEffect(() => {
        if (selectedNodes.length === 0 && selectedTabs.length === 0 && selectedColumns.length === 0) {
            setIsDisabledCreateReport(true)
        } else {
            setIsDisabledCreateReport(false)
        }
    }, [selectedNodes, selectedTabs, selectedColumns, createReport])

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

    const getItemName = useCallback((item: any) => {
        const node = nodesMap.get(item.getItemData())
        if (!node) return ''
        return currentLang === 'ru' ? node.name_ru : node.name_en
    }, [nodesMap, currentLang])

    const isItemFolder = useCallback((item: any) => {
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
            if (itemId === '__root__') return null as any
            return Number(itemId) as TreeNodeData
        },
        getChildren,
    }), [getChildren])

    const expansionRef = useRef({ expandedIds, onExpandedChange })
    useEffect(() => {
        expansionRef.current = { expandedIds, onExpandedChange }
    }, [expandedIds, onExpandedChange])
    const expandedItemIds = useMemo(() => expandedIds.map(String), [expandedIds])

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
        ],
        setExpandedItems: (updater) => {
            const mode = expansionRef.current
            const current = mode.expandedIds.map(String)
            const next = typeof updater === 'function' ? updater(current) : updater
            const ids = next.map(Number).filter((id) => Number.isInteger(id) && id > 0)
            const unchanged = ids.length === mode.expandedIds.length
                && ids.every((id, index) => id === mode.expandedIds[index])
            if (unchanged) return
            mode.onExpandedChange(ids)
        },
    })

    const folderIds = useMemo(
        () => currentNodes.filter((node) => currentNodes.some((child) => child.parent === node.id)).map((node) => node.id),
        [currentNodes],
    )
    const allExpanded = folderIds.length > 0 && folderIds.every((id) => expandedIds.includes(id))

    const toggleAllNodes = useCallback(() => {
        onExpandedChange(allExpanded ? [] : folderIds)
    }, [allExpanded, folderIds, onExpandedChange])

    const handleToggle = useCallback((item: any) => {
        if (item.isExpanded()) item.collapse()
        else item.expand()
    }, [])

    const handleNodeSelect = useCallback((node: AdminPanelNode, checked: boolean) => {
        setSelectAllEntities(false)
        if (checked) {
            setSelectedNodes(prev => {
                const targetNode = prev.find(n => n.id === node.id)
                if (targetNode) return prev
                const result = [...prev, node]
                return result
            })
        } else {
            const remainingIds = removeReportNode(currentNodes, selectedNodes, node.id)
            const remainingNodes = selectedNodes.filter(item => remainingIds.has(item.id))
            const remainingTabs = validReportTabs(currentNodes, remainingNodes, selectedTabs)
            const tabIds = new Set(remainingTabs.map(tab => tab.id))
            setSelectedNodes(remainingNodes)
            setSelectedTabs(remainingTabs)
            setSelectedColumns(prev => prev.filter(column => remainingIds.has(column.parent_node ?? column.group) && (!column.parent_tab || tabIds.has(column.parent_tab))))
        }
    }, [currentNodes, selectedNodes, selectedTabs])

    const handleTabSelect = useCallback((tab: AdminPanelNodeTab, checked: boolean, nodeId: number) => {
        setSelectAllEntities(false)
        if (checked) {
            setSelectedTabs(prev => {
                const targetTab = prev.find(t => t.id === tab.id)
                if (targetTab) return prev
                const result = [...prev, { ...tab, parent_node: nodeId }]
                return result
            })
        } else {
            const remaining = validReportTabs(currentNodes, selectedNodes, selectedTabs.filter(item => item.id !== tab.id))
            const tabIds = new Set(remaining.map(item => item.id))
            setSelectedTabs(remaining)
            setSelectedColumns(prev => prev.filter(column => !column.parent_tab || tabIds.has(column.parent_tab)))
        }
    }, [currentNodes, selectedNodes, selectedTabs])

    const handleColumnSelect = useCallback((column: AdminPanelGroup, checked: boolean, nodeId: number) => {
        setSelectAllEntities(false)
        if (checked) {
            setSelectedColumns(prev => {
                const targetColumn = prev.find(c => c.id === column.id)
                if (targetColumn) return prev
                return [...prev, { ...column, parent_node: nodeId }]
            })
        } else {
            setSelectedColumns(prev => {
                return prev.filter(c => c.id !== column.id)
            })
        }
    }, [selectedNodes, selectedTabs])

    const handleCreateReport = useCallback(() => {
        const reportData = {
            nodes: selectedNodes,
            tabs: selectedTabs,
            columns: selectedColumns
        }
        createReport?.(reportData)
    }, [selectedNodes, selectedTabs, selectedColumns, createReport])

    const allNodesCount = currentNodes.length
    const hasFolders = useMemo(() => {
        return currentNodes.some(node =>
            currentNodes.some(child => child.parent === node.id)
        )
    }, [currentNodes])

    const handleSelectAllEntities = useCallback(async () => {
        if (selectAllBusy) return
        if (isSelectAllEntities) {
            setSelectedTabs([])
            setSelectedColumns([])
            setSelectedNodes([])
            setSelectAllEntities(false)
            return
        }
        setSelectAllBusy(true)
        try {
            const groups = await Promise.all(currentNodes.map(async node => {
                const request = dispatch(adminApi.endpoints.getAdminPanelGroups.initiate({ organizationId: node.organization, group: node.id }))
                try { return await request.unwrap() } finally { request.unsubscribe() }
            }))
            const reachable = new Set<number>()
            let grew = true
            while (grew) {
                grew = false
                for (const node of currentNodes) {
                    if (reachable.has(node.id)) continue
                    if (reportNodeAvailable(node, currentNodes, reachable)) {
                        reachable.add(node.id)
                        grew = true
                    }
                }
            }
            const selectedNodeList = currentNodes.filter(node => reachable.has(node.id))
            const candidateTabs = selectedNodeList.flatMap(node => (node.pre_made_structure_elements ?? []).map(tab => ({ ...tab, parent_node: node.id })))
            const nextTabs = validReportTabs(currentNodes, selectedNodeList, candidateTabs)
            const tabIds = new Set(nextTabs.flatMap(tab => tab.id == null ? [] : [tab.id]))
            const nextColumns = groups.flatMap((fields, index) => {
                const node = currentNodes[index]
                if (!node || !reachable.has(node.id)) return []
                return fields.flatMap(field => {
                    if (field.structure_element && !tabIds.has(field.structure_element)) return []
                    return [{ ...field, parent_node: node.id, ...(field.structure_element ? { parent_tab: field.structure_element } : {}) }]
                })
            })
            setSelectedTabs(nextTabs)
            setSelectedColumns(nextColumns)
            setSelectedNodes(selectedNodeList)
            setSelectAllEntities(true)
        } catch {
            toast.error('Не удалось загрузить все поля конструктора.')
        } finally {
            setSelectAllBusy(false)
        }
    }, [currentNodes, dispatch, isSelectAllEntities, selectAllBusy])

    useEffect(() => {
        tree.rebuildTree()
    }, [forceUpdateKey, tree])

    const [hoveredNodeId, setHoveredNodeId] = useState<number | null>(null)
    const visibleItems = tree.getItems().filter(item => nodesMap.has(item.getItemData()))
    const crossLinks = visibleCrossLinkSegments(visibleItems.map(item => ({
        id: item.getItemData(), depth: item.getItemMeta().level,
    })), currentNodes, 24)

    return (
        <div className={cn("flex h-full min-h-0 w-full min-w-0 flex-col", className)}>
            {allNodesCount > 0 && (
                <div className="mb-2 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border/50 p-2">
                    <div className="flex items-center gap-2">
                        {hasFolders && (
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={toggleAllNodes}
                            className="h-7 gap-1 text-xs"
                            title={allExpanded ? t('buttons.collapse-all') : t('buttons.expand-all')}
                        >
                            <ChevronsUpDown className="h-3.5 w-3.5" />
                            <span>
                                {allExpanded ? t('buttons.collapse-all') : t('buttons.expand-all')}
                            </span>
                        </Button>
                        )}
                    </div>
                    <div className="flex items-center gap-2 cursor-pointer" onClick={() => void handleSelectAllEntities()}>
                        <Checkbox
                            checked={isSelectAllEntities}
                            disabled={selectAllBusy}
                            className='cursor-pointer'
                        />
                        <span className="text-xs font-medium">
                            {t('buttons.select-all')}
                        </span>
                    </div>
                    <Button
                        variant="default"
                        size="sm"
                        onClick={handleCreateReport}
                        className="h-7 gap-1 text-xs"
                        disabled={!canGenerate || isDisabledCreateReport}
                        title={canGenerate ? undefined : t('admin-page.no-report-generate')}
                    >
                        {actionLabel ?? t('buttons.create-report')}
                    </Button>
                </div>
            )}
            {allNodesCount > 0 && !canGenerate && (
                <p className="shrink-0 px-2 pb-2 text-xs text-muted-foreground">{t('admin-page.no-report-generate')}</p>
            )}

            {allNodesCount === 0 ? (
                <div className="flex min-h-0 flex-1 flex-col items-center justify-center py-12 text-center">
                    <FolderTree className="h-12 w-12 text-muted-foreground/50 mb-3" />
                    <p className="text-muted-foreground">
                        {t('admin-page.no-nodes-available')}
                    </p>
                </div>
            ) : (
                <div className="min-h-0 min-w-0 w-full flex-1 overflow-auto">
                    <div {...tree.getContainerProps()} className="w-full min-w-0 space-y-0.5">
                        {visibleItems.map((item: any) => {
                            const nodeId = item.getItemData()
                            const node = nodesMap.get(nodeId)
                            const isChecked = selectedNodes.some(n => n.id === nodeId)

                            if (!node) return null

                            return (
                                <ReportTreeNode
                                    item={item}
                                    key={`${item.getId()}-${forceUpdateKey}`}
                                    node={node}
                                    nodes={nodes}
                                    crossLinks={crossLinks.get(nodeId) ?? []}
                                    activeNodeId={hoveredNodeId}
                                    onActiveNodeChange={setHoveredNodeId}
                                    isChecked={isChecked}
                                    selectedNodes={selectedNodes}
                                    selectedTabs={selectedTabs}
                                    selectedColumns={selectedColumns}
                                    onToggle={handleToggle}
                                    onNodeChange={handleNodeSelect}
                                    onTabSelect={handleTabSelect}
                                    onColumnSelect={handleColumnSelect}
                                />
                            )
                        })}
                    </div>
                </div>
            )}
        </div>
    )
}

export default ReportTree
