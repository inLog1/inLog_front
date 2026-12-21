export const isSampleDepthField = (field: { name_en?: string; name_ru?: string }) => field.name_en === 'Sampling depth, m' || (field.name_ru ?? '').trim().toLowerCase() === 'глубина отбора, м'
