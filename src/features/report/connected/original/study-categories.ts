export const studyCategories = [
  { name_ru: 'Стандартные', name_en: 'Study category: standard' },
  { name_ru: 'Механические', name_en: 'Study category: mechanical' },
  { name_ru: 'Тепловые', name_en: 'Study category: thermal' },
  { name_ru: 'Химические', name_en: 'Study category: chemical' },
] as const

export function categoryForNode(node: { name_en: string } | undefined): string | undefined {
  return studyCategories.find(category => category.name_en === node?.name_en)?.name_ru
}
export const parameterViews = [
  { name_ru: 'Пористость', name_en: 'Parameter view: porosity', value: 'Пористость' },
  { name_ru: 'Проницаемость', name_en: 'Parameter view: permeability', value: 'Проницаемость' },
] as const
export const additionalParameterViews = [
  { name_ru: 'Плотность керна', name_en: 'Parameter view: core density', value: 'Плотность керна' },
  { name_ru: 'Плотность флюида', name_en: 'Parameter view: fluid density', value: 'Плотность флюида' },
  { name_ru: 'Вязкость флюида', name_en: 'Parameter view: fluid viscosity', value: 'Вязкость флюида' },
] as const
export function parameterViewForNode(node: { name_en: string } | undefined): typeof parameterViews[number] | typeof additionalParameterViews[number] | undefined {
  return [...parameterViews, ...additionalParameterViews].find(view => view.name_en === node?.name_en)
}
export function matchesParameterView(view: string, name: string): boolean {
  const value = name.trim().toLowerCase()
  if (additionalParameterViews.some(item => item.value === view)) return value === view.toLowerCase()
  if (view === 'Пористость') return value.includes('пористост')
  if (view === 'Проницаемость') return value.includes('проницаемост') && !value.includes('диэлектр')
  return false
}
export function parameterObjectKind(view: string): 'core' | 'fluid' {
  return view === 'Плотность флюида' || view === 'Вязкость флюида' ? 'fluid' : 'core'
}
export function parameterFieldVisible(view: string, name: string): boolean {
  if (['Well ID', 'Research ID', 'Sample ID', 'Parameter', 'Unit'].includes(name)) return false
  if (name === 'Density type') return view === 'Плотность керна'
  if (name === 'Measurement temperature' || name === 'Measurement pressure') return parameterObjectKind(view) === 'fluid'
  if (name === 'Component') return view === 'Проницаемость'
  if (name === 'Parameter type' || name === 'Saturation fluid') return view === 'Пористость' || view === 'Проницаемость'
  return true
}
export function parameterFieldLabel(view: string, name: string, fallback: string): string {
  if (name === 'Object ID') return parameterObjectKind(view) === 'fluid' ? 'ID флюид' : 'ID керн'
  if (name === 'Identifier') return 'ID'
  if (name === 'Parameter type') return view === 'Пористость' ? 'Тип пористости' : 'Тип проницаемости'
  if (name === 'Value') return view === 'Пористость' ? 'Значение у.е.' : view === 'Проницаемость' ? 'Значение мД' : view === 'Вязкость флюида' ? 'Значение, мПа·с' : 'Значение, г/см³'
  return fallback
}
export function parameterFieldRank(view: string, name: string): number {
  const order = view === 'Плотность керна' ? ['Object ID', 'Identifier', 'Density type', 'Value'] :
    parameterObjectKind(view) === 'fluid' ? ['Object ID', 'Identifier', 'Value', 'Measurement temperature', 'Measurement pressure'] : ['Object ID']
  const index = order.indexOf(name)
  return index < 0 ? order.length : index
}
export function filterParameterRows<T extends { id: number; value: string }>(data: Record<string, T[]>, parameterField: string, views: string[]): Record<string, T[]> {
  if (!views.length) return data
  const ids = new Set((data[parameterField] ?? []).filter(item => views.some(view => matchesParameterView(view, item.value))).map(item => item.id))
  return Object.fromEntries(Object.entries(data).map(([key, entries]) => [key, entries.filter(item => ids.has(item.id))]))
}
export function columnsAfterTabRemoval<T extends { parent_tab?: number; name_en: string }>(columns: T[], tab: { id?: number; group: number; name_en: string }, selectedTabs: { id?: number; group: number; name_en: string }[]): T[] {
  if (tab.id == null) return columns
  const current = parameterViewForNode(tab)
  const other = current && selectedTabs.find(item => item.id !== tab.id && item.group === tab.group && parameterViewForNode(item))
  const otherView = other && parameterViewForNode(other)
  return columns.flatMap(column => {
    if (column.parent_tab !== tab.id) return [column]
    if (!other || !otherView || (column.name_en === 'Component' && otherView.value === 'Пористость')) return []
    return [{ ...column, parent_tab: other.id }]
  })
}
export function reportParameterSelection(tabs: { id?: number; group: number; name_en: string; name_ru: string; demo_parameter_rule?: { studyTabId: number; sampleTabId?: number } | null }[], studiesId: number | undefined, parametersId: number | undefined, sampleId?: number) {
  void studiesId
  void sampleId
  const requested = tabs.filter(tab => tab.group === parametersId && parameterViewForNode(tab))
  const accepted = requested
  return { requested: requested.length > 0, views: accepted.flatMap(tab => parameterViewForNode(tab)?.value ?? []), unmatched: requested.filter(tab => !accepted.includes(tab)).map(tab => tab.name_ru) }
}
export function matchesStudySpecimen(study: string, node: { name_en: string; name_ru: string }): boolean {
  const names = `${node.name_en} ${node.name_ru}`.toLowerCase()
  if (matchesParameterView('Пористость', study)) return /цилиндр|cylinder/.test(names)
  if (matchesParameterView('Проницаемость', study)) return /куб|cube/.test(names)
  return true
}

