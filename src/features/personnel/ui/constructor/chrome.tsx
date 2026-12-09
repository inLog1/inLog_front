import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Tooltip, TooltipContent, TooltipTrigger } from '../../../../shared/ui/tooltip'

export function RequiredMark() {
  const { t } = useTranslation()
  return (
    <>
      <span aria-hidden="true"> *</span>
      <span className="sr-only">{t('personnel.constructor.required-hint')}</span>
    </>
  )
}

export function IconTip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}
