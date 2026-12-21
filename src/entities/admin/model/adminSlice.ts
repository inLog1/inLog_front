import { createApi } from "@reduxjs/toolkit/query/react"
import { baseQuery } from '../../../shared/api/clientApi'
import type { AdminPanelGroup, AdminPanelGroupRequest, AdminPanelNode, AdminPanelNodeRequest, AdminPanelNodeTab, AdminPanelReport, AdminPanelReportRequest, AdminPanelReportTable, AdminPanelRowRequest } from "./types"
import { errorsHandler } from "../../../shared/lib/errors-handler"
import type { ConstructorTemplatePreview } from './constructor-template-preview'

type ConstructorRecordTag = { type: 'ConstructorRecords'; id: string }

function constructorRecordsNodeTag(organizationId: number, nodeId: number): ConstructorRecordTag {
    return { type: 'ConstructorRecords', id: `${organizationId}:${nodeId}` }
}

function constructorRecordsOrgTag(organizationId: number): ConstructorRecordTag {
    return { type: 'ConstructorRecords', id: `org-${organizationId}` }
}

export type ReportTemplateFilterDto = {
    columnId: string
    kind: 'text' | 'number' | 'date' | 'choice' | 'file'
    presence?: 'filled' | 'empty'
    text?: string
    from?: string
    to?: string
    values?: string[]
}

export type ReportTemplateDto = {
    id: string
    organizationId: number
    title: string
    nodeIds: number[]
    tabIds: number[]
    fieldIds: number[]
    filters: ReportTemplateFilterDto[]
    pathId: string | null
    createdAt: string
    updatedAt: string
    revision: number
}

export type ReportTemplateWrite = {
    title: string
    nodeIds: number[]
    tabIds: number[]
    fieldIds: number[]
    filters: ReportTemplateFilterDto[]
    pathId: string | null
}

