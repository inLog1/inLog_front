import {
    hotkeysCoreFeature,
    selectionFeature,
    syncDataLoaderFeature
} from '@headless-tree/core'
import { useTree } from '@headless-tree/react'
import { ChevronsUpDown, FolderTree } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { AdminPanelGroup, AdminPanelNode, AdminPanelNodeTab } from '../../../../entities/admin/model/types'
import { cn } from '../../../../shared/lib/utils'
import { Button } from '../../../../shared/ui/button'
import { Checkbox } from '../../../../shared/ui/checkbox'
import ReportTreeNode from './ReportTreeNode'

type TreeNodeData = number

interface Props {
    className?: string
    nodes: AdminPanelNode[]
    /** Same open folders as the constructor tree for this person and organization. */
    expandedIds: number[]
    onExpandedChange: (ids: number[]) => void
    createReport: (data: { nodes: AdminPanelNode[], tabs: AdminPanelNodeTab[], columns: AdminPanelGroup[] }) => void
    canGenerate?: boolean
}

const ReportTree = ({
    nodes = [],
    expandedIds,
    onExpandedChange,
    createReport,
    canGenerate = true,
    className = '',
}: Props) => {
    const { t, i18n } = useTranslation()
    const currentLang = i18n.language === 'ru' ? 'ru' : 'en'
    const [currentNodes, setCurrentNodes] = useState<AdminPanelNode[]>(nodes)
    const [forceUpdateKey, setForceUpdateKey] = useState(0)
    const [selectedNodes, setSelectedNodes] = useState<AdminPanelNode[]>([])
    const [selectedTabs, setSelectedTabs] = useState<AdminPanelNodeTab[]>([])
    const [selectedColumns, setSelectedColumns] = useState<AdminPanelGroup[]>([])
    const [isDisabledCreateReport, setIsDisabledCreateReport] = useState(false)

    const [initialTabs, setInitialTabs] = useState<AdminPanelNodeTab[]>([])
    const [initialColumns, setInitialColumns] = useState<AdminPanelGroup[]>([])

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
    }, [selectedNodes, selectedTabs, selectedColumns])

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
        if (checked) {
            setSelectedNodes(prev => {
                const targetNode = prev.find(n => n.id === node.id)
                if (targetNode) return prev
                const result = [...prev, node]
                return result
            })
        } else {
            setSelectedNodes(prev => {
                if (!node.parent) return []
                const childNodes = currentNodes.filter(n => n.parent === node.id)
                const result = prev.filter(n => {
                    if (n.id === node.id) return false
                    if (childNodes.find(child => child.id === n.id)) return false
                    return true
                })
                return result
            })
            const relativeTabs = selectedTabs.filter(t => t.parent_node === node.id)
            const relativeColumns = selectedColumns.filter(c => c.parent_node === node.id)
            if (relativeTabs.length > 0) {
                setSelectedTabs(prev => {
                    return prev.filter(t => relativeTabs.find(tab => tab?.parent_node === t?.id))
                })
            }
            if (relativeColumns.length > 0) {
                setSelectedColumns(prev => {
                    return prev.filter(c => relativeColumns.find(column => column?.parent_node === c?.id))
                })
            }
            if (!node.parent) {
                setSelectedTabs([]);
                setSelectedColumns([]);
            }
        }
    }, [selectedTabs, selectedColumns])

    const handleTabSelect = useCallback((tab: AdminPanelNodeTab, checked: boolean, nodeId: number) => {
        if (checked) {
            setSelectedTabs(prev => {
                const targetTab = prev.find(t => t.id === tab.id)
                if (targetTab) return prev
                const result = [...prev, { ...tab, parent_node: nodeId }]
                return result
            })
        } else {
            setSelectedTabs(prev => {
                return prev.filter(t => t.id !== tab.id)
            })
            const relativeColumns = selectedColumns.filter(c => c?.parent_tab === tab.id)
            if (relativeColumns.length > 0) {
                setSelectedColumns(prev => {
                    return prev.filter(c => relativeColumns.find(column => column?.parent_tab === c?.id))
                })
            }
        }
    }, [selectedNodes, selectedTabs])

    const handleColumnSelect = useCallback((column: AdminPanelGroup, checked: boolean, nodeId: number) => {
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
    }, [selectedNodes, selectedTabs, selectedColumns])

    const allNodesCount = currentNodes.length
    const hasFolders = useMemo(() => {
        return currentNodes.some(node =>
            currentNodes.some(child => child.parent === node.id)
        )
    }, [currentNodes])

    const handleSetInitialTabs = useCallback((tabs: AdminPanelNodeTab[]) => {
        setInitialTabs(prev => [...prev, ...tabs])
    }, [])

    const handleSetInitialColumns = useCallback((columns: AdminPanelGroup[]) => {
        setInitialColumns(prev => [...prev, ...columns])
    }, [])

    const isSelectAllEntities = useMemo(() => {
        return selectedTabs.length === initialTabs.length && selectedColumns.length === initialColumns.length && selectedNodes.length === currentNodes.length
    }, [selectedTabs, selectedColumns, selectedNodes, currentNodes])

    const handleSelectAllEntities = useCallback(() => {
        if (isSelectAllEntities) {
            setSelectedTabs([])
            setSelectedColumns([])
            setSelectedNodes([])
            return
        } else {
            setSelectedTabs(initialTabs)
            setSelectedColumns(initialColumns)
            setSelectedNodes(currentNodes)
        }
    }, [initialTabs, initialColumns, currentNodes, isSelectAllEntities])

    useEffect(() => {
        tree.rebuildTree()
    }, [forceUpdateKey, tree])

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
                    <div className="flex items-center gap-2 cursor-pointer" onClick={handleSelectAllEntities}>
                        <Checkbox
                            checked={isSelectAllEntities}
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
                        {t('buttons.create-report')}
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
                        {tree.getItems().map((item: any) => {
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
                                    isChecked={isChecked}
                                    selectedNodes={selectedNodes}
                                    selectedTabs={selectedTabs}
                                    selectedColumns={selectedColumns}
                                    onToggle={handleToggle}
                                    onNodeChange={handleNodeSelect}
                                    onTabSelect={handleTabSelect}
                                    onColumnSelect={handleColumnSelect}
                                    setInitialTabs={handleSetInitialTabs}
                                    setInitialColumns={handleSetInitialColumns}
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