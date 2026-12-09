import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { inheritAccess } from '../../../../entities/personnel/model/access'
import { FIELD_CONSUMERS } from '../../../../entities/personnel/model/system-records'
import type { DirectoryDefinition, PersonnelAccessRule, PersonnelField, PersonnelFieldOrigin, PersonnelFieldType } from '../../../../entities/personnel/model/types'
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

const FIELD_TYPES = PERSONNEL_FIELD_TYPES.filter((type) => type !== 'directory')

export type CardSelection =
  | { kind: 'tab'; id: string }
  | { kind: 'block'; id: string }
  | { kind: 'field'; id: string }

type Role = { id: string; displayName: string }

export function PropertiesPanel({
  draft,
  selection,
  roles,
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
  draft: ConstructorDraft
  selection: CardSelection | null
  roles: Role[]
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
      <FieldComposer
        directories={directories}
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
          roles={roles}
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
          roles={roles}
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
          roles={roles}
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
  roles,
  focusToken,
  onChange,
  onSelect,
  onApply,
  onCompose,
  onDuplicate,
}: {
  draft: ConstructorDraft
  tabId: string
  roles: Role[]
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
      <Section title={t('personnel.constructor.sections.access')}>
        <AccessEditor rule={tab.access ?? inheritAccess()} roles={roles} onChange={(access) => onChange(updateTab(draft, tab.id, { access }))} />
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
          {canDeleteTab(draft, tab) ? <Button type="button" variant="outline" size="sm" onClick={() => onApply(deleteTab(draft, tab.id))}>{t('personnel.constructor.remove-tab')}</Button> : null}
        </div>
        <Button type="button" variant="ghost" size="sm" className="justify-start px-0" onClick={() => onCompose({ tabId: tab.id, blockId: null })}>{t('personnel.constructor.add-field')}</Button>
      </Section>
    </>
  )
}

function BlockProperties({
  draft,
  blockId,
  roles,
  occupied,
  focusToken,
  onChange,
  onApply,
  onCompose,
  onDuplicate,
}: {
  draft: ConstructorDraft
  blockId: string
  roles: Role[]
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
      <Section title={t('personnel.constructor.sections.access')}>
        <AccessEditor rule={block.access ?? inheritAccess()} roles={roles} onChange={(access) => onChange(updateBlock(draft, block.id, { access }))} />
      </Section>
      <Section title={t('personnel.constructor.sections.actions')}>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => onCompose({ tabId: block.tabId, blockId: block.id })}>{t('personnel.constructor.add-field')}</Button>
          {canDuplicateBlock(block) ? <Button type="button" variant="outline" size="sm" onClick={onDuplicate}>{t('personnel.constructor.duplicate')}</Button> : null}
          {canHideBlock(draft, block) && block.visible ? <Button type="button" variant="outline" size="sm" onClick={() => onApply(hideBlock(draft, block.id))}>{t('personnel.constructor.hide')}</Button> : null}
          {canDeleteBlock(draft, block, occupied) ? <Button type="button" variant="outline" size="sm" onClick={() => onApply(deleteBlock(draft, block.id, occupied))}>{t('personnel.constructor.remove-block')}</Button> : null}
        </div>
      </Section>
    </>
  )
}