export const adminApi = createApi({
    reducerPath: 'adminApi',
    baseQuery,
    tagTypes: ['Nodes','Node','NodeTabs','NodeGroups','ConstructorTemplates','ConstructorRecords','ReportTemplates'],
    endpoints: (builder) => ({
        getAdminPanelNodes: builder.query<AdminPanelNode[], { organizationId: number }>({
            query: ({ organizationId }) => `organizations/${organizationId}/structure-element-group/`,
            async onQueryStarted(_, { queryFulfilled }) {
                try {
                    await queryFulfilled
                } catch (error: any) {
                    errorsHandler(error?.error)
                }
            },
            providesTags: ['Nodes']
        }),
        getAdminPanelNodeById: builder.query<AdminPanelNode, { organizationId: number, nodeId: number }>({
            query: ({ organizationId, nodeId }) => `organizations/${organizationId}/structure-element-group/${nodeId}/`,
            async onQueryStarted(_, { queryFulfilled }) {
                try {
                    await queryFulfilled
                } catch (error: any) {
                    errorsHandler(error?.error)
                }
            },
            providesTags: ['Node']
        }),
        addAdminPanelNode: builder.mutation<AdminPanelNode, { organizationId: number, body: AdminPanelNodeRequest }>({
            query: ({ organizationId, body }) => ({
                url: `organizations/${organizationId}/structure-element-group/`,
                method: 'POST',
                body,
            }),
            invalidatesTags: ['Nodes','Node']
        }),
        updateAdminPanelNode: builder.mutation<AdminPanelNode, { organizationId: number, nodeId: number, body: AdminPanelNodeRequest }>({
            query: ({ organizationId, nodeId, body }) => ({
                url: `organizations/${organizationId}/structure-element-group/${nodeId}/`,
                method: 'PATCH',
                body,
            }),
            invalidatesTags: (_result, _error, arg) => ['Node', 'Nodes', 'NodeGroups', constructorRecordsOrgTag(arg.organizationId)],
        }),
        deleteAdminPanelNode: builder.mutation<void, { organizationId: number, nodeId: number }>({
            query: ({ organizationId, nodeId }) => ({
                url: `organizations/${organizationId}/structure-element-group/${nodeId}/`,
                method: 'DELETE',
            }),
            invalidatesTags: ['Nodes']
        }),

        getAdminPanelNodeTabs: builder.query<AdminPanelNodeTab[], { organizationId: number }>({
            query: ({ organizationId }) => `organizations/${organizationId}/structure-element/`,
            async onQueryStarted(_, { queryFulfilled }) {
                try {
                    await queryFulfilled
                } catch (error: any) {
                    errorsHandler(error?.error)
                }
            },
            providesTags: ['NodeTabs','Node']
        }),
        addAdminPanelNodeTab: builder.mutation<AdminPanelNodeTab, { organizationId: number, body: AdminPanelNodeTab  }>({
            query: ({ organizationId, body }) => ({
                url: `organizations/${organizationId}/structure-element/`,
                method: 'POST',
                body: { ...body, organizationId },
            }),
            invalidatesTags: ['NodeTabs','Node','Nodes']
        }),
        updateAdminPanelNodeTab: builder.mutation<AdminPanelNodeTab, { organizationId: number, body: {
            id: number
            name_en: string
            name_ru: string
            group: number
            related_structure_elements?: number[]
            report_tab_mode?: 'paths' | 'columns'
            structure_elements: { id: number, name_en: string, name_ru: string, report_tab_mode?: 'paths' | 'columns' }[]
        } }>({
            query: ({ organizationId, body }) => ({
                url: `organizations/${organizationId}/structure-element/multiple-update/`,
                method: 'PATCH',
                body: { ...body, organizationId, related_structure_elements: body.related_structure_elements || [] },
            }),
            invalidatesTags: ['NodeTabs','Node','Nodes']
        }),
        deleteAdminPanelNodeTab: builder.mutation<void, { organizationId: number, tabId: number }>({
            query: ({ organizationId, tabId }) => ({
                url: `organizations/${organizationId}/structure-element/${tabId}/`,
                method: 'DELETE',
            }),
            invalidatesTags: ['NodeTabs','Node','Nodes']
        }),
        getAdminPanelGroups: builder.query<AdminPanelGroup[], { group?: number, structure_element?: number, organizationId?: number }>({
            query: ({ group, structure_element, organizationId }) => ({
                url: `organizations/${organizationId}/structure-element-field/`,
                params: { group, structure_element },
            }),
            async onQueryStarted(_, { queryFulfilled }) {
                try {
                    await queryFulfilled
                } catch (error: any) {
                    errorsHandler(error?.error)
                }
            },
            providesTags: ['NodeGroups']
        }),
        addAdminPanelGroup: builder.mutation<AdminPanelGroup, { organizationId: number, body: AdminPanelGroupRequest }>({
            query: ({ organizationId, body }) => ({
                url: `organizations/${organizationId}/structure-element-field/`,
                method: 'POST',
                body: { ...body, organizationId },
            }),
            invalidatesTags: ['NodeGroups','Node']
        }),
        updateAdminPanelGroup: builder.mutation<AdminPanelGroup, { organizationId: number, groupId: number, body: AdminPanelGroupRequest }>({
            query: ({ organizationId, groupId, body }) => ({
                url: `organizations/${organizationId}/structure-element-field/${groupId}/`,
                method: 'PATCH',
                body: { ...body, organizationId },
            }),
            invalidatesTags: ['NodeGroups','Node']
        }),
        deleteAdminPanelGroup: builder.mutation<void, { organizationId: number, groupId: number }>({
            query: ({ organizationId, groupId }) => ({
                url: `organizations/${organizationId}/structure-element-field/${groupId}/`,
                method: 'DELETE',
            }),
            invalidatesTags: ['NodeGroups','Node']
        }),
        generateReport: builder.mutation<AdminPanelReportTable, { organizationId: number, body: AdminPanelReportRequest[] }>({
            query: ({ organizationId, body }) => ({
                url: `organizations/${organizationId}/get-combined-constructor-data/`,
                method: 'POST',
                body,
            }),
            transformResponse: (response: AdminPanelReport[]) => {
                const dataForTable: AdminPanelReportTable = {}
                response.forEach((item: AdminPanelReport) => {
                    item.data.objects.forEach((obj: any) => {
                        const fieldNames = obj.data ? Object.keys(obj.data) : []
                        if (fieldNames.length > 0) {
                            fieldNames.forEach((fieldName: string) => {
                                const fieldValue = obj.data[fieldName]
                                
                                if (!dataForTable[fieldName]) {
                                    dataForTable[fieldName] = []
                                }
                                
                                dataForTable[fieldName].push({
                                    value: fieldValue?.value ?? '',
                                    type: fieldValue?.type ?? '',
                                    id: obj.id,
                                    ...(typeof fieldValue?.display === 'string' && fieldValue.display !== '' ? { display: fieldValue.display } : {}),
                                    ...(fieldValue?.archived ? { archived: true } : {}),
                                })
                            })
                        }
                    })
                })
                return dataForTable
            }
        }),
        addAdminPanelRow:builder.mutation<AdminPanelReport, { organizationId: number, body: AdminPanelRowRequest }>({
            query: ({ organizationId, body }) => ({
                url: `organizations/${organizationId}/structure-element-object/`,
                method: 'POST',
                body
            }),
            invalidatesTags: (_result, _error, arg) => [
                'NodeGroups',
                'Node',
                constructorRecordsNodeTag(arg.organizationId, arg.body.group),
            ],
        }),
        updateAdminPanelRow: builder.mutation<AdminPanelReport, { organizationId: number, rowId: number, body: AdminPanelRowRequest }>({
            query: ({ organizationId, rowId, body }) => ({
                url: `organizations/${organizationId}/structure-element-object/${rowId}/`,
                method: 'PATCH',
                body,
            }),
            invalidatesTags: (_result, _error, arg) => [
                'NodeGroups',
                'Node',
                constructorRecordsNodeTag(arg.organizationId, arg.body.group),
            ],
        }),
        deleteAdminPanelRow: builder.mutation<void, { organizationId: number, rowId: number, confirm?: string }>({
            query: ({ organizationId, rowId, confirm }) => ({
                url: `organizations/${organizationId}/structure-element-object/${rowId}/${confirm ? `?confirm=${encodeURIComponent(confirm)}` : ''}`,
                method: 'DELETE',
            }),
            invalidatesTags: (_result, _error, arg) => [
                'NodeGroups',
                'Node',
                constructorRecordsOrgTag(arg.organizationId),
            ],
        }),
        previewConstructorRecordDeletion: builder.query<{
            id: number
            confirm: string
            dependents: Array<{ id: number; label: string }>
        }, { organizationId: number; rowId: number }>({
            query: ({ organizationId, rowId }) => `organizations/${organizationId}/structure-element-object/${rowId}/dependents/`,
        }),
        listConstructorRecordOptions: builder.query<Array<{ id: number; label: string; tabId: number | null; values: Record<string, string> }>, {
            organizationId: number
            nodeId: number
            tabId?: number | null
        }>({
            query: ({ organizationId, nodeId, tabId }) => ({
                url: `organizations/${organizationId}/structure-element-object/`,
                params: { group: nodeId, ...(tabId ? { structure_element: tabId } : {}) },
            }),
            providesTags: (_result, _error, arg) => [
                constructorRecordsNodeTag(arg.organizationId, arg.nodeId),
                constructorRecordsOrgTag(arg.organizationId),
            ],
        }),
        getConstructorTemplates: builder.query<{
            initialized: boolean
            hasStructure: boolean
            templates: Array<{ id: string; system: boolean; scope?: 'system' | 'corporate' | 'local'; title: string; industry: string; description: string; nodes: number; directories: number; directoryTitles?: string[]; records: number }>
        }, { organizationId: number }>({
            query: ({ organizationId }) => `organizations/${organizationId}/constructor-templates/`,
            providesTags: ['ConstructorTemplates'],
        }),
        getConstructorTemplatePreview: builder.query<ConstructorTemplatePreview, { organizationId: number; templateId: string }>({
            query: ({ organizationId, templateId }) => `organizations/${organizationId}/constructor-templates/${encodeURIComponent(templateId)}/`,
            providesTags: ['ConstructorTemplates'],
        }),
        saveConstructorTemplate: builder.mutation<{ id: string; omittedDirectories: string[] }, {
            organizationId: number
            title: string
            industry: string
            description: string
        }>({
            query: ({ organizationId, title, industry, description }) => ({
                url: `organizations/${organizationId}/constructor-templates/`,
                method: 'POST',
                body: { title, industry, description },
            }),
            invalidatesTags: ['ConstructorTemplates'],
        }),
        applyConstructorTemplate: builder.mutation<{ templateId: string; nodes: number; records: number }, {
            organizationId: number
            templateId: string
            replace?: boolean
        }>({
            query: ({ organizationId, templateId, replace }) => ({
                url: `organizations/${organizationId}/constructor-templates/${templateId}/apply/`,
                method: 'POST',
                body: { replace: replace === true },
            }),
            invalidatesTags: (_result, _error, arg) => [
                'ConstructorTemplates',
                'Nodes',
                'Node',
                'NodeTabs',
                'NodeGroups',
                constructorRecordsOrgTag(arg.organizationId),
            ],
        }),
        deleteConstructorTemplate: builder.mutation<{ id: string }, { organizationId: number; templateId: string }>({
            query: ({ organizationId, templateId }) => ({
                url: `organizations/${organizationId}/constructor-templates/${templateId}/`,
                method: 'DELETE',
            }),
            invalidatesTags: ['ConstructorTemplates'],
        }),
        initializeEmptyConstructor: builder.mutation<{ initialized: boolean }, { organizationId: number }>({
            query: ({ organizationId }) => ({
                url: `organizations/${organizationId}/constructor-setup/`,
                method: 'POST',
            }),
            invalidatesTags: ['ConstructorTemplates'],
        }),
        migrateConstructorDropdowns: builder.mutation<{ migrated: number }, { organizationId: number }>({
            query: ({ organizationId }) => ({
                url: `organizations/${organizationId}/constructor-dropdown-migration/`,
                method: 'POST',
            }),
            invalidatesTags: ['NodeGroups', 'Node'],
        }),
        getReportTemplates: builder.query<{ templates: ReportTemplateDto[] }, { organizationId: number }>({
            query: ({ organizationId }) => `organizations/${organizationId}/report-templates/`,
            providesTags: (_result, _error, arg) => [{ type: 'ReportTemplates', id: arg.organizationId }],
        }),
        saveReportTemplate: builder.mutation<ReportTemplateDto, { organizationId: number; body: ReportTemplateWrite }>({
            query: ({ organizationId, body }) => ({
                url: `organizations/${organizationId}/report-templates/`,
                method: 'POST',
                body,
            }),
            invalidatesTags: (_result, _error, arg) => [{ type: 'ReportTemplates', id: arg.organizationId }],
        }),
        updateReportTemplate: builder.mutation<ReportTemplateDto, { organizationId: number; templateId: string; body: ReportTemplateWrite & { revision: number } }>({
            query: ({ organizationId, templateId, body }) => ({
                url: `organizations/${organizationId}/report-templates/${encodeURIComponent(templateId)}/`,
                method: 'PATCH',
                body,
            }),
            invalidatesTags: (_result, _error, arg) => [{ type: 'ReportTemplates', id: arg.organizationId }],
        }),
        deleteReportTemplate: builder.mutation<{ id: string }, { organizationId: number; templateId: string }>({
            query: ({ organizationId, templateId }) => ({
                url: `organizations/${organizationId}/report-templates/${encodeURIComponent(templateId)}/`,
                method: 'DELETE',
            }),
            invalidatesTags: (_result, _error, arg) => [{ type: 'ReportTemplates', id: arg.organizationId }],
        }),
    })
})

