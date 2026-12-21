import { useTranslation } from 'react-i18next'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "../../../../shared/ui/accordion"

import { AlertCircle, RefreshCcw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { makeSelectAdminPanelNodes } from '../../../../entities/admin'
import { adminApi, useGetAdminPanelGroupsQuery, useGetAdminPanelNodeByIdQuery } from '../../../../entities/admin/model/adminSlice'
import type { AdminPanelGroup, AdminPanelNode } from '../../../../entities/admin/model/types'
import { ConstructorScaledPanel } from '../../constructor-scale'
import { Button } from '../../../../shared/ui/button'
import ConstructorNodeProvider from '../model/ConstructorNodeContext'
import { ConstructorBreadcrumbs } from './ConstructorBreadcrumbs'
import ConstructorNodeConnections from './ConstructorNodeConnections'
import ConstructorNodeDetailsSkeleton from './ConstructorNodeDetailsSkeleton'
import ConstructorTableWrapper from './ConstructorTableWrapper'
import ConstructorTabs from './ConstructorTabs'

export interface ColumnConfig {
    key: string
    title: {
        en: string
        ru: string
    }
    dataIndex: string
    inputType: AdminPanelGroup['type']
    width?: number
}

export interface DataItem {
    key: string
    [key: string]: any
}


interface Props {
    nodeId: number
    addTab: (body: {
        name_en: string
        name_ru: string
        related_structure_elements?: number[]
        report_tab_mode?: 'paths' | 'columns'
    }) => Promise<unknown>
    updateTab: (tab: {
        id: number
        name_en: string
        name_ru: string
        related_structure_elements?: number[]
        report_tab_mode?: 'paths' | 'columns'
    }) => Promise<unknown>
    deleteTab: (tabId: number) => void
    updateNode: (node: AdminPanelNode) => void
    organizationId: number
    canReadRecords: boolean
    access: {
        schemaCreate: boolean
        schemaUpdate: boolean
        schemaDelete: boolean
        recordsRead: boolean
        recordsCreate: boolean
        recordsUpdate: boolean
        recordsDelete: boolean
    }
    onOpenNode?: (nodeId: number, tabId?: number) => void
}

const ConstructorNodeDetails = (props: Props) => {
    const { nodeId, addTab, updateTab, deleteTab, updateNode, organizationId, canReadRecords, access, onOpenNode } = props
    const { t, i18n } = useTranslation()
    const currentLang = i18n.language === 'ru' ? 'ru' : 'en'
    const dispatch = useDispatch()

    const nodes = useSelector(makeSelectAdminPanelNodes(organizationId!))

    const nodeQuery = useGetAdminPanelNodeByIdQuery({ organizationId: organizationId!, nodeId }, { skip: !organizationId || !nodeId })
    const currentNode = nodeQuery.currentData
    const isLoading = nodeQuery.isLoading
    const isFetching = nodeQuery.isFetching
    const isError = nodeQuery.isError

    const groupsQuery = useGetAdminPanelGroupsQuery({
        group: nodeId,
        organizationId: organizationId,
    }, {
        skip: !nodeId || !organizationId
    })
    const groups = groupsQuery.currentData
    const isGroupsLoading = groupsQuery.isLoading
    const isGroupsFetching = groupsQuery.isFetching

    const handleUpdateNodeConnections = (node: AdminPanelNode) => {
        updateNode(node)
    }

    const [readyNodeId, setReadyNodeId] = useState<number | null>(null)
    const [tableAddRowSlot, setTableAddRowSlot] = useState<HTMLDivElement | null>(null)

    useEffect(() => {
        if (currentNode?.id === nodeId && !isFetching && !isGroupsFetching) {
            setReadyNodeId(nodeId)
        }
    }, [currentNode?.id, nodeId, isFetching, isGroupsFetching])

    const showSkeleton =
        readyNodeId !== nodeId ||
        isLoading ||
        isGroupsLoading ||
        !currentNode ||
        currentNode.id !== nodeId

    if (showSkeleton) {
        return <ConstructorNodeDetailsSkeleton />
    }
    if (isError) {
        return (
            <div className="h-full flex flex-col gap-4 items-center justify-center">
                <AlertCircle className="h-4 w-4" />
                {t('errors.error-loading-node')}
                <Button variant="outline" size="sm" onClick={() => {
                    dispatch(adminApi.util.invalidateTags(['Nodes', 'Node']))
                }}>
                    <RefreshCcw className="h-4 w-4" onClick={() => {
                        dispatch(adminApi.util.invalidateTags(['Nodes', 'Node']))
                    }} />
                    {t('buttons.refresh')}
                </Button>
            </div>
        )
    }

    return (
        <ConstructorNodeProvider nodeId={nodeId} groups={groups || []} organizationId={organizationId} canReadRecords={canReadRecords}>
        <div className="flex h-full min-h-0 min-w-0 flex-col">
            {onOpenNode && (
                <ConstructorBreadcrumbs nodes={nodes} nodeId={nodeId} onOpen={onOpenNode} />
            )}
            <ConstructorScaledPanel
                organizationId={organizationId}
                header={<h1 className="break-words text-2xl font-bold">{currentNode?.[`name_${currentLang}`]}</h1>}
            >
            <Accordion
                type="multiple"
                className="mt-2"
                defaultValue={['table', 'tabs', 'relatives']}
            >
                <AccordionItem value="table">
                    <AccordionTrigger
                        actions={<div ref={setTableAddRowSlot} className="flex shrink-0 items-center pr-2" />}
                    >
                        {t('admin-page.table')}
                    </AccordionTrigger>
                    <AccordionContent>
                        <ConstructorTableWrapper
                            groups={groups || []}
                            access={access}
                            isShowTitle={false}
                            addRowButtonContainer={tableAddRowSlot}
                            data={
                                {
                                    entityId: currentNode?.id || 0,
                                    name_en: currentNode?.name_en || '',
                                    name_ru: currentNode?.name_ru || '',
                                    organizationId: currentNode?.organization || 0,
                                    type: 'group'
                                }} />

                    </AccordionContent>
                </AccordionItem>
                <AccordionItem value="relatives">
                    <AccordionTrigger>{t('admin-page.relatives')}</AccordionTrigger>
                    <AccordionContent>
                        <ConstructorNodeConnections
                            node={currentNode!}
                            nodes={nodes}
                            groups={groups || []}
                            disabled={!access.schemaUpdate}
                            onChange={handleUpdateNodeConnections}
                        />
                    </AccordionContent>
                </AccordionItem>
                <AccordionItem value="tabs">
                    <AccordionTrigger>{t('admin-page.tabs')}</AccordionTrigger>
                    <AccordionContent>
                        <ConstructorTabs
                            node={currentNode}
                            addTab={addTab}
                            updateTab={updateTab}
                            deleteTab={deleteTab}
                            organizationId={organizationId}
                            access={access}
                            onOpenNode={onOpenNode}
                        />
                    </AccordionContent>
                </AccordionItem>

            </Accordion>
            </ConstructorScaledPanel>
        </div>
        </ConstructorNodeProvider>
    )
}

export default ConstructorNodeDetails
