import { ArrowDown, ArrowUp, Plus, Settings2, Check } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '../../../../shared/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../../../shared/ui/dialog'
import { Input } from '../../../../shared/ui/input'
import { SampleFieldSourceForm } from './SampleFieldSourceForm'
import { RegistryColumnSettings } from './RegistryColumnSettings'
import { useGetSampleRegistryConfigQuery, useSaveSampleRegistryConfigMutation } from '../../../../entities/sample/model/sampleApi'
import { toast } from 'sonner'
import { ConstructorEntrySettings } from './ConstructorEntrySettings'
import { SampleSchemaSettings } from './SampleSchemaSettings'
import {
  registrationSteps,
  type SampleRegistryConfig,
  type SampleRegistryField,
} from '../model/registry-config'

type Props = { organizationId: number; open: boolean; onOpenChange: (open: boolean) => void; initialSection?: 'fields' | 'view' | 'registration' }

export function SampleRegistrySettings(props: Props) {
  const query = useGetSampleRegistryConfigQuery(props.organizationId, {skip: !props.open, refetchOnMountOrArgChange: true})
  if (!props.open) return null
  if (!query.currentData) return <Dialog open={props.open} onOpenChange={props.onOpenChange}><DialogContent><DialogHeader><DialogTitle>Настройка реестра проб</DialogTitle><DialogDescription>{query.isError ? 'Не удалось загрузить настройки' : 'Загрузка настроек…'}</DialogDescription></DialogHeader>{query.isError && <Button onClick={() => void query.refetch()}>Повторить</Button>}</DialogContent></Dialog>
  // Mount an independent draft on opening; refetches must not overwrite unsaved edits.
  return <SampleRegistrySettingsEditor key={props.organizationId} {...props} initialConfig={query.currentData}/>
}

