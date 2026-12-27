import { useTranslation } from 'react-i18next'
import { useGetAdminPanelNodesQuery } from '../../../../entities/admin/model/adminSlice'
import { constructorFillConflictsWithRegistration, resolveSampleConstructorRoot, sampleConstructorReadRoots } from '../../../../entities/sample'
import type { SampleRegistryConfig } from '../model/registry-config'

export function ConstructorRootSettings({ organizationId, config }: { organizationId: number; config: SampleRegistryConfig; onChange: (config: SampleRegistryConfig) => void }) {
  const { t } = useTranslation()
  const nodes = useGetAdminPanelNodesQuery({ organizationId })
  const roots = sampleConstructorReadRoots(config)
  const resolved = resolveSampleConstructorRoot(config, { nodes: nodes.data })
  const node = resolved?.status === 'ok' ? nodes.data?.find(item => item.id === resolved.nodeId) : undefined
  if (nodes.isError) return <p role="alert" className="mb-4 text-sm text-destructive">{t('samples.field-source.load-error')}</p>
  if (!nodes.data) return <p role="status" className="mb-4 text-sm text-muted-foreground">{t('samples.constructor-fill.loading')}</p>
  if (!nodes.data.length) return <p role="status" className="mb-4 text-sm text-muted-foreground">{t('samples.field-source.empty-constructor')}</p>
  return <div className="mb-4 space-y-2 rounded-lg border border-border bg-muted/20 p-4">
    <h3 className="text-sm font-semibold">{t('samples.field-source.root-node')}</h3>
    <p className="text-sm text-muted-foreground">{t('samples.field-source.root-settings-help')}</p>
    {constructorFillConflictsWithRegistration(config) ? <p role="alert" className="text-sm text-destructive">{t('samples.constructor-fill.conflict')}</p> : null}
    {roots.length > 1 || resolved?.status === 'ambiguous' ? <p role="alert" className="text-sm text-destructive">{t('samples.field-source.root-conflict')}</p> : null}
    {resolved?.status === 'mismatch' ? <p role="alert" className="text-sm text-destructive">{t('samples.constructor-fill.root-mismatch')}</p> : null}
    {resolved?.status === 'missing' ? <p role="alert" className="text-sm text-destructive">{t('samples.constructor-fill.root-missing')}</p> : null}
    {resolved?.status === 'ok' && node ? <p className="text-sm">{t('samples.field-source.root-auto', { name: node.name_ru || node.name_en })}</p> : null}
    {!roots.length ? <p className="text-xs text-muted-foreground">{t('samples.field-source.root-help')}</p> : <p className="text-xs text-muted-foreground">{t('samples.field-source.root-locked-help')}</p>}
  </div>
}