function FieldProperties({
  draft,
  fieldId,
  roles,
  occupied,
  directories,
  focusToken,
  onChange,
  onApply,
  onDuplicate,
}: {
  draft: ConstructorDraft
  fieldId: string
  roles: Role[]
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
  const attribute = attributes.find((item) => item.id === attributeId)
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
          <label className="grid gap-1 text-sm">
            {t('personnel.directory')}
            <select
              className={controlClass}
              value={field.directoryKey ?? ''}
              disabled={field.system || linked}
              aria-label={t('personnel.directory')}
              onChange={(event) => onChange(updateField(draft, field.id, { directoryKey: event.target.value || null, type: 'directory', origin: { type: 'directory' } }))}
            >
              <option value="">{t('personnel.constructor.directory-unused')}</option>
              {manual.map((directory) => <option key={directory.id} value={directory.key ?? directory.id}>{directory.title}</option>)}
            </select>
          </label>
        ) : null}
        {attribute ? (
          <p className="text-sm text-muted-foreground">{t('personnel.constructor.attribute')}: {attribute.label}</p>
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
      <Section title={t('personnel.constructor.sections.access')}>
        <AccessEditor rule={field.access ?? inheritAccess()} roles={roles} onChange={(access) => onChange(updateField(draft, field.id, { access }))} />
      </Section>
      {field.system ? <p className="rounded-md border border-border bg-muted/50 px-3 py-2 text-xs text-muted-foreground">{t('personnel.constructor.system-locked')}</p> : null}
      <Section title={t('personnel.constructor.sections.actions')}>
        <div className="flex flex-wrap gap-2">
          {canDuplicateField(field) ? <Button type="button" variant="outline" size="sm" onClick={onDuplicate}>{t('personnel.constructor.duplicate')}</Button> : null}
          {canHideField(field) && field.visible ? <Button type="button" variant="outline" size="sm" onClick={() => onApply(hideField(draft, field.id))}>{t('personnel.constructor.hide')}</Button> : null}
          {canDeleteField(field, occupied) ? <Button type="button" variant="outline" size="sm" onClick={() => onApply(deleteField(draft, field.id, occupied))}>{t('personnel.constructor.remove-field')}</Button> : null}
        </div>
        {!canDeleteField(field, occupied) ? <p className="text-xs text-muted-foreground">{t('personnel.constructor.hide-instead')}</p> : null}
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
    document.getElementById(id)?.focus()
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

function AccessEditor({ rule, roles, onChange }: { rule: PersonnelAccessRule; roles: Role[]; onChange: (rule: PersonnelAccessRule) => void }) {
  const { t } = useTranslation()
  return (
    <div className="grid gap-2">
      <label className="grid gap-1 text-sm">
        {t('personnel.constructor.access')}
        <select
          className={controlClass}
          value={rule.mode}
          aria-label={t('personnel.constructor.access')}
          onChange={(event) => onChange(event.target.value === 'roles' ? { mode: 'roles', viewRoleIds: rule.viewRoleIds, editRoleIds: rule.editRoleIds } : inheritAccess())}
        >
          <option value="inherit">{t('personnel.constructor.access-inherit')}</option>
          <option value="roles">{t('personnel.constructor.access-roles')}</option>
        </select>
      </label>
      {rule.mode === 'roles' ? roles.map((role) => (
        <fieldset key={role.id} className="grid gap-1 rounded-md border border-border px-2 py-2">
          <legend className="px-1 text-xs text-muted-foreground">{role.displayName}</legend>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={rule.viewRoleIds.includes(role.id)}
              onChange={(event) => {
                const viewRoleIds = event.target.checked ? [...rule.viewRoleIds, role.id] : rule.viewRoleIds.filter((id) => id !== role.id)
                onChange({ ...rule, viewRoleIds, editRoleIds: rule.editRoleIds.filter((id) => viewRoleIds.includes(id)) })
              }}
            />
            {t('personnel.constructor.can-view')}
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={rule.editRoleIds.includes(role.id)}
              onChange={(event) => {
                const editRoleIds = event.target.checked ? [...rule.editRoleIds, role.id] : rule.editRoleIds.filter((id) => id !== role.id)
                const viewRoleIds = event.target.checked && !rule.viewRoleIds.includes(role.id) ? [...rule.viewRoleIds, role.id] : rule.viewRoleIds
                onChange({ ...rule, viewRoleIds, editRoleIds })
              }}
            />
            {t('personnel.constructor.can-edit')}
          </label>
        </fieldset>
      )) : null}
    </div>
  )
}

function FieldComposer({
  directories,
  onCancel,
  onCreate,
}: {
  directories: DirectoryDefinition[]
  onCancel: () => void
  onCreate: (field: PersonnelField) => void
}) {
  const { t } = useTranslation()
  const [label, setLabel] = useState(t('personnel.custom-field'))
  const [type, setType] = useState<PersonnelFieldType>('text')
  const [directoryKey, setDirectoryKey] = useState('')
  const [attributeId, setAttributeId] = useState('')
  const manual = directories.filter((item) => !item.archived)
  const attributes = manual.flatMap((directory) => directory.fields.filter((field) => !field.archived).map((field) => ({ ...field, directory })))
  const make = (origin: PersonnelFieldOrigin, next: Partial<PersonnelField> = {}): PersonnelField => ({
    id: `new:field:${crypto.randomUUID()}`,
    key: 'custom',
    label,
    tabId: '',
    blockId: null,
    group: 'custom',
    type,
    directoryKey: null,
    required: false,
    visible: true,
    system: false,
    archived: false,
    order: 0,
    sourceOwned: false,
    access: inheritAccess(),
    origin,
    ...next,
  })
  return (
    <div className="grid gap-3 p-4">
      <h2 className="text-sm font-semibold">{t('personnel.constructor.add-field')}</h2>
      <label className="grid gap-1 text-sm">
        <span>{t('personnel.field-label')}<RequiredMark /></span>
        <Input aria-label={t('personnel.field-label')} value={label} maxLength={120} onChange={(event) => setLabel(event.target.value)} />
      </label>
      <select className={controlClass} value={type} onChange={(event) => setType(event.target.value as PersonnelFieldType)} aria-label={t('personnel.field-type')}>
        {FIELD_TYPES.map((item) => <option key={item} value={item}>{t(`personnel.types.${item}`)}</option>)}
      </select>
      <Button type="button" disabled={!label.trim()} onClick={() => onCreate(make({ type: 'custom' }))}>{t('personnel.constructor.origin-custom')}</Button>
      <label className="grid gap-1 text-sm">
        {t('personnel.directory')}
        <select className={controlClass} value={directoryKey} aria-label={t('personnel.directory')} onChange={(event) => setDirectoryKey(event.target.value)}>
          <option value="">{t('personnel.choose')}</option>
          {manual.map((directory) => <option key={directory.id} value={directory.key ?? directory.id}>{directory.title}</option>)}
        </select>
      </label>
      <Button
        type="button"
        variant="outline"
        disabled={!directoryKey}
        onClick={() => onCreate(make({ type: 'directory' }, { type: 'directory', directoryKey, label: manual.find((item) => (item.key ?? item.id) === directoryKey)?.title ?? label }))}
      >
        {t('personnel.constructor.origin-directory')}
      </Button>
      <label className="grid gap-1 text-sm">
        {t('personnel.constructor.attribute')}
        <select className={controlClass} value={attributeId} aria-label={t('personnel.constructor.attribute')} onChange={(event) => setAttributeId(event.target.value)}>
          <option value="">{t('personnel.choose')}</option>
          {attributes.map((attribute) => <option key={attribute.id} value={attribute.id}>{attribute.label}</option>)}
        </select>
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={!attributeId} onClick={() => {
          const attribute = attributes.find((item) => item.id === attributeId)
          if (!attribute) return
          onCreate(make({ type: 'attribute', attributeId: attribute.id }, { label: attribute.label, type: attribute.type, constraints: attribute.constraints }))
        }}
        >
          {t('personnel.constructor.origin-attribute')}
        </Button>
        <Button type="button" variant="outline" disabled={!attributeId} onClick={() => {
          const attribute = attributes.find((item) => item.id === attributeId)
          if (!attribute) return
          onCreate(make({ type: 'attribute-copy', attributeId: attribute.id }, { label: attribute.label, type: attribute.type, constraints: attribute.constraints }))
        }}
        >
          {t('personnel.constructor.origin-copy')}
        </Button>
      </div>
      <Button type="button" variant="ghost" onClick={onCancel}>{t('personnel.constructor.cancel')}</Button>
    </div>
  )
}
