const sampleTabs = [
  { name_en: 'Sample subtype: core', name_ru: 'Керн', entity: 'Core' },
  { name_en: 'Sample subtype: fluid', name_ru: 'Флюид', entity: 'Fluids' },
] as const
export const sampleTab = (name: string) => sampleTabs.find(tab => tab.name_en === name)
