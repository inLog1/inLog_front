export const WELL_DEPTH_EN = 'Bottomhole depth, m'
export function isWellDepthField(field: { name_en?: string; name_ru?: string }): boolean {
  return field.name_en === WELL_DEPTH_EN || ['глубина забоя', 'глубина забоя, м'].includes((field.name_ru ?? '').trim().toLowerCase())
}
export function validWellDepth(value: string): boolean {
  const text = value.trim()
  return text === '' || /^\d+(?:[.,]\d+)?$/.test(text) && Number.isFinite(Number(text.replace(',', '.')))
}

