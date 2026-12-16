export const coreTypes = ['Полноразмерный', 'Куб', 'Цилиндр'] as const
export const fluidTypes = ['Нефть', 'Газ', 'Вода'] as const
const hidden = new Set(['Description', 'Laboratory core number', 'Source sample ID', 'Statement number', 'Contract number', 'Photo'])
export const hideSpecimenField = (name: string) => hidden.has(name)

