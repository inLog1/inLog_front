export function orderHierarchyColumns<T extends { name_en: string }>(fields: T[], nodeName: string, profile?: string): T[] {
  if (profile === 'generic') return fields
  const order = nodeName === 'Well' ? ['Field ID', 'Well pad ID', 'Identifier'] : nodeName === 'Wellbore' ? ['Well ID', 'Identifier', 'Description', 'Name', 'Bottomhole depth, m'] : nodeName === 'Sample' ? ['Well ID', 'Wellbore ID', 'Identifier', 'Description', 'Name', 'Sampling depth, m'] : nodeName === 'Core' ? ['Sample ID', 'Identifier', 'Sample type'] : nodeName === 'Fluids' ? ['Sample ID', 'Identifier', 'Fluid type'] : []
  if (!order.length) return fields
  const rank = (field: T) => { const index = order.indexOf(field.name_en); return index < 0 ? order.length : index }
  return [...fields].sort((a, b) => rank(a) - rank(b))
}

