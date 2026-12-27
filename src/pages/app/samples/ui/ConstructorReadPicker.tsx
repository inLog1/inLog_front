import { Check, ChevronDown, ChevronRight, Database, FileText } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { constructorReadBranch, constructorReadKey, describeConstructorRead, resolveSampleConstructorRoot, sampleConstructorSuggestedRootNodeId, type ConstructorReadBinding, type ConstructorReadSchema } from '../../../../entities/sample'
import { Button } from '../../../../shared/ui/button'
import { SampleSelect } from './SampleSelect'
import type { SampleRegistryConfig } from '../model/registry-config'

type Props = {
  lockRoot?: boolean
  schema: ConstructorReadSchema
  config: SampleRegistryConfig
  value?: ConstructorReadBinding
  onChange: (binding: ConstructorReadBinding | undefined) => void
}

export function ConstructorReadPicker({ schema, config, value, onChange, lockRoot }: Props) {
  const { t } = useTranslation()
  const used = config.fields.flatMap(field => field.constructorRead ? [field.constructorRead] : [])
  const roots = [...new Set(used.map(binding => binding.rootNodeId))]
  const resolved = resolveSampleConstructorRoot(config, { nodes: schema.nodes })
  const lockedRoot = resolved?.status === 'ok' ? resolved.nodeId : (value ? sampleConstructorSuggestedRootNodeId(config) : undefined)
  const [rootChoice, setRootChoice] = useState<number>()
  const steelRoots = schema.nodes.filter(node => node.template_key === 'steel-node-7')
  const suggestedRoot = !lockedRoot && !value && steelRoots.length === 1 ? steelRoots[0].id : undefined
  const rootNodeId = lockedRoot ?? value?.rootNodeId ?? rootChoice ?? suggestedRoot
  const rootNode = schema.nodes.find(node => node.id === rootNodeId)
  const picked = value && describeConstructorRead(schema, value)
  const inputLabel = t('samples.field-source.root-node')
  if (!schema.nodes.length) return <p role="status" className="rounded-md border border-border p-3 text-sm text-muted-foreground">{t('samples.field-source.empty-constructor')}</p>
  if (roots.length > 1 || resolved?.status === 'ambiguous' || resolved?.status === 'mismatch' || (lockedRoot && !rootNode)) return <p role="status" className="rounded-md border border-border p-3 text-sm text-muted-foreground">{t('samples.field-source.root-conflict')}</p>
  return <div className="space-y-3">
    <label className="grid gap-1.5 text-sm font-medium">{inputLabel}
      <SampleSelect aria-label={inputLabel} value={rootNode ? String(rootNode.id) : ''} disabled={Boolean(lockedRoot || lockRoot)} emptyLabel={!rootNode ? t('samples.field-source.choose-root') : undefined} options={schema.nodes.map(node => ({ value: String(node.id), label: node.name_ru || node.name_en }))} onChange={id => { setRootChoice(id ? Number(id) : undefined); onChange(undefined) }} />
    </label>
    {!rootNode ? <p className="text-sm text-muted-foreground">{t('samples.field-source.root-help')}</p> : <>
      <div className="space-y-1">
        <p className="text-sm font-medium">{t('samples.field-source.choose-constructor')}</p>
        <p className="text-xs text-muted-foreground">{t('samples.field-source.path-limit')}</p>
      </div>
      <div className="max-h-80 overflow-y-auto rounded-md border border-border bg-card p-2" role="group" aria-label={t('samples.field-source.choose-constructor')}>
        <Branch key={rootNode.id} schema={schema} rootNodeId={rootNode.id} steps={[]} title={rootNode.name_ru || rootNode.name_en} used={used} value={value} onChange={onChange} />
      </div>
      {picked && <div className="rounded-md border border-border bg-card p-3 text-sm">
        <p className="mb-1 text-xs text-muted-foreground">{t('samples.field-source.selected-path')}</p>
        <p className="break-words">{picked.sourceLabel}</p>
      </div>}
      <p className="text-xs text-muted-foreground">{t('samples.field-source.root-values-help')}</p>
    </>}
  </div>
}

type BranchProps = Omit<Props, 'config'> & {
  rootNodeId: number
  steps: ConstructorReadBinding['steps']
  title: string
  used: ConstructorReadBinding[]
}

function Branch({ schema, rootNodeId, steps, title, used, value, onChange }: BranchProps) {
  const { t } = useTranslation()
  const isPrefix = (binding: ConstructorReadBinding) => binding.rootNodeId === rootNodeId && steps.every((step, i) => {
    const other = binding.steps[i]
    return other?.fieldId === step.fieldId && other.targetNodeId === step.targetNodeId && other.targetTabId === step.targetTabId
  })
  const usedBranch = used.some(isPrefix)
  const [open, setOpen] = useState(!steps.length || usedBranch || Boolean(value && isPrefix(value)))
  const branch = constructorReadBranch(schema, rootNodeId, steps)
  const selectedKey = value && constructorReadKey(value)
  const usedKeys = new Set(used.map(constructorReadKey))
  return <div className="min-w-0">
    <Button type="button" variant="ghost" size="sm" aria-expanded={open} className="h-auto min-h-8 w-full justify-start whitespace-normal text-left" onClick={() => setOpen(current => !current)}>
      {open ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}
      <Database className="h-4 w-4 shrink-0" />
      <span className="min-w-0 flex-1 break-words">{title}</span>
      {usedBranch && <span className="text-xs text-muted-foreground">{t('samples.field-source.used-branch')}</span>}
    </Button>
    {open && <div className="ml-2 space-y-0.5 border-l border-border pl-1.5 sm:ml-4 sm:pl-2">
      {branch.fields.map(field => {
        const binding = { rootNodeId, steps, fieldId: field.id }
        const key = constructorReadKey(binding)
        const added = usedKeys.has(key)
        return <Button key={field.id} type="button" size="sm" variant={selectedKey === key ? 'secondary' : 'ghost'} disabled={added} aria-pressed={selectedKey === key} className="h-auto min-h-8 w-full justify-start whitespace-normal text-left" onClick={() => onChange(binding)}>
          {added || selectedKey === key ? <Check className="h-4 w-4 shrink-0" /> : <FileText className="h-4 w-4 shrink-0" />}
          <span className="min-w-0 flex-1 break-words">{field.name_ru}</span>
          {added && <span className="text-xs">{t('samples.field-source.added')}</span>}
        </Button>
      })}
      {branch.links.map(({ field, step }) => {
        const node = schema.nodes.find(item => item.id === step.targetNodeId)!
        const tab = node.pre_made_structure_elements?.find(item => item.id === step.targetTabId)
        return <Branch key={field.id} schema={schema} rootNodeId={rootNodeId} steps={[...steps, step]} title={field.name_ru + ' → ' + node.name_ru + (tab ? ' / ' + tab.name_ru : '')} used={used} value={value} onChange={onChange} />
      })}
      {!branch.fields.length && !branch.links.length && <p className="px-2 text-xs text-muted-foreground">{t('samples.field-source.no-path-fields')}</p>}
    </div>}
  </div>
}
