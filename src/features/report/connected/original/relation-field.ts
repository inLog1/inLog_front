type Field = { id: number; name_en?: string; name_ru?: string; type: string; structure_element?: number | null; demo_relation_target_id?: number | null }
type Parent = { id?: number; name_en?: string; name_ru?: string }
export const relationNames = [
    ['wellbore id', 'id ствола'], ['research id', 'id исследования'],
    ['field id', 'id месторождения'], ['well pad id', 'id куста'],
    ['well id', 'id скважины'], ['sample id', 'id пробы'], ['source sample id', 'id исходного образца'],
    ['fluid id', 'id флюида'],
  ]
export function parentReferenceNames(parent?: Parent): string[] | undefined {
  if (!parent) return undefined
  const en = (parent.name_en || '').trim().toLowerCase(), ru = (parent.name_ru || '').trim().toLowerCase()
  if (['field', 'field (example)'].includes(en) || ['месторождение', 'месторождение (пример)'].includes(ru)) return ['field id', 'id месторождения']
  if (en === 'well pad' || ru === 'куст') return ['well pad id', 'id куста']
  if (en === 'well' || ru === 'скважина') return ['well id', 'id скважины']
  if (en === 'wellbore' || ru === 'ствол') return ['wellbore id', 'id ствола']
  if (en === 'sample' || ru === 'проба') return ['sample id', 'id пробы']
  if (en === 'core' || ru === 'керн') return ['source sample id', 'id исходного образца']
  if (en === 'studies' || ru === 'исследования') return ['research id', 'id исследования']
  if (en === 'fluids' || ['флюид', 'флюиды'].includes(ru)) return ['fluid id', 'id флюида']
  return undefined
}
export function findRelationField<T extends Field>(fields: T[], parent?: Parent): T | undefined {
  const automatic = parent?.id && fields.find(field => !field.structure_element && field.demo_relation_target_id === parent.id)
  if (automatic) return automatic
  const direct = parentReferenceNames(parent)
  const names = direct ? [direct] : relationNames
  for (const [en, ru] of names) {
    const found = fields.find(field => !field.structure_element && ['string', 'integer'].includes(field.type) && (
      (field.name_en || '').trim().toLowerCase() === en || (field.name_ru || '').trim().toLowerCase() === ru
    ))
    if (found) return found
  }
  return undefined
}

