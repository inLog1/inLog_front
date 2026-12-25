import { customSampleSections, type SampleRegistryConfig } from './registry-config'

function removeFields(config: SampleRegistryConfig, subsectionIds: Set<string>): SampleRegistryConfig {
  const removed = new Set(config.fields.filter(field => subsectionIds.has(field.section)).map(field => field.id))
  return {
    ...config,
    fields: config.fields.filter(field => !removed.has(field.id)),
    columnOrder: config.columnOrder?.filter(id => !removed.has(id)),
  }
}

export function addCustomRegistrySection(config: SampleRegistryConfig, label: string): SampleRegistryConfig {
  const trimmed = label.trim()
  if (!trimmed) return config
  return {
    ...config,
    customSections: [...customSampleSections(config), { id: `csec-${crypto.randomUUID()}`, label: trimmed, subsections: [] }],
  }
}

export function renameCustomRegistrySection(config: SampleRegistryConfig, sectionId: string, label: string): SampleRegistryConfig {
  return {
    ...config,
    customSections: customSampleSections(config).map(section => section.id === sectionId ? { ...section, label } : section),
  }
}

export function removeCustomRegistrySection(config: SampleRegistryConfig, sectionId: string): SampleRegistryConfig {
  const sections = customSampleSections(config)
  const target = sections.find(section => section.id === sectionId)
  if (!target) return config
  const next = removeFields(config, new Set(target.subsections.map(subsection => subsection.id)))
  return { ...next, customSections: sections.filter(section => section.id !== sectionId) }
}

export function addCustomRegistrySubsection(config: SampleRegistryConfig, sectionId: string, label: string): SampleRegistryConfig {
  const trimmed = label.trim()
  if (!trimmed) return config
  return {
    ...config,
    customSections: customSampleSections(config).map(section => section.id === sectionId
      ? { ...section, subsections: [...section.subsections, { id: `csub-${crypto.randomUUID()}`, label: trimmed }] }
      : section),
  }
}

export function renameCustomRegistrySubsection(config: SampleRegistryConfig, subsectionId: string, label: string): SampleRegistryConfig {
  return {
    ...config,
    customSections: customSampleSections(config).map(section => ({
      ...section,
      subsections: section.subsections.map(subsection => subsection.id === subsectionId ? { ...subsection, label } : subsection),
    })),
  }
}

export function removeCustomRegistrySubsection(config: SampleRegistryConfig, subsectionId: string): SampleRegistryConfig {
  const next = removeFields(config, new Set([subsectionId]))
  return {
    ...next,
    customSections: customSampleSections(next).map(section => ({
      ...section,
      subsections: section.subsections.filter(subsection => subsection.id !== subsectionId),
    })),
  }
}
