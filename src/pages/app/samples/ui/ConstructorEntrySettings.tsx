import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSelector } from 'react-redux'
import { useGetAdminPanelNodesQuery, useGetAdminPanelGroupsQuery } from '../../../../entities/admin/model/adminSlice'
import type { AdminPanelGroup, AdminPanelNode, AdminPanelNodeTab } from '../../../../entities/admin/model/types'
import { selectSession } from '../../../../entities/session'
import { useConstructorTreeState } from '../../../../features/constructor/constructor-tree/model/use-constructor-tree-state'
import { ReportTree } from '../../../../features/report/report-tree'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '../../../../shared/ui/accordion'
import { Button } from '../../../../shared/ui/button'
import { constructorEntryConfig } from '../model/constructor-entry'
import type { SampleRegistryConfig } from '../model/registry-config'

type Selection = { nodes: AdminPanelNode[]; tabs: AdminPanelNodeTab[]; columns: AdminPanelGroup[] }

export function ConstructorEntrySettings({ organizationId, config, onChange }: { organizationId: number; config: SampleRegistryConfig; onChange: (config: SampleRegistryConfig) => void }) {
  const { t } = useTranslation()
  const [error, setError] = useState('')
  const nodesQuery = useGetAdminPanelNodesQuery({ organizationId })
  const fieldsQuery = useGetAdminPanelGroupsQuery({ organizationId })
  const subjectId = useSelector(selectSession).subjectId
  const nodes = nodesQuery.data ?? []
  const fields = fieldsQuery.data ?? []
  const tree = useConstructorTreeState(subjectId, organizationId, nodes)
  const selection = ((): Selection => {
    const saved = config.constructorRegistration?.selection
    const ids = saved?.fieldIds ?? config.fields.flatMap(field => field.constructorFieldId ? [field.constructorFieldId] : [])
    const columns = fields.filter(field => ids.includes(field.id))
    const nodeIds = saved?.nodeIds ?? [...new Set(columns.map(field => field.group))]
    const tabIds = saved?.tabIds ?? columns.flatMap(field => field.structure_element ? [field.structure_element] : [])
    return { nodes: nodes.filter(node => nodeIds.includes(node.id)), columns, tabs: nodes.flatMap(node => (node.pre_made_structure_elements ?? []).filter(tab => tab.id != null && tabIds.includes(tab.id)).map(tab => ({ ...tab, parent_node: node.id }))) }
  })()
  function apply(selected: Selection) {
    if (!selected.nodes.some(node => node.template_key ? node.template_key === 'steel-node-7' : node.name_ru === 'Проба')) { setError(t('samples.settings.constructor-need-sample')); return }
    setError('')
    const next = constructorEntryConfig(config, nodes, fields, selected.columns.map(field => field.id))
    onChange({ ...next, constructorRegistration: { ...next.constructorRegistration!, selection: { nodeIds: selected.nodes.map(node => node.id), tabIds: selected.tabs.flatMap(tab => tab.id != null ? [tab.id] : []), fieldIds: selected.columns.map(field => field.id) } } })
  }
  return <Accordion type="single" collapsible className="mb-5 rounded-lg border border-border px-1">
    <AccordionItem value="constructor-entry" className="border-0">
      <AccordionTrigger className="text-sm font-semibold">{t('samples.settings.constructor-entry')}</AccordionTrigger>
      <AccordionContent>
        <p className="mb-3 text-sm text-muted-foreground">{t('samples.settings.constructor-entry-lead')}</p>
        {error && <p role="alert" className="mb-3 text-sm text-destructive">{error}</p>}
        {nodesQuery.isError || fieldsQuery.isError ? <div role="alert">{t('samples.settings.constructor-load-error')}<Button type="button" variant="link" onClick={() => { void nodesQuery.refetch(); void fieldsQuery.refetch() }}>{t('samples.retry')}</Button></div> : nodesQuery.isLoading || fieldsQuery.isLoading ? <p role="status">{t('samples.settings.constructor-loading')}</p> : <div className="h-[min(65vh,40rem)] min-h-72 overflow-hidden rounded-md border border-border p-2"><ReportTree nodes={nodes} expandedIds={tree.expandedIds} onExpandedChange={tree.setExpandedIds} selection={selection} createReport={apply} actionLabel={t('samples.settings.constructor-apply')} /></div>}
      </AccordionContent>
    </AccordionItem>
  </Accordion>
}
