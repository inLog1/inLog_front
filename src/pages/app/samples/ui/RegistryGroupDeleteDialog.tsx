import { useTranslation } from 'react-i18next'
import { Button } from '../../../../shared/ui/button'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../../../shared/ui/alert-dialog'
import { sampleGroupId } from '../../../../entities/sample/model/section-schema'
import { registrationSteps, type RegistrationStep, type SampleRegistryConfig } from '../model/registry-config'
import { SampleSelect } from './SampleSelect'

export function RegistryGroupDeleteDialog({
  config,
  pendingDelete,
  transferTo,
  onTransferToChange,
  onOpenChange,
  onConfirm,
}: {
  config: SampleRegistryConfig
  pendingDelete: RegistrationStep | null
  transferTo: string
  onTransferToChange: (value: string) => void
  onOpenChange: (open: boolean) => void
  onConfirm: () => void
}) {
  const { t } = useTranslation()
  const steps = registrationSteps(config)
  const occupants = pendingDelete ? config.fields.filter(field => field.section === sampleGroupId(pendingDelete.id)) : []
  return (
    <AlertDialog open={pendingDelete != null} onOpenChange={onOpenChange}>
      <AlertDialogContent className="z-[70]">
        <AlertDialogHeader>
          <AlertDialogTitle>{t('samples.settings.delete-group')}</AlertDialogTitle>
          <AlertDialogDescription>{occupants.length ? t('samples.settings.delete-group-occupied', { name: pendingDelete?.label ?? '' }) : t('samples.settings.delete-group-empty', { name: pendingDelete?.label ?? '' })}</AlertDialogDescription>
        </AlertDialogHeader>
        {occupants.length ? <label className="grid gap-1 text-sm">{t('samples.settings.transfer-fields')}<SampleSelect aria-label={t('samples.settings.transfer-group')} value={transferTo} options={steps.filter(item => item.id !== pendingDelete?.id).map(item => ({ value: sampleGroupId(item.id), label: item.label }))} onChange={onTransferToChange} /></label> : null}
        <AlertDialogFooter>
          <AlertDialogCancel>{t('samples.settings.cancel')}</AlertDialogCancel>
          <Button type="button" variant="destructive" disabled={occupants.length > 0 && !transferTo} onClick={onConfirm}>{t('samples.settings.delete')}</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
