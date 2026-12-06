import ConstructorTableWrapper from "./ConstructorTableWrapper"

import { useMemo } from "react"
import { useTranslation } from "react-i18next"
import { useSelector } from "react-redux"
import type { AdminPanelNodeTab } from "../../../../entities/admin/model/types"
import { makeSelectAdminPanelNodes } from "../../../../entities/admin"
import { useGetAdminPanelGroupsQuery } from "../../../../entities/admin/model/adminSlice"
import { TabsContent } from "../../../../shared/ui/tabs"
import { tabRelationLinks } from "../model/relation-links"
import { ConstructorRelationLinks } from "./ConstructorRelationLinks"

interface Props {
    tab: AdminPanelNodeTab
    organizationId: number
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

const ConstructorTab = ({ tab, organizationId, access, onOpenNode }: Props) => {
    const { i18n } = useTranslation()
    const language = i18n.language === 'ru' ? 'ru' : 'en'
    const nodes = useSelector(makeSelectAdminPanelNodes(organizationId))
    const links = useMemo(() => tabRelationLinks(tab, nodes, language), [tab, nodes, language])
    const { data: groups } = useGetAdminPanelGroupsQuery({
        structure_element: tab.id,
        organizationId: organizationId,
    }, {
        skip: !tab.id
    })

    return (
        <TabsContent key={tab.id} value={tab.id!.toString()}>
            <div className="p-4 flex flex-col gap-6">
                {onOpenNode && links.length > 0 && (
                    <ConstructorRelationLinks links={links} onOpen={(link) => onOpenNode(link.nodeId, link.tabId)} />
                )}
                <ConstructorTableWrapper
                    groups={groups || []}
                    access={access}
                    data={{
                        entityId: tab.id!,
                        name_en: tab.name_en,
                        name_ru: tab.name_ru,
                        organizationId: organizationId,
                        type: 'structure_element'
                    }}
                />
            </div>
        </TabsContent>
    )
}
export default ConstructorTab;