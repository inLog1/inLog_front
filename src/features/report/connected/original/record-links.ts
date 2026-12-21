export const linkedId = (value: string): number | null => /^@record:[1-9]\d*$/.test(value) ? Number(value.slice(8)) : null
