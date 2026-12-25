import { useTranslation } from 'react-i18next'
import { CATALOG_ATTRIBUTE_TYPES, type CatalogAttributeType, type DirectoryAttributeConstraints } from '../../../entities/personnel/model/types'
import { constraintPhrases } from '../model/attribute-field'

export function AttributeConstraintCell({ field }: { field: { type: string; constraints?: DirectoryAttributeConstraints } }) {
  const { t } = useTranslation()
  const type = field.type === 'document' ? 'file' : field.type
  const phrases = (CATALOG_ATTRIBUTE_TYPES as readonly string[]).includes(type) ? constraintPhrases(type as CatalogAttributeType, field.constraints) : []
  if (phrases.length === 0) {
    return <span className="text-muted-foreground">{t('directories.catalog.constraints.summary.none')}</span>
  }
  return (
    <span className="text-xs leading-5 text-muted-foreground">
      {phrases.map((phrase) => t(phrase.key, phrase.values)).join(' · ')}
    </span>
  )
}
