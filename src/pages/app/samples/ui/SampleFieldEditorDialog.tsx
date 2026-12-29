import { useTranslation } from 'react-i18next'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../../../shared/ui/dialog'
import type { SampleRegistryConfig, SampleRegistryField } from '../model/registry-config'
import { SampleFieldSourceForm } from './SampleFieldSourceForm'

export function SampleFieldEditorDialog({
  open,
  organizationId,
  config,
  existing,
  allowVisibility = false,
  fixedSection,
  hideRequired = false,
  groupOptions,
  onOpenChange,
  onSave,
}: {
  open: boolean
  organizationId: number
  config: SampleRegistryConfig
  existing?: SampleRegistryField
  allowVisibility?: boolean
  fixedSection?: string
  hideRequired?: boolean
  groupOptions?: { value: string; label: string }[]
  onOpenChange: (open: boolean) => void
  onSave: (field: SampleRegistryField) => void
}) {
  const { t } = useTranslation()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[min(90dvh,52rem)] w-[calc(100%-1rem)] max-w-3xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="shrink-0 border-b border-border px-6 py-4 pr-10">
          <DialogTitle>{t(existing ? 'samples.field-source.edit' : 'samples.field-source.add')}</DialogTitle>
          <DialogDescription>{t('samples.settings.field-editor-lead')}</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 md:px-6">
          {open ? <SampleFieldSourceForm
            key={`${fixedSection ?? 'any'}:${existing?.id ?? 'new'}`}
            organizationId={organizationId}
            config={config}
            existing={existing}
            allowVisibility={allowVisibility}
            fixedSection={fixedSection}
            hideRequired={hideRequired}
            groupOptions={groupOptions}
            embedded
            onCancel={() => onOpenChange(false)}
            onSave={field => {
              onSave(field)
              onOpenChange(false)
            }}
          /> : null}
        </div>
      </DialogContent>
    </Dialog>
  )
}
