import { useTranslation } from 'react-i18next'
import { useGetAdminPanelNodesQuery } from '../../../../entities/admin/model/adminSlice'
import { constructorFillConflictsWithRegistration, sampleConstructorReadRoots, sampleConstructorRootNodeId } from '../../../../entities/sample'
import type { SampleRegistryConfig } from '../model/registry-config'
import { SampleSelect } from './SampleSelect'

export function ConstructorRootSettings({ organizationId, config, onChange }: { organizationId: number; config: SampleRegistryConfig; onChange: (config: SampleRegistryConfig) => void }) {
  const { t } = useTranslation()
  const nodes = useGetAdminPanelNodesQuery({ organizationId })
  const roots = sampleConstructorReadRoots(config)
  const rootId = sampleConstructorRootNodeId(config)
  const locked = roots.length > 0
  const node = nodes.data?.find(item => item.id === rootId)
  if (nodes.isError) return <p role="alert" className="mb-4 text-sm text-destructive">{t('samples.field-source.load-error')}</p>
  if (!nodes.data) return <p role="status" className="mb-4 text-sm text-muted-foreground">{t('samples.constructor-fill.loading')}</p>
  if (!nodes.data.length) return <p role="status" className="mb-4 text-sm text-muted-foreground">{t('samples.field-source.empty-constructor')}</p>
  return <div className="mb-4 space-y-2 rounded-lg border border-border bg-muted/20 p-4">
    <h3 className="text-sm font-semibold">{t('samples.field-source.root-node')}</h3>
    <p className="text-sm text-muted-foreground">{t('samples.field-source.root-settings-help')}</p>
    {constructorFillConflictsWithRegistration(config) ? <p role="alert" className="text-sm text-destructive">{t('samples.constructor-fill.conflict')}</p> : null}
    {roots.length > 1 || (rootId != null && !node) ? <p role="alert" className="text-sm text-destructive">{t('samples.field-source.root-conflict')}</p> : null}
    <label className="grid gap-1.5 text-sm font-medium sm:max-w-sm">{t('samples.field-source.root-node')}
      <SampleSelect aria-label={t('samples.field-source.root-node')} value={node ? String(node.id) : ''} disabled={locked} emptyLabel={t('samples.field-source.choose-root')} options={nodes.data.map(item => ({ value: String(item.id), label: item.name_ru || item.name_en }))} onChange={id => onChange({ ...config, constructorRootNodeId: id ? Number(id) : undefined })} />
    </label>
    {locked ? <p className="text-xs text-muted-foreground">{t('samples.field-source.root-locked-help')}</p> : <p className="text-xs text-muted-foreground">{t('samples.field-source.root-help')}</p>}
    {!rootId ? <p role="status" className="text-sm text-muted-foreground">{t('samples.field-source.root-required')}</p> : null}
  </div>
}