export const {
    useGetAdminPanelNodesQuery,
    useGetAdminPanelNodeByIdQuery,
    useAddAdminPanelNodeMutation,
    useUpdateAdminPanelNodeMutation,
    useDeleteAdminPanelNodeMutation,
    useGetAdminPanelNodeTabsQuery,
    useAddAdminPanelNodeTabMutation,
    useUpdateAdminPanelNodeTabMutation,
    useDeleteAdminPanelNodeTabMutation,
    useGetAdminPanelGroupsQuery,
    useAddAdminPanelGroupMutation,
    useDeleteAdminPanelGroupMutation,
    useUpdateAdminPanelGroupMutation,
    useGenerateReportMutation,
    useAddAdminPanelRowMutation,
    useDeleteAdminPanelRowMutation,
    useUpdateAdminPanelRowMutation,
    useGetConstructorTemplatesQuery,
    useGetConstructorTemplatePreviewQuery,
    useLazyGetConstructorTemplatesQuery,
    useSaveConstructorTemplateMutation,
    useApplyConstructorTemplateMutation,
    useDeleteConstructorTemplateMutation,
    useInitializeEmptyConstructorMutation,
    useMigrateConstructorDropdownsMutation,
    usePreviewConstructorRecordDeletionQuery,
    useLazyPreviewConstructorRecordDeletionQuery,
    useListConstructorRecordOptionsQuery,
    useGetReportTemplatesQuery,
    useSaveReportTemplateMutation,
    useUpdateReportTemplateMutation,
    useDeleteReportTemplateMutation,
} = adminApi;
