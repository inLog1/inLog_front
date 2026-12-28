import { useTranslation } from 'react-i18next'
import type { SampleRegistryField } from '../model/registry-config'

export function RegistryFieldTypeLabel({ field }: { field: SampleRegistryField }) {
  const { t } = useTranslation()
  const type = field.type === 'document' ? 'file' : field.type
  const label = t(`samples.field-source.type-${type}`, { defaultValue: field.type })
  const source = field.constructorRead || field.constructorFieldId
    ? t('samples.field-source.constructor')
    : field.attributeId || field.directoryId
      ? t('samples.field-source.directory')
      : null
  return <span className="block min-w-0 whitespace-normal break-words text-sm text-muted-foreground">{label}{source ? ` · ${source}` : ''}</span>
}
