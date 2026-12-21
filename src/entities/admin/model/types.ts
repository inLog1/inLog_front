export interface AdminPanelTableColumn {
    id: number
    name_en: string
    name_ru: string
    structure_element: number
    structure_element_id: number
    group?: number
    type: string
}

export interface AdminPanelField {
    group: number
    id: number
    name_en: string
    name_ru: string
    structure_element: number
    type: string
    entityType?: 'group' | 'tab' | 'field' //добавил для удобства составления отчета
    directory_id?: string | null
    relation_target_id?: number | null
}

export interface AdminPanelNodeTab {
    template_key?: string
    id?: number
    group: number
    name_en: string
    name_ru: string
    related_structure_elements?: number[]
    demo_parameter_rule?: { studyTabId: number; sampleTabId?: number } | null
    report_tab_mode?: 'paths' | 'columns'

    columns?: AdminPanelTableColumn[]
    nestLevel?: number //добавил для удобства вывода в tree и подсчета уровня вложенности
    entityType?: 'group' | 'tab' | 'field' //добавил для удобства составления отчета
    parent_node?: number  //добавил для удобства составления отчета

    structure_element_fields?: AdminPanelField[]
}

export interface AdminPanelNode {
    template_key?: string
    id: number
    name_en: string
    name_ru: string
    organization: number
    parent: number
    related_groups: number[]
    demo_behavior_profile?: string
    behavior_profile?: 'steel' | 'oil' | 'generic'
    demo_report_tab_mode?: 'paths' | 'columns'
    demo_implicit_link?: boolean
    required_relation_field_ids?: number[]
    sync_relation_fields?: boolean
    report_tab_mode?: 'paths' | 'columns'
    pre_made_structure_elements?: AdminPanelNodeTab[]

    columns?: AdminPanelTableColumn[]

    // nestLevel?: number //добавил для удобства вывода в tree и подсчета уровня вложенности
    entityType?: 'group' | 'tab' | 'field' //добавил для удобства составления отчета

    structure_element_fields?: AdminPanelField[]
}

export interface AdminPanelNodeRequest {
    name_en: string
    name_ru: string
    organization: number
    parent?: number
    related_groups?: number[]
    required_relation_field_ids?: number[]
    sync_relation_fields?: boolean
    report_tab_mode?: 'paths' | 'columns'
    pre_made_structure_elements?: {
        id?: number
        name_en: string
        name_ru: string
        related_structure_elements?: number[]
    }[]
}

export interface AdminPanelColumn {
    id: number
    name_en: string
    name_ru: string
    structure_element: number
    structure_element_id: number
    group?: number
    type: string
}

export interface AdminPanelGroup {
    template_key?: string
    // id: number
    // name_en: string
    // name_ru: string
    // organization: number
    // parent: number
    // related_groups: number[]
    pre_made_structure_elements?: AdminPanelNodeTab[]

    // columns?: AdminPanelTableColumn[]

    // nestLevel?: number //добавил для удобства вывода в tree и подсчета уровня вложенности
    // entityType?: 'group' | 'tab' | 'field' //добавил для удобства составления отчета

    // structure_element_fields?: AdminPanelField[]

    group: number
    id: number
    name_en: string
    name_ru: string
    structure_element: number
    type: 'string' | 'integer' | 'decimal' | 'date' | 'file' | 'dropdown'
    directory_id?: string | null
    relation_target_id?: number | null
    relation_target_ids?: number[]
    relation_target_tab_id?: number | null
    demo_relation_target_id?: number | null
    demo_relation_target_tab_id?: number | null
    demo_directory_id?: string | null
    system_relation?: boolean
    relation_match_source_field_id?: number | null
    relation_match_target_field_id?: number | null
    relation_match_target_field_ids?: number[]
    parent_node?: number  //добавил для удобства составления отчета
    parent_tab?: number  //добавил для удобства составления отчета
    dropdown_choices?: string[]
    auto_relation?: boolean

}

export interface AdminPanelGroupRequest {
    name_en: string
    name_ru: string
    structure_element?: number
    group?: number
    type: string
    dropdown_choices?: string[]
    directory_id?: string | null
    relation_target_id?: number | null
    relation_target_tab_id?: number | null
    system_relation?: boolean
    relation_match_source_field_id?: number | null
    relation_match_target_field_id?: number | null
}

export interface AdminPanelReportRequest {
    group?: number
    fields: number[]
    element?:number
}

export interface AdminPanelRowRequest {
    structure_element?: number
    group: number
    data: {
        [key: string]: {
            type: AdminPanelGroup['type']
            value: string
        }
    }
}

export type AdminPanelRowData = Record<string, {
    type: AdminPanelGroup['type'];
    value: string;
    rowIndex?:number; //добавил для удобства составления отчета
}>

export type AdminPanelReport = {
    id?: number
    structure_element: number
    type: 'group' | 'element'
    data: {
        id: number;
        name_en: string;
        name_ru: string;
        objects: Array<{
            id: number;
            data: AdminPanelRowData;
        }>;
        organization: number;
        parent: number;
        related_groups: number[];
        requested_fields: Array<{
            group: number;
            id: number;
            name_en: string;
            name_ru: string;
            structure_element: number;
            type: string;
        }>;
    }
}

export type AdminPanelReportTable = Record<string, Array<{
    value: string
    type: string
    id: number
    /** Human label for a directory or record reference. The stored identity stays in value. */
    display?: string
    archived?: boolean
}>>
