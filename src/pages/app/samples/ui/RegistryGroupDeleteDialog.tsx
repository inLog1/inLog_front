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
  const steps = registrationSteps(config)
  const occupants = pendingDelete ? config.fields.filter(field => field.section === sampleGroupId(pendingDelete.id)) : []
  return (
    <AlertDialog open={pendingDelete != null} onOpenChange={onOpenChange}>
      <AlertDialogContent className="z-[70]">
        <AlertDialogHeader>
          <AlertDialogTitle>Удалить группу</AlertDialogTitle>
          <AlertDialogDescription>{occupants.length ? `В группе «${pendingDelete?.label}» есть поля. Перенесите их в другую группу и удалите этап.` : `Удалить пустую группу «${pendingDelete?.label}»?`}</AlertDialogDescription>
        </AlertDialogHeader>
        {occupants.length ? <label className="grid gap-1 text-sm">Перенести поля в<SampleSelect aria-label="Группа для переноса полей" value={transferTo} options={steps.filter(item => item.id !== pendingDelete?.id).map(item => ({ value: sampleGroupId(item.id), label: item.label }))} onChange={onTransferToChange} /></label> : null}
        <AlertDialogFooter>
          <AlertDialogCancel>Отмена</AlertDialogCancel>
          <Button type="button" variant="destructive" disabled={occupants.length > 0 && !transferTo} onClick={onConfirm}>Удалить</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
