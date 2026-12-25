import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CATALOG_ATTRIBUTE_TYPES, type CatalogAttributeType, type DirectoryAttributeConstraints } from '../../../entities/personnel/model/types'
import { constraintsForTypeChange } from '../model/attribute-field'
import { Button } from '../../../shared/ui/button'
import { Input } from '../../../shared/ui/input'
import { Switch } from '../../../shared/ui/switch'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../shared/ui/select'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../../shared/ui/dialog'
import { AttributeFieldConstraints } from './AttributeFieldConstraints'
import { useUnsavedSource } from '../../../shared/session/unsaved-work'

export type AttributeSettingsValue = { label: string; required: boolean; visible: boolean; type?: CatalogAttributeType; constraints?: DirectoryAttributeConstraints; groupId?: string }
export function AttributeSettingsDialog({ initial, typeLabel, constraintType, groups, lockedType = true, lockedGroup = false, lockedName = false, lockedRequired = false, lockedVisible = false, lockedConstraints = false, maxLength = 120, description, onClose, onSave }: {
  initial: AttributeSettingsValue; typeLabel: string; constraintType?: CatalogAttributeType; lockedName?: boolean; lockedRequired?: boolean; lockedVisible?: boolean; lockedConstraints?: boolean; maxLength?: number; description?: string
  onClose: () => void; onSave: (value: AttributeSettingsValue) => Promise<void>
  groups?: { id: string; label: string }[]; lockedGroup?: boolean; lockedType?: boolean
}) {
  const { t } = useTranslation()
  const [value, setValue] = useState(initial)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  useUnsavedSource('catalog-attribute-editor', JSON.stringify(value) !== JSON.stringify(initial))
  const submit = async () => {
    if (pending || !value.label.trim()) return
    setPending(true); setError('')
    try { await onSave({ ...value, label: value.label.trim() }); onClose() } catch (caught) { setError(caught instanceof Error ? caught.message : t('directories.errors.generic')) } finally { setPending(false) }
  }
  return <Dialog open onOpenChange={(open) => { if (!open && !pending) onClose() }}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
    <DialogHeader><DialogTitle>{t('directories.catalog.edit')}: {initial.label}</DialogTitle><DialogDescription>{description ?? t('directories.catalog.edit-linked-description')}</DialogDescription></DialogHeader>
    <form className="grid gap-4" onSubmit={(event) => { event.preventDefault(); void submit() }}>
      <label className="grid gap-1 text-sm">{t('personnel.field-label')}<Input autoFocus value={value.label} required maxLength={maxLength} disabled={lockedName || pending} onChange={(event) => setValue({ ...value, label: event.target.value })} /></label>
      {groups ? <label className="grid gap-1 text-sm">{t('directories.catalog.columns.group')}<Select value={value.groupId} disabled={lockedGroup || pending} onValueChange={(groupId) => setValue({ ...value, groupId })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{groups.map((group) => <SelectItem key={group.id} value={group.id}>{group.label}</SelectItem>)}</SelectContent></Select></label> : null}
      <label className="grid gap-1 text-sm">{t('personnel.constructor.choose-data-type')}{lockedType || !constraintType ? <Input value={typeLabel} disabled /> : <Select value={value.type ?? constraintType} disabled={pending} onValueChange={(type: CatalogAttributeType) => setValue({ ...value, type, constraints: constraintsForTypeChange(type) })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{CATALOG_ATTRIBUTE_TYPES.map((type) => <SelectItem key={type} value={type}>{t(`directories.catalog.types.${type}`)}</SelectItem>)}</SelectContent></Select>}</label>
      {constraintType ? <AttributeFieldConstraints type={value.type ?? constraintType} constraints={value.constraints ?? {}} disabled={lockedConstraints || pending} onChange={(constraints) => setValue({ ...value, constraints })} /> : null}
      <label className="flex items-center justify-between gap-2 text-sm">{t('personnel.required')}<Switch checked={value.required} disabled={lockedRequired || pending} onCheckedChange={(required) => setValue({ ...value, required, visible: required || value.visible })} /></label>
      <label className="flex items-center justify-between gap-2 text-sm">{t('personnel.visible')}<Switch checked={value.visible} disabled={lockedVisible || pending} onCheckedChange={(visible) => setValue({ ...value, visible, required: visible && value.required })} /></label>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      <DialogFooter><Button type="button" variant="outline" disabled={pending} onClick={onClose}>{t('directories.cancel')}</Button><Button type="submit" disabled={pending || !value.label.trim()}>{t('directories.save')}</Button></DialogFooter>
    </form>
  </DialogContent></Dialog>
}