function SampleRegistrySettingsEditor({ organizationId, open, onOpenChange, initialSection = 'fields', initialConfig }: Props & {initialConfig: SampleRegistryConfig}) {
  const [save, saving] = useSaveSampleRegistryConfigMutation()
  const [config, setConfig] = useState<SampleRegistryConfig>(initialConfig)
  const [section, setSection] = useState<'fields' | 'view' | 'registration'>(initialSection)
  const [newGroup, setNewGroup] = useState('')
  const [editing, setEditing] = useState<SampleRegistryField | undefined>()
  const [fieldFormOpen, setFieldFormOpen] = useState(false)
  const fieldForm = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (fieldFormOpen) fieldForm.current?.scrollIntoView({ block: 'nearest' })
  }, [fieldFormOpen, editing])
  const update = setConfig
  const persist = async () => { try { await save({organizationId, config}).unwrap(); onOpenChange(false) } catch { toast.error('Не удалось сохранить настройки. Проверьте права и актуальность версии.') } }
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="flex h-[min(90dvh,52rem)] w-[calc(100%-1rem)] max-w-6xl flex-col gap-0 overflow-hidden p-0">
      <DialogHeader className="shrink-0 border-b border-border px-6 py-4 pr-10">
        <DialogTitle className="flex items-center gap-2"><Settings2 className="h-5 w-5" />Настройка реестра проб</DialogTitle>
        <DialogDescription>Названия, группы, порядок и обязательность полей общие для карточки и регистрации.</DialogDescription>
      </DialogHeader>
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <nav className="flex shrink-0 flex-wrap gap-1 border-b border-border p-3 md:w-56 md:flex-col md:flex-nowrap md:border-b-0 md:border-r" aria-label="Разделы настройки реестра">
          <Button type="button" aria-current={section === 'fields' ? 'page' : undefined} variant={section === 'fields' ? 'secondary' : 'ghost'} className="h-auto min-h-9 justify-start whitespace-normal text-left" onClick={() => setSection('fields')}>Карточка пробы</Button>
          <Button type="button" aria-current={section === 'view' ? 'page' : undefined} variant={section === 'view' ? 'secondary' : 'ghost'} className="h-auto min-h-9 justify-start whitespace-normal text-left" onClick={() => setSection('view')}>Реестр проб</Button>
          <Button type="button" aria-current={section === 'registration' ? 'page' : undefined} variant={section === 'registration' ? 'secondary' : 'ghost'} className="h-auto min-h-9 justify-start whitespace-normal text-left" onClick={() => setSection('registration')}>Этапы регистрации проб</Button>
          <p className="mt-auto hidden items-center gap-1.5 pt-6 text-xs text-muted-foreground md:flex"><Check className="h-3.5 w-3.5" />Изменения вступят в силу после сохранения</p>
        </nav>
        <div key={section} role="region" aria-label="Содержимое настроек реестра" tabIndex={0} className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain p-4 md:p-5">
          {section === 'registration' ? <div className="space-y-4">
            <div><h3 className="text-sm font-semibold">Этапы регистрации проб</h3><p className="mt-1 text-sm text-muted-foreground">Названия и порядок этапов также определяют группы в карточке пробы. Поля перемещаются вместе с группой. Сохраните изменения после настройки.</p></div>
            {registrationSteps(config).map((step, index, steps) => <div key={step.id} className="flex items-center gap-2 rounded-lg border border-border bg-card p-3">
              <span className="text-sm text-muted-foreground">{index + 1}</span>
              <Input aria-label={`Название этапа ${index + 1}`} value={step.label} onChange={event => update({ ...config, registrationSteps: steps.map(item => item.id === step.id ? { ...item, label: event.target.value } : item) })} />
              {([-1, 1] as const).map(direction => <Button key={direction} type="button" variant="ghost" size="icon" aria-label={`${direction === -1 ? 'Поднять' : 'Опустить'} этап ${step.label}`} disabled={index + direction < 0 || index + direction >= steps.length} onClick={() => { const next = [...steps]; [next[index], next[index + direction]] = [next[index + direction], next[index]]; update({ ...config, registrationSteps: next }) }}>{direction === -1 ? <ArrowUp className="h-4 w-4" /> : <ArrowDown className="h-4 w-4" />}</Button>)}
            </div>)}
            <div className="flex gap-2"><Input aria-label="Название новой группы" placeholder="Название новой группы" value={newGroup} onChange={event => setNewGroup(event.target.value)} /><Button type="button" variant="outline" disabled={!newGroup.trim()} onClick={() => { update({ ...config, registrationSteps: [...registrationSteps(config), { id: `sample-group-${crypto.randomUUID()}`, label: newGroup.trim() }] }); setNewGroup('') }}>Добавить группу</Button></div>
            {registrationSteps(config).filter(step => !['sample-origin', 'sample-receipt', 'sample-documents'].includes(step.id)).map(step => <div key={`delete-${step.id}`} className="flex flex-wrap items-center gap-2"><Button type="button" variant="outline" size="sm" onClick={() => {
              const groupId = step.id.slice('sample-'.length)
              const occupants = config.fields.filter(field => field.section === groupId)
              if (occupants.length) {
                const transfer = registrationSteps(config).find(item => item.id !== step.id)
                if (!transfer || !window.confirm(`В группе «${step.label}» есть поля. Перенести их в «${transfer.label}» и удалить группу?`)) return
                update({ ...config, fields: config.fields.map(field => field.section === groupId ? { ...field, section: transfer.id.slice('sample-'.length) } : field), registrationSteps: registrationSteps(config).filter(item => item.id !== step.id) })
                return
              }
              if (window.confirm(`Удалить пустую группу «${step.label}»?`)) update({ ...config, registrationSteps: registrationSteps(config).filter(item => item.id !== step.id) })
            }}>Удалить группу {step.label}</Button></div>)}
          </div> : section === 'fields' ? <>
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-base font-semibold">Карточка пробы</h3><p className="mt-1 text-sm text-muted-foreground">Настройте поля по группам. Эти же поля используются при регистрации.</p></div><Button type="button" size="sm" variant="outline" aria-expanded={fieldFormOpen} onClick={() => { setEditing(undefined); setFieldFormOpen(value => !value) }}><Plus className="mr-1.5 h-4 w-4" />Добавить поле</Button></div>
            {config.constructorEnabled && <ConstructorEntrySettings organizationId={organizationId} config={config} onChange={update} />}
            {fieldFormOpen && <div ref={fieldForm}><SampleFieldSourceForm config={config} key={editing?.id ?? 'new'} organizationId={organizationId} existing={editing} onCancel={() => { setEditing(undefined); setFieldFormOpen(false) }} onSave={field => { const current = config; update({ ...current, fields: editing ? current.fields.map(item => item.id === field.id ? field : item) : [...current.fields, field] }); setEditing(undefined); setFieldFormOpen(false) }} /></div>}
            <SampleSchemaSettings config={config} onChange={update} onEditSource={field => { setEditing(field); setFieldFormOpen(true) }} />
          </> : <RegistryColumnSettings organizationId={organizationId} config={config} onChange={update} />}
        </div>
      </div>
      <div className="flex justify-end gap-2 border-t p-4"><Button variant="outline" onClick={() => onOpenChange(false)}>Отмена</Button><Button disabled={saving.isLoading || fieldFormOpen} onClick={() => void persist()}>Сохранить</Button></div>
    </DialogContent>
  </Dialog>
}
