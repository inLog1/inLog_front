import { useEffect, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { PersonnelFieldComposer } from '../../../../entities/personnel'
import { useGetSampleRegistryConfigQuery } from '../../../../entities/sample/model/sampleApi'
import { sampleAttributeSourceGroups } from '../../../../entities/sample/model/section-schema'
import { FIELD_CONSUMERS } from '../../../../entities/personnel/model/system-records'
import type { DirectoryDefinition, PersonnelFieldType } from '../../../../entities/personnel/model/types'
import { PERSONNEL_FIELD_TYPES } from '../../../../entities/personnel/model/types'
import { Button } from '../../../../shared/ui/button'
import { Input } from '../../../../shared/ui/input'
import { Switch } from '../../../../shared/ui/switch'
import {
  canDeleteBlock,
  canDeleteField,
  canDeleteTab,
  canDuplicateBlock,
  canDuplicateField,
  canDuplicateTab,
  canHideBlock,
  canHideField,
  addBlock,
  canHideTab,
  deleteBlock,
  deleteField,
  deleteTab,
  duplicateBlock,
  duplicateField,
  duplicateTab,
  hideBlock,
  hideField,
  hideTab,
  identityField,
  insertField,
  moveBlockToTab,
  placeField,
  updateBlock,
  updateField,
  updateTab,
  type ConstructorDraft,
  type DraftFailure,
} from '../../model/constructor-draft'
import { RequiredMark } from './chrome'
import { controlClass } from './controls'

export type CardSelection =
  | { kind: 'tab'; id: string }
  | { kind: 'block'; id: string }
  | { kind: 'field'; id: string }

export function PropertiesPanel({
  organizationId,
  draft,
  selection,
  occupied,
  directories,
  composer,
  focusToken,
  notice,
  onChange,
  onSelect,
  onCompose,
  onFailure,
  onClearNotice,
}: {
  organizationId: number
  draft: ConstructorDraft
  selection: CardSelection | null
  occupied: ReadonlySet<string>
  directories: DirectoryDefinition[]
  composer: { tabId: string; blockId: string | null } | null
  focusToken: number
  notice: string
  onChange: (draft: ConstructorDraft) => void
  onSelect: (selection: CardSelection) => void
  onCompose: (target: { tabId: string; blockId: string | null } | null) => void
  onFailure: (failure: DraftFailure) => void
  onClearNotice: () => void
}) {
  const { t } = useTranslation()
  const sampleSources = useGetSampleRegistryConfigQuery(organizationId)
  const apply = (result: ConstructorDraft | DraftFailure) => {
    if (typeof result === 'string') onFailure(result)
    else {
      onClearNotice()
      onChange(result)
    }
  }
  const copyName = (label: string) => t('personnel.constructor.copy-name', { name: label })

  if (composer) {
    return (
      <PersonnelFieldComposer
        organizationId={organizationId}
        directories={directories}
        additionalGroups={sampleSources.currentData ? sampleAttributeSourceGroups(sampleSources.currentData) : []}
        onCancel={() => onCompose(null)}
        onCreate={(field) => {
          const next = insertField(draft, { ...field, tabId: composer.tabId, blockId: composer.blockId })
          onChange(next)
          onSelect({ kind: 'field', id: field.id })
          onCompose(null)
        }}
      />
    )
  }

  if (!selection) {
    return <p className="flex h-full items-center justify-center p-6 text-center text-sm text-muted-foreground">{t('personnel.constructor.pick')}</p>
  }

  return (
    <div className="grid gap-4 p-4">
      {notice ? <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">{notice}</p> : null}
      {selection.kind === 'tab' ? (
        <TabProperties
          draft={draft}
          tabId={selection.id}
          focusToken={focusToken}
          onChange={onChange}
          onSelect={onSelect}
          onApply={apply}
          onCompose={onCompose}
          onDuplicate={() => {
            const tab = draft.tabs.find((item) => item.id === selection.id)
            if (!tab) return
            const result = duplicateTab(draft, tab.id, copyName)
            if (result === 'protected') onFailure(result)
            else onChange(result)
          }}
        />
      ) : null}
      {selection.kind === 'block' ? (
        <BlockProperties
          draft={draft}
          blockId={selection.id}
          occupied={occupied}
          focusToken={focusToken}
          onChange={onChange}
          onApply={apply}
          onCompose={onCompose}
          onDuplicate={() => {
            const result = duplicateBlock(draft, selection.id, copyName)
            if (result === 'protected') onFailure(result)
            else onChange(result)
          }}
        />
      ) : null}
      {selection.kind === 'field' ? (
        <FieldProperties
          draft={draft}
          fieldId={selection.id}
          occupied={occupied}
          directories={directories}
          focusToken={focusToken}
          onChange={onChange}
          onApply={apply}
          onDuplicate={() => {
            const result = duplicateField(draft, selection.id, copyName)
            if (result === 'protected') onFailure(result)
            else onChange(result)
          }}
        />
      ) : null}
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-3 border-t border-border pt-3 first:border-t-0 first:pt-0">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h3>
      {children}
    </section>
  )
}

function TabProperties({
  draft,
  tabId,
  focusToken,
  onChange,
  onSelect,
  onApply,
  onCompose,
  onDuplicate,
}: {
  draft: ConstructorDraft
  tabId: string
  focusToken: number
  onChange: (draft: ConstructorDraft) => void
  onSelect: (selection: CardSelection) => void
  onApply: (result: ConstructorDraft | DraftFailure) => void
  onCompose: (target: { tabId: string; blockId: string | null } | null) => void
  onDuplicate: () => void
}) {
  const { t } = useTranslation()
  const tab = draft.tabs.find((item) => item.id === tabId)
  if (!tab) return null
  return (
    <>
      <header>
        <p className="text-xs text-muted-foreground">{t('personnel.constructor.tab')}</p>
        <p className="text-sm font-semibold">{tab.system ? t('personnel.constructor.system') : t('personnel.constructor.custom')}</p>
      </header>
      <Section title={t('personnel.constructor.sections.main')}>
        <NameField id={`tab-${tab.id}`} label={t('personnel.tab-label')} value={tab.label} maxLength={80} focusToken={focusToken} onChange={(label) => onChange(updateTab(draft, tab.id, { label }))} />
      </Section>
      <Section title={t('personnel.constructor.sections.display')}>
        <Toggle
          label={t('personnel.visible')}
          checked={tab.visible !== false}
          disabled={!canHideTab(draft, tab) && tab.visible !== false}
          onChange={(checked) => onApply(checked ? updateTab(draft, tab.id, { visible: true, archived: false }) : hideTab(draft, tab.id))}
        />
      </Section>
      <Section title={t('personnel.constructor.sections.actions')}>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => {
            const created = addBlock(draft, tab.id, 'single', t('personnel.constructor.new-block'))
            onChange(created.draft)
            onSelect({ kind: 'block', id: created.id })
          }}
          >{t('personnel.constructor.add-block')}</Button>
          <Button type="button" variant="outline" size="sm" onClick={() => {
            const created = addBlock(draft, tab.id, 'repeating', t('personnel.constructor.new-repeating'))
            onChange(created.draft)
            onSelect({ kind: 'block', id: created.id })
          }}
          >{t('personnel.constructor.add-repeating')}</Button>
          {canDuplicateTab(tab) ? <Button type="button" variant="outline" size="sm" onClick={onDuplicate}>{t('personnel.constructor.duplicate')}</Button> : null}
          {canHideTab(draft, tab) && tab.visible !== false ? <Button type="button" variant="outline" size="sm" onClick={() => onApply(hideTab(draft, tab.id))}>{t('personnel.constructor.hide')}</Button> : null}
          {canDeleteTab(draft, tab) ? <Button type="button" variant="outline" size="sm" onClick={() => { if (typeof window === 'undefined' || window.confirm(t('personnel.constructor.delete-confirm'))) onApply(deleteTab(draft, tab.id)) }}>{t('personnel.constructor.remove-tab')}</Button> : null}
        </div>
        <Button type="button" variant="ghost" size="sm" className="justify-start px-0" onClick={() => onCompose({ tabId: tab.id, blockId: null })}>{t('personnel.constructor.add-field')}</Button>
      </Section>
    </>
  )
}

function BlockProperties({
  draft,
  blockId,
  occupied,
  focusToken,
  onChange,
  onApply,
  onCompose,
  onDuplicate,
}: {
  draft: ConstructorDraft
  blockId: string
  occupied: ReadonlySet<string>
  focusToken: number
  onChange: (draft: ConstructorDraft) => void
  onApply: (result: ConstructorDraft | DraftFailure) => void
  onCompose: (target: { tabId: string; blockId: string | null } | null) => void
  onDuplicate: () => void
}) {
  const { t } = useTranslation()
  const block = draft.blocks.find((item) => item.id === blockId)
  if (!block) return null
  return (
    <>
      <header>
        <p className="text-xs text-muted-foreground">{block.kind === 'repeating' ? t('personnel.constructor.kind-repeating') : t('personnel.constructor.kind-single')}</p>
        <p className="text-sm font-semibold">{block.system ? t('personnel.constructor.system') : t('personnel.constructor.custom')}</p>
      </header>
      <Section title={t('personnel.constructor.sections.main')}>
        <NameField id={`block-${block.id}`} label={t('personnel.constructor.block-name')} value={block.label} maxLength={80} focusToken={focusToken} onChange={(label) => onChange(updateBlock(draft, block.id, { label }))} />
        <label className="grid gap-1 text-sm">
          {t('personnel.tab')}
          <select className={controlClass} value={block.tabId} aria-label={t('personnel.tab')} onChange={(event) => onChange(moveBlockToTab(draft, block.id, event.target.value))}>
            {draft.tabs.filter((item) => item.visible !== false && !item.archived).map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        <p className="text-sm text-muted-foreground">{t('personnel.constructor.block-kind')}: {block.kind === 'repeating' ? t('personnel.constructor.kind-repeating') : t('personnel.constructor.kind-single')}</p>
      </Section>
      <Section title={t('personnel.constructor.sections.display')}>
        <Toggle
          label={t('personnel.visible')}
          checked={block.visible && !block.archived}
          disabled={!canHideBlock(draft, block) && block.visible}
          onChange={(checked) => onApply(checked ? updateBlock(draft, block.id, { visible: true, archived: false }) : hideBlock(draft, block.id))}
        />
      </Section>
      <Section title={t('personnel.constructor.sections.actions')}>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => onCompose({ tabId: block.tabId, blockId: block.id })}>{t('personnel.constructor.add-field')}</Button>
          {canDuplicateBlock(block) ? <Button type="button" variant="outline" size="sm" onClick={onDuplicate}>{t('personnel.constructor.duplicate')}</Button> : null}
          {canHideBlock(draft, block) && block.visible ? <Button type="button" variant="outline" size="sm" onClick={() => onApply(hideBlock(draft, block.id))}>{t('personnel.constructor.hide')}</Button> : null}
          {canDeleteBlock(draft, block) ? <Button type="button" variant="outline" size="sm" onClick={() => { if (typeof window === 'undefined' || window.confirm(t('personnel.constructor.delete-confirm'))) onApply(deleteBlock(draft, block.id, occupied)) }}>{t('personnel.constructor.remove-block')}</Button> : null}
        </div>
      </Section>
    </>
  )
}

function FieldProperties({
  draft,
  fieldId,
  occupied,
  directories,
  focusToken,
  onChange,
  onApply,
  onDuplicate,
}: {
  draft: ConstructorDraft
  fieldId: string
  occupied: ReadonlySet<string>
  directories: DirectoryDefinition[]
  focusToken: number
  onChange: (draft: ConstructorDraft) => void
  onApply: (result: ConstructorDraft | DraftFailure) => void
  onDuplicate: () => void
}) {
  const { t } = useTranslation()
  const field = draft.fields.find((item) => item.id === fieldId)
  if (!field) return null
  const linked = field.origin?.type === 'attribute'
  const manual = directories.filter((item) => !item.archived)
  const attributes = manual.flatMap((directory) => directory.fields.filter((item) => !item.archived).map((item) => ({ ...item, directory })))
  const attributeId = field.origin?.type === 'attribute' || field.origin?.type === 'attribute-copy' ? field.origin.attributeId : null
  const attribute = attributeId ? attributes.find((item) => item.id === attributeId) : undefined
  const identity = identityField(field)
  return (
    <>
      <header>
        <p className="text-xs text-muted-foreground">{t('personnel.constructor.field')}</p>
        <p className="text-sm font-semibold">{field.system ? t('personnel.constructor.system') : t('personnel.constructor.custom')}</p>
        {(FIELD_CONSUMERS[field.key] ?? []).length > 0 ? (
          <p className="text-xs text-muted-foreground">{t('personnel.constructor.field-used', { tables: (FIELD_CONSUMERS[field.key] ?? []).map((id) => t(`personnel.constructor.tables.${id}`)).join(', ') })}</p>
        ) : null}
      </header>
      <Section title={t('personnel.constructor.sections.main')}>
        <NameField id={`field-${field.id}`} label={t('personnel.field-label')} value={field.label} maxLength={120} disabled={linked} focusToken={focusToken} onChange={(label) => onChange(updateField(draft, field.id, { label }))} />
        <label className="grid gap-1 text-sm">
          {t('personnel.field-type')}
          <select
            className={controlClass}
            value={field.type}
            disabled={field.system || linked}
            aria-label={t('personnel.field-type')}
            onChange={(event) => {
              const type = event.target.value as PersonnelFieldType
              onChange(updateField(draft, field.id, { type, directoryKey: type === 'directory' ? field.directoryKey : null }))
            }}
          >
            {PERSONNEL_FIELD_TYPES.map((type) => <option key={type} value={type}>{t(`personnel.types.${type}`)}</option>)}
          </select>
        </label>
      </Section>
      <Section title={t('personnel.constructor.sections.display')}>
        <Toggle
          label={t('personnel.required')}
          checked={field.required}
          disabled={identity}
          onChange={(checked) => onChange(updateField(draft, field.id, { required: checked, visible: checked ? true : field.visible }))}
        />
        <Toggle
          label={t('personnel.constructor.show-in-card')}
          checked={field.visible && !field.archived}
          disabled={identity}
          onChange={(checked) => onApply(checked ? updateField(draft, field.id, { visible: true, archived: false }) : hideField(draft, field.id))}
        />
      </Section>
      <Section title={t('personnel.constructor.sections.source')}>
        <p className="text-sm">{t(`personnel.constructor.origins.${field.origin?.type ?? 'custom'}`)}</p>
        {field.type === 'directory' ? (
          <select className={controlClass} value={field.directoryKey ?? ''} disabled aria-label={t('personnel.directory')}>
            <option value="">{t('personnel.constructor.directory-unused')}</option>
            {manual.map((directory) => <option key={directory.id} value={directory.key ?? directory.id}>{directory.title}</option>)}
          </select>
        ) : null}
        {attribute ? (
          <div className="grid gap-1">
            <select className={controlClass} value={attribute.id} disabled aria-label={t('personnel.constructor.attribute')}>
              <option value={attribute.id}>{attribute.label}</option>
            </select>
            <p className="text-xs text-muted-foreground">{t('personnel.constructor.attribute-group')}: {attribute.directory.title}</p>
          </div>
        ) : null}
        <label className="grid gap-1 text-sm">
          {t('personnel.tab')}
          <select className={controlClass} value={field.tabId} aria-label={t('personnel.tab')} onChange={(event) => onApply(placeField(draft, field.id, event.target.value, null, occupied))}>
            {draft.tabs.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          {t('personnel.constructor.block')}
          <select
            className={controlClass}
            value={field.blockId ?? ''}
            aria-label={t('personnel.constructor.block')}
            onChange={(event) => onApply(placeField(draft, field.id, field.tabId, event.target.value || null, occupied))}
          >
            <option value="">{t('personnel.constructor.no-block')}</option>
            {draft.blocks.filter((item) => item.tabId === field.tabId).map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        {field.type === 'date' ? (
          <label className="grid gap-1 text-sm">
            {t('personnel.constructor.compare')}
            <select
              className={controlClass}
              value={field.constraints?.compareDateFieldId ?? ''}
              aria-label={t('personnel.constructor.compare')}
              onChange={(event) => onChange(updateField(draft, field.id, {
                constraints: { ...(field.constraints ?? {}), compareDateFieldId: event.target.value || null, compareDateOp: event.target.value ? 'gte' : null },
              }))}
            >
              <option value="">{t('personnel.choose')}</option>
              {draft.fields.filter((item) => item.type === 'date' && item.id !== field.id).map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
          </label>
        ) : null}
      </Section>
      {field.system ? <p className="rounded-md border border-border bg-muted/50 px-3 py-2 text-xs text-muted-foreground">{t('personnel.constructor.system-locked')}</p> : null}
      <Section title={t('personnel.constructor.sections.actions')}>
        <div className="flex flex-wrap gap-2">
          {canDuplicateField(field) ? <Button type="button" variant="outline" size="sm" onClick={onDuplicate}>{t('personnel.constructor.duplicate')}</Button> : null}
          {canHideField(field) && field.visible ? <Button type="button" variant="outline" size="sm" onClick={() => onApply(hideField(draft, field.id))}>{t('personnel.constructor.hide')}</Button> : null}
          {canDeleteField(field) ? <Button type="button" variant="outline" size="sm" onClick={() => { if (typeof window === 'undefined' || window.confirm(t('personnel.constructor.delete-confirm'))) onApply(deleteField(draft, field.id, occupied)) }}>{t('personnel.constructor.remove-field')}</Button> : null}
        </div>
        {!canDeleteField(field) ? <p className="text-xs text-muted-foreground">{t('personnel.constructor.hide-instead')}</p> : null}
      </Section>
    </>
  )
}

function NameField({
  id,
  label,
  value,
  maxLength,
  disabled,
  focusToken,
  onChange,
}: {
  id: string
  label: string
  value: string
  maxLength: number
  disabled?: boolean
  focusToken: number
  onChange: (value: string) => void
}) {
  useEffect(() => {
    if (!focusToken) return
    document.getElementById(id)?.focus({ preventScroll: true })
  }, [focusToken, id])
  return (
    <label className="grid gap-1 text-sm" htmlFor={id}>
      <span>{label}<RequiredMark /></span>
      <Input id={id} data-field={id} aria-label={label} value={value} maxLength={maxLength} disabled={disabled} onChange={(event) => onChange(event.target.value)} />
    </label>
  )
}

function Toggle({ label, checked, disabled, onChange }: { label: string; checked: boolean; disabled?: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-3 text-sm">
      <span>{label}</span>
      <Switch checked={checked} disabled={disabled} onCheckedChange={onChange} aria-label={label} />
    </label>
  )
}
