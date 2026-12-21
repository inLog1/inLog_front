import { useCallback, useMemo } from "react"
import { useTranslation } from "react-i18next"
import type { AdminPanelGroup, AdminPanelNode } from "../../../../entities/admin/model/types"
import { getApiMode } from '../../../../shared/config/runtime'
import { Switch } from '../../../../shared/ui/switch'
import { MultiSelect, type MultiSelectOption } from "../../../../shared/ui/multiple-select"
import { findAllParentNodes } from "../../constructor-tree/utils"
import { displayedConnectionValues } from "../model/displayed-connection-values"

interface Props {
    node: AdminPanelNode
    nodes: AdminPanelNode[]
    groups: AdminPanelGroup[]
    onChange: (node: AdminPanelNode) => void
    disabled?: boolean
}

const ConstructorNodeConnections = (props: Props) => {
    const { node, nodes, groups, onChange, disabled = false } = props
    const { t, i18n } = useTranslation()
    const currentLang = i18n.language === 'ru' ? 'ru' : 'en'

    const connectionsOptions = useMemo(() => {
        const result: MultiSelectOption[] = []
        if (
            node?.related_groups &&
            node.related_groups.length > 0 &&
            nodes &&
            nodes.length > 0
        ) {
            nodes.forEach((item) => {
                if (node?.related_groups.includes(item.id)) {
                    if (!result.some(el => el.value === item.id.toString())) {
                        result.push({
                            label: item[`name_${currentLang}`],
                            value: item.id.toString(),
                            fixed: item.id === node?.parent,
                        })
                    }
                }
            })
        }

        const parentNodes = findAllParentNodes(nodes, node?.parent || null);

        if (parentNodes && parentNodes.length > 0) {
            const targetNestedEntities = parentNodes.filter(
                (item) => item.parent !== node?.id,
            )
            targetNestedEntities.forEach((item) => {
                if (!result.some(el => el.value === item.id.toString())) {
                    result.push({
                        label: item[`name_${currentLang}`],
                        value: item.id.toString(),
                        fixed: item.id === node?.parent,
                    })
                }
            })
        }

        // A related object can live on a parallel branch. Descendants are
        // excluded so selecting a relation cannot reverse the tree hierarchy.
        const descendant = (candidate: AdminPanelNode) => {
            let cursor = candidate.parent
            const seen = new Set<number>()
            while (cursor && !seen.has(cursor)) {
                if (cursor === node.id) return true
                seen.add(cursor)
                cursor = nodes.find(item => item.id === cursor)?.parent ?? 0
            }
            return false
        }
        nodes.filter(item => item.organization === node.organization && item.id !== node.id && !descendant(item))
            .forEach(item => {
                if (!result.some(option => option.value === String(item.id))) result.push({ label: item[`name_${currentLang}`], value: String(item.id) })
            })

        return result
    }, [nodes, currentLang, node.related_groups, node.parent, node.id, node.organization])

    const handleChangeConnections = useCallback((value: string[]) => {
        onChange({...node, related_groups: value.map(Number), ...(getApiMode() === 'mock' ? { sync_relation_fields: true } : {})})
    }, [node, onChange])

    const connectionValue = displayedConnectionValues(node.related_groups, connectionsOptions)

    const references = groups.filter(field => !field.structure_element && (field.relation_target_id || field.relation_target_ids?.length))
    return <div className="space-y-4">
        <MultiSelect
            options={connectionsOptions}
            value={connectionValue}
            placeholder={t('admin-page.choose-related-nodes')}
            disabled={disabled}
            onValueChange={handleChangeConnections}
        />
        {getApiMode() === 'mock' && references.length > 0 && <div className="space-y-2" aria-label={t('db-constructor-links.record-links')}>
            <p className="text-sm font-medium">{t('db-constructor-links.record-links')}</p>
            <p className="text-xs text-muted-foreground">{t('db-constructor-links.record-links-hint')}</p>
            {references.map(field => {
                const checked = (node.required_relation_field_ids ?? []).includes(field.id)
                const name = field.name_ru || field.name_en
                return <div key={field.id} className="flex items-center justify-between gap-3 rounded-md border border-border p-2">
                    <span className="text-sm">{name}{checked ? <span className="text-destructive" aria-hidden="true"> *</span> : null}</span>
                    <label className="flex items-center gap-2 text-xs">{checked ? t('db-constructor-links.required') : t('db-constructor-links.optional')}
                        <Switch aria-label={t('db-constructor-links.required-switch', { name })} checked={checked} disabled={disabled} onCheckedChange={next => onChange({ ...node, required_relation_field_ids: next ? [...(node.required_relation_field_ids ?? []), field.id] : (node.required_relation_field_ids ?? []).filter(id => id !== field.id) })} />
                    </label>
                </div>
            })}
        </div>}
    </div>
}

export default ConstructorNodeConnections
