import { Eraser, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { AdminPanelNode } from '../../../../entities/admin/model/types'
import { useGetAdminPanelGroupsQuery, useGetAdminPanelNodesQuery } from '../../../../entities/admin/model/adminSlice'
import type { SampleFieldDocumentsController } from '../model/useSampleFieldDocuments'
import { SampleDocumentField } from './SampleDocumentField'
import { useGetDirectoryQuery } from '../../../../entities/personnel/model/personnelApi'
import { allowedDirectoryQueryData } from '../../../../entities/personnel/model/directory-query'
import { constructorFillEnabled, constructorFillUnselected, constructorFillWritable, type ConstructorFillSlot, type ConstructorFillState, SAMPLE_INSPECTIONS, SAMPLE_REGISTRATION_STAGE_ROLES, SAMPLE_STAGES, sampleDirectoryRole, setSampleDirectoryRoles } from '../../../../entities/sample'
import { RecordDialog } from '../../../../features/reference'
import { Button } from '../../../../shared/ui/button'
import { Card } from '../../../../shared/ui/card'
import { Input } from '../../../../shared/ui/input'
import { Label } from '../../../../shared/ui/label'
import { Textarea } from '../../../../shared/ui/textarea'
import { sampleCatalogLabel } from '../model/catalog-sync'
import type { SampleRegistryConfig, SampleRegistryField } from '../model/registry-config'
import { sampleCustomSchemaSections, sampleSchemaGroups, schemaFieldReadonly, schemaFieldRequired, type SampleSchemaValues } from '../model/sample-schema'
import { SampleDateField } from './SampleDateField'
import { SampleSelect } from './SampleSelect'

export function SampleSchemaFields({ config, values, organizationId, editable, fillEditable = editable, fillSlots = [], fillState = {}, registration = false, compact = registration, omitPhoto = false, inherited = false, errors = {}, documents, sampleId, tabs = false, activeTab, onChange }: { config: SampleRegistryConfig; values: SampleSchemaValues; organizationId: number; editable: boolean; fillEditable?: boolean; fillSlots?: ConstructorFillSlot[]; fillState?: ConstructorFillState; registration?: boolean; compact?: boolean; omitPhoto?: boolean; inherited?: boolean; errors?: Record<string, string>; documents?: SampleFieldDocumentsController; sampleId?: string; tabs?: boolean; activeTab?: string; onChange: (id: string, value: string) => void }) {
  const entry = registration && !!config.constructorRegistration
  const nodes = useGetAdminPanelNodesQuery({ organizationId }, { skip: !entry })
  const render = (field: SampleRegistryField) => <SchemaField key={field.id} field={field} values={values} organizationId={organizationId} editable={registration && constructorFillEnabled(field) && !entry ? fillEditable && constructorFillWritable(fillSlots, fillState, field) : editable} registration={registration} compact={compact} newConstructorEntry={entry} fillLocked={registration && constructorFillEnabled(field) && !entry && !constructorFillWritable(fillSlots, fillState, field)} fillUnselected={registration && constructorFillEnabled(field) && !entry && constructorFillUnselected(fillSlots, fillState, field)} inherited={inherited} error={errors[field.id]} documents={documents} sampleId={sampleId} onChange={value => onChange(field.id, value)} />
  const groups = sampleSchemaGroups(config).filter(group => !tabs || !activeTab || group.stepId === activeTab)
  const sections = sampleCustomSchemaSections(config).filter(section => !tabs || !activeTab || section.id === activeTab)
  return <div className="space-y-4">{groups.map((group, index) => <Card key={group.id} className={tabs ? 'min-w-0 overflow-hidden p-3 shadow-none sm:p-4' : compact ? 'min-w-0 overflow-hidden p-3 shadow-sm sm:p-4' : 'min-w-0 overflow-hidden p-4 shadow-sm sm:p-5'} id={group.stepId}>
    {tabs ? null : <h2 className={compact ? 'mb-2 text-base font-semibold' : 'mb-4 text-base font-semibold'}>{registration ? `${index + 1}. ` : ''}{group.label}</h2>}
    {entry && group.id === 'origin' ? <ConstructorOriginFields fields={group.fields} nodes={nodes.data ?? []} values={values} errors={errors} editable={editable} render={render} onChange={onChange} /> : compact ? <CompactSchemaGroup fields={group.fields.filter(field => !omitPhoto || field.id !== 'photo')} values={values} errors={errors} render={render} /> : <div className="grid items-start gap-4 sm:grid-cols-2">{group.fields.filter(field => !omitPhoto || field.id !== 'photo').map(render)}</div>}
    {!group.fields.length ? <p className="text-sm text-muted-foreground">В этой группе пока нет полей.</p> : null}
  </Card>)}
  {sections.map(section => <Card key={section.id} className={tabs ? 'min-w-0 overflow-hidden p-3 shadow-none sm:p-4' : compact ? 'min-w-0 overflow-hidden p-3 shadow-sm sm:p-4' : 'min-w-0 overflow-hidden p-4 shadow-sm sm:p-5'} id={section.id}>
    {tabs ? null : <h2 className={compact ? 'mb-2 text-base font-semibold' : 'mb-4 text-base font-semibold'}>{section.label}</h2>}
    <div className="space-y-4">{section.subsections.map(subsection => <div key={subsection.id} className="space-y-2">
      <h3 className={compact ? 'text-sm font-medium' : 'text-sm font-semibold'}>{subsection.label}</h3>
      {compact ? <CompactSchemaGroup fields={subsection.fields} values={values} errors={errors} render={render} /> : <div className="grid items-start gap-4 sm:grid-cols-2">{subsection.fields.map(render)}</div>}
      {!subsection.fields.length ? <p className="text-sm text-muted-foreground">В этом подразделе пока нет полей.</p> : null}
    </div>)}</div>
    {!section.subsections.length ? <p className="text-sm text-muted-foreground">В этом разделе пока нет подразделов.</p> : null}
  </Card>)}
  </div>
}

function ConstructorOriginFields({ fields, nodes, values, errors, editable, render, onChange }: {
  fields: SampleRegistryField[]; nodes: AdminPanelNode[]; values: SampleSchemaValues; errors: Record<string, string>; editable: boolean;
  render: (field: SampleRegistryField) => React.ReactNode; onChange: (id: string, value: string) => void;
}) {
  const nodeIds = [...new Set(fields.flatMap(field => field.constructorNodeId ? [field.constructorNodeId] : []))]
  const extra = fields.filter(field => !field.constructorNodeId && !['code', 'sampleType'].includes(field.id))
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground">
      <span>Новые данные сохранятся вместе с пробой.</span>
      <span className="rounded-md bg-muted/50 px-2 py-1" aria-label="ID пробы присвоится автоматически">ID пробы — автоматически</span>
    </div>
    <div className="grid items-start gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 20rem), 1fr))' }}>
      {nodeIds.map(nodeId => {
        const own = fields.filter(field => field.constructorNodeId === nodeId && field.id !== 'code')
        const automatic = own.filter(field => field.constructorAutomatic)
        const inputs = own.filter(field => !field.constructorAutomatic)
        const name = nodes.find(node => node.id === nodeId)?.name_ru ?? 'Связанные данные'
        const optional = ['Плавка', 'Заготовка или слиток', 'Партия труб'].includes(name)
        const empty = inputs.every(field => !values[field.id])
        return <fieldset key={nodeId} className="min-w-0 rounded-md border border-border bg-background/20 px-3 pb-3" style={inputs.length > 4 ? { gridColumn: '1 / -1' } : undefined}>
          <legend className="max-w-full px-1 text-sm font-semibold">{name}</legend>
          <div className="mb-1 flex h-5 items-center justify-end">
            <Button type="button" variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground hover:text-foreground" disabled={!editable || empty} title={optional ? 'Удалить из черновика' : 'Очистить поля'} aria-label={(optional ? 'Удалить из черновика: ' : 'Очистить поля: ') + name} onClick={() => inputs.forEach(field => onChange(field.id, ''))}>
              {optional ? <Trash2 className="h-3.5 w-3.5" /> : <Eraser className="h-3.5 w-3.5" />}
            </Button>
          </div>
          <div className="grid items-start gap-x-3 gap-y-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 12rem), 1fr))' }}>{inputs.map(render)}</div>
          {automatic.length > 0 && <details className="mt-2 text-xs text-muted-foreground"><summary className="cursor-pointer">Автоматические поля · {automatic.length}</summary><div className="mt-2 grid gap-2">{automatic.map(render)}</div></details>}
          {!inputs.length && !automatic.length && <p className="text-xs text-muted-foreground">ID и связи сформируются автоматически.</p>}
        </fieldset>
      })}
    </div>
    {extra.length > 0 && <details open={extra.some(field => errors[field.id]) || undefined} className="rounded-md border border-dashed border-border px-3 py-2"><summary className="cursor-pointer text-xs font-medium text-muted-foreground">Дополнительные поля пробы · {extra.length}</summary><div className="mt-3 grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 12rem), 1fr))' }}>{extra.map(render)}</div></details>}
  </div>
}

function CompactSchemaGroup({ fields, values, errors, render }: { fields: SampleRegistryField[]; values: SampleSchemaValues; errors: Record<string, string>; render: (field: SampleRegistryField) => React.ReactNode }) {
  const notes = fields.filter(field => ['conditions', 'inspectionNote', 'document'].includes(field.id))
  const main = fields.filter(field => !notes.includes(field))
  return <div className="space-y-2">
    <div className="grid items-start gap-x-3 gap-y-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 14rem), 1fr))' }}>{main.map(render)}</div>
    {notes.length > 0 && <details open={notes.some(field => errors[field.id] || schemaFieldRequired(field, values) || values[field.id]) || undefined} className="rounded-md border border-dashed border-border px-3 py-2"><summary className="cursor-pointer text-xs font-medium text-muted-foreground">Условия и примечания</summary><div className="mt-2 grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 14rem), 1fr))' }}>{notes.map(render)}</div></details>}
  </div>
}

function SchemaField({ field, values, organizationId, editable, registration, compact = false, newConstructorEntry = false, fillLocked = false, fillUnselected = false, inherited, error, documents, sampleId, onChange }: { field: SampleRegistryField; values: SampleSchemaValues; organizationId: number; editable: boolean; registration: boolean; compact?: boolean; newConstructorEntry?: boolean; fillLocked?: boolean; fillUnselected?: boolean; inherited: boolean; error?: string; documents?: SampleFieldDocumentsController; sampleId?: string; onChange: (value: string) => void }) {
  const { t } = useTranslation()
  const fillEntry = registration && constructorFillEnabled(field) && !newConstructorEntry
  const constructorGroups = useGetAdminPanelGroupsQuery({ organizationId }, { skip: !fillEntry })
  const sourceField = fillEntry ? constructorGroups.data?.find(item => item.id === field.constructorRead?.fieldId) : undefined
  const directoryId = field.directoryId || field.filterDirectoryId || sourceField?.directory_id || sourceField?.demo_directory_id || ''
  const directory = useGetDirectoryQuery({ organizationId, directoryId }, { skip: !directoryId || Boolean(field.constructorFieldId) && !newConstructorEntry && !(values[field.id] ?? '').startsWith('@directory:'), pollingInterval: 3000, refetchOnMountOrArgChange: true })
  const directoryData = allowedDirectoryQueryData(directory, { organizationId, directoryId })
  const [recordOpen, setRecordOpen] = useState(false)
  useEffect(() => {
    if (newConstructorEntry && !field.constructorRead && field.sourceLabel?.endsWith('→ Вид пробы') && !values[field.id]) {
      const primary = directoryData?.records.find(row => row.label === 'Первичная')
      if (primary) onChange('@directory:' + primary.id)
    }
  }, [newConstructorEntry, field.constructorRead, field.id, field.sourceLabel, directoryData, values[field.id]])
  const id = `sample-schema-${field.id}`
  const value = values[field.id] ?? ''
  useEffect(() => {
    if (!directoryData) return
    const roleField = directoryData.directory.fields.find(item => item.id.endsWith(':role'))
    if (roleField) setSampleDirectoryRoles(directoryId, Object.fromEntries(directoryData.records.map(row => [row.id, row.values?.[roleField.id] ?? ''])))
  }, [directoryData, directoryId])
  useEffect(() => {
    if (!['sampleType', 'stage', 'inspection'].includes(field.id) || !value || value.startsWith('@directory:') || !directoryData) return
    const matches = directoryData.records.filter(row => row.label === value && !row.archived)
    if (matches.length === 1) onChange('@directory:' + matches[0].id)
  }, [directoryData, field.id, onChange, value])
  const directoryMatches = directoryId ? (directoryData?.records ?? []).filter(row => `@directory:${row.id}` === value || row.id === value) : []
  const directoryLabelMatches = directoryId && directoryMatches.length === 0 ? (directoryData?.records ?? []).filter(row => row.label === value) : []
  const directoryLabel = directoryMatches[0]?.label ?? (directoryLabelMatches.length === 1 ? directoryLabelMatches[0].label : undefined)
  const directoryValue = directoryMatches.length === 0
    ? (directoryData?.records ?? []).filter(row => !row.archived && row.label === value)
    : []
  const selectValue = directoryValue.length === 1 && !value.startsWith('@directory:') ? `@directory:${directoryValue[0].id}` : value
  const readonly = fillEntry ? fillLocked : newConstructorEntry && field.constructorFieldId && !field.constructorAutomatic && field.id !== 'code' ? false : schemaFieldReadonly(field, values, inherited)
  const fillType = fillEntry ? (sourceField?.type === 'date' ? 'date' : sourceField?.type === 'integer' || sourceField?.type === 'decimal' ? 'number' : sourceField?.type === 'dropdown' || directoryId ? 'select' : field.type) : field.type
  const inactive = field.sourceState === 'archived' || field.sourceState === 'missing'
  const disabled = !editable || inactive
  const required = fillEntry || schemaFieldRequired(field, values)
  const props = { id, value, disabled, readOnly: readonly, required, 'aria-invalid': Boolean(error) || undefined, 'aria-describedby': error ? `${id}-error` : undefined, onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(event.target.value) }
  const choices = field.id === 'stage' ? registration ? ['Поступила', 'Запланирован отбор'] : [...SAMPLE_STAGES] : field.id === 'inspection' ? [...SAMPLE_INSPECTIONS] : field.type === 'checkbox' ? ['true', 'false'] : field.filterOptions?.length ? field.filterOptions : sourceField?.dropdown_choices ?? []
  if (field.id === 'stage' && value && !choices.includes(value)) choices.unshift(value)
  const selectClass = compact ? 'h-8' : undefined
  const directoryOptions = [
    ...(value && !directoryData?.records.some(row => `@directory:${row.id}` === value || row.id === value) && (directoryData?.records ?? []).filter(row => row.label === value).length !== 1 ? [{ value, label: 'Ранее выбранное значение недоступно' }] : []),
    ...(directoryData?.records ?? []).filter(row => !newConstructorEntry || !field.sourceLabel?.endsWith('→ Вид пробы') || row.label === 'Первичная').filter(row => !newConstructorEntry || !field.sourceLabel?.endsWith('→ Тип пробы') || ['Патрубок', 'Фрагмент / темплет', 'Планки'].includes(row.label)).filter(row => {
      if (field.id !== 'stage' || !registration) return true
      const roleField = directoryData?.directory.fields.find(item => item.id.endsWith(':role'))
      const role = (roleField ? row.values?.[roleField.id] : undefined) ?? sampleDirectoryRole(directoryId, '@directory:' + row.id) ?? row.label
      return (SAMPLE_REGISTRATION_STAGE_ROLES as readonly string[]).includes(role)
    }).filter(row => !row.archived || `@directory:${row.id}` === value).map(row => ({ value: `@directory:${row.id}`, label: `${row.label}${row.archived ? ' (архив)' : ''}`, disabled: row.archived })),
  ]
  return <div className={compact ? 'min-w-0 space-y-1' : 'min-w-0 space-y-1.5'} data-schema-field={field.id} data-field={field.id}>
    <Label htmlFor={id} className={compact ? 'text-xs font-medium leading-snug' : undefined}>{newConstructorEntry ? sampleCatalogLabel(field).replace(/^[^·]+ · /, '') : sampleCatalogLabel(field)}{required ? <><span className="ml-1 text-destructive" aria-hidden="true">*</span><span className="sr-only">{t('samples.required')}</span></> : null}</Label>
    {field.id === 'photo' ? <div className="flex flex-wrap items-center gap-3">
      {value ? <img src={value} alt="Фото пробы" className="h-20 w-20 rounded-lg border border-border object-cover" /> : <span className="flex h-20 w-20 items-center justify-center rounded-lg border border-border bg-muted/30 text-xs text-muted-foreground">Нет фото</span>}
      {editable ? <div className="space-y-1"><Input id={id} type="file" accept="image/*" disabled={disabled} className="max-w-60" onChange={event => { const file = event.target.files?.[0]; if (!file || !file.type.startsWith('image/')) return; const reader = new FileReader(); reader.onload = () => { if (typeof reader.result === 'string') onChange(reader.result) }; reader.readAsDataURL(file) }} />{value ? <Button type="button" variant="ghost" size="sm" onClick={() => onChange('')}>Удалить фото</Button> : null}</div> : null}
    </div> : readonly ? <Input {...props} value={fillUnselected ? '' : directoryLabel || (field.constructorRead ? value || t('samples.field-source.no-value') : registration && (field.id === 'code' || field.constructorAutomatic) ? 'Формируется автоматически' : value)} />
      : directoryId ? <><SampleSelect id={id} value={selectValue} disabled={disabled || directory.isLoading || directory.isError || Boolean(directoryData?.directory.archived)} className={selectClass} emptyLabel="Выберите значение" options={directoryOptions} aria-invalid={Boolean(error) || undefined} aria-describedby={error ? `${id}-error` : undefined} onChange={onChange} />{directoryData?.directory.permissions.create ? <Button type="button" size="sm" variant="outline" className="mt-1.5" disabled={disabled} onClick={() => setRecordOpen(true)}>{t('samples.field-source.new-directory-value')}</Button> : null}{recordOpen && directoryData ? <RecordDialog open organizationId={organizationId} directory={directoryData.directory} records={directoryData.records} record={null} onClose={() => setRecordOpen(false)} onCreated={record => onChange('@directory:' + record.id)} /> : null}{directory.isError ? <p className="text-xs text-destructive">Справочник временно недоступен.</p> : null}</>
        : fillType === 'select' || fillType === 'checkbox' || field.type === 'select' || field.type === 'checkbox' ? <SampleSelect id={id} value={value} disabled={disabled} className={selectClass} emptyLabel={!['stage', 'inspection'].includes(field.id) ? 'Выберите значение' : undefined} options={choices.map(choice => ({ value: choice, label: field.type === 'checkbox' ? choice === 'true' ? 'Да' : 'Нет' : choice }))} aria-invalid={Boolean(error) || undefined} aria-describedby={error ? `${id}-error` : undefined} onChange={onChange} />
          : field.type === 'document' && documents ? <SampleDocumentField field={field} controller={documents} compact={compact} organizationId={organizationId} sampleId={sampleId} disabled={disabled} legacyValue={value} />
            : field.type === 'text' && ['conditions', 'inspectionNote', 'document'].includes(field.id) ? <Textarea {...props} rows={2} maxLength={field.constraints?.maxLength ?? undefined} />
              : fillType === 'date' || field.type === 'date' ? <SampleDateField id={id} value={value} disabled={disabled} compact={compact} aria-invalid={Boolean(error) || undefined} aria-describedby={error ? `${id}-error` : undefined} onChange={onChange} />
                : <Input {...props} className={compact ? 'h-8 bg-card' : 'bg-card'} type={fillType === 'number' || field.type === 'number' ? 'number' : field.type === 'email' ? 'email' : field.type === 'phone' ? 'tel' : 'text'} min={field.constraints?.min ?? undefined} max={field.constraints?.max ?? undefined} step={fillType === 'number' || field.type === 'number' ? field.constraints?.integer ? 1 : field.constraints?.step ?? 'any' : undefined} maxLength={field.constraints?.maxLength ?? undefined} />}
    {readonly && field.id !== 'code' ? <p className="text-xs text-muted-foreground">{fillUnselected ? t('samples.constructor-fill.choose-record-first') : fillLocked ? t('samples.constructor-fill.existing-readonly') : field.constructorRead ? t('samples.field-source.read-only') : field.constructorFieldId || values['constructor-root-node'] ? 'Обновляется из конструктора БД' : 'Унаследовано от исходной пробы'}</p> : fillEntry ? <p className="text-xs text-muted-foreground">{t('samples.field-source.constructor-mode-fill')}</p> : null}
    {error ? <p id={`${id}-error`} role="alert" className="text-xs text-destructive">{error}</p> : null}
  </div>
}
