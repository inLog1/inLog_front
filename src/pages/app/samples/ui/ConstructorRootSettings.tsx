import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useGetAdminPanelNodesQuery } from '../../../../entities/admin/model/adminSlice'
import { constructorFillConflictsWithRegistration, sampleConstructorReadRoots, sampleConstructorRootNodeId, sampleConstructorSuggestedRootNodeId } from '../../../../entities/sample'
import { Button } from '../../../../shared/ui/button'
import type { SampleRegistryConfig } from '../model/registry-config'
import { SampleSelect } from './SampleSelect'

export function ConstructorRootSettings({ organizationId, config, onChange }: { organizationId: number; config: SampleRegistryConfig; onChange: (config: SampleRegistryConfig) => void }) {
  const { t } = useTranslation()
  const nodes = useGetAdminPanelNodesQuery({ organizationId })
  const roots = sampleConstructorReadRoots(config)
  const confirmedRoot = sampleConstructorRootNodeId(config)
  const suggestedRoot = sampleConstructorSuggestedRootNodeId(config)
  const [draftRoot, setDraftRoot] = useState<number | undefined>(suggestedRoot)
  const selectedRoot = confirmedRoot ?? draftRoot
  const locked = confirmedRoot != null && roots.length > 0
  const node = nodes.data?.find(item => item.id === selectedRoot)
  const canConfirm = confirmedRoot == null && selectedRoot != null && Boolean(nodes.data?.some(item => item.id === selectedRoot)) && (roots.length === 0 || selectedRoot === suggestedRoot)
  if (nodes.isError) return <p role="alert" className="mb-4 text-sm text-destructive">{t('samples.field-source.load-error')}</p>
  if (!nodes.data) return <p role="status" className="mb-4 text-sm text-muted-foreground">{t('samples.constructor-fill.loading')}</p>
  if (!nodes.data.length) return <p role="status" className="mb-4 text-sm text-muted-foreground">{t('samples.field-source.empty-constructor')}</p>
  return <div className="mb-4 space-y-2 rounded-lg border border-border bg-muted/20 p-4">
    <h3 className="text-sm font-semibold">{t('samples.field-source.root-node')}</h3>
    <p className="text-sm text-muted-foreground">{t('samples.field-source.root-settings-help')}</p>
    {constructorFillConflictsWithRegistration(config) ? <p role="alert" className="text-sm text-destructive">{t('samples.constructor-fill.conflict')}</p> : null}
    {roots.length > 1 || ((confirmedRoot != null || suggestedRoot != null) && selectedRoot != null && !node) ? <p role="alert" className="text-sm text-destructive">{t('samples.field-source.root-conflict')}</p> : null}
    {confirmedRoot == null && suggestedRoot != null ? <p role="status" className="text-sm text-muted-foreground">{t('samples.field-source.root-unconfirmed')}</p> : null}
    <label className="grid gap-1.5 text-sm font-medium sm:max-w-sm">{t('samples.field-source.root-node')}
      <SampleSelect aria-label={t('samples.field-source.root-node')} value={node ? String(node.id) : ''} disabled={locked} emptyLabel={t('samples.field-source.choose-root')} options={nodes.data.map(item => ({ value: String(item.id), label: item.name_ru || item.name_en }))} onChange={id => {
        const next = id ? Number(id) : undefined
        if (confirmedRoot != null) onChange({ ...config, constructorRootNodeId: next })
        else setDraftRoot(next)
      }} />
    </label>
    {confirmedRoot == null ? <div className="flex flex-wrap items-center gap-2">
      <Button type="button" size="sm" disabled={!canConfirm} onClick={() => onChange({ ...config, constructorRootNodeId: selectedRoot })}>{t('samples.field-source.root-confirm')}</Button>
      {suggestedRoot != null && selectedRoot !== suggestedRoot ? <p className="text-xs text-muted-foreground">{t('samples.field-source.root-correct-help')}</p> : null}
    </div> : null}
    {locked ? <p className="text-xs text-muted-foreground">{t('samples.field-source.root-locked-help')}</p> : <p className="text-xs text-muted-foreground">{t('samples.field-source.root-help')}</p>}
    {confirmedRoot == null ? <p role="status" className="text-sm text-muted-foreground">{t('samples.field-source.root-required')}</p> : null}
  </div>
}
