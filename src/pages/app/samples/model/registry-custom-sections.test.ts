import { describe, expect, it } from 'vitest'
import { defaultSampleRegistryConfig } from './registry-config'
import { addCustomRegistrySection, addCustomRegistrySubsection, removeCustomRegistrySection, removeCustomRegistrySubsection } from './registry-custom-sections'
import { sampleCustomSchemaSections, sampleSchemaGroups } from './sample-schema'

describe('custom sample registry sections', () => {
  it('adds a section and subsection without changing card groups', () => {
    const withSection = addCustomRegistrySection(defaultSampleRegistryConfig(), 'Испытания')
    const section = withSection.customSections?.[0]
    expect(section?.label).toBe('Испытания')
    const withSubsection = addCustomRegistrySubsection(withSection, section!.id, 'Прочность')
    const subsection = withSubsection.customSections?.[0]?.subsections[0]
    expect(subsection?.label).toBe('Прочность')
    withSubsection.fields.push({ id: 'custom-strength', label: 'Предел', type: 'text', section: subsection!.id, source: 'card', visible: true, filterable: true, sortable: true })
    expect(sampleSchemaGroups(withSubsection).flatMap(group => group.fields).some(field => field.id === 'custom-strength')).toBe(false)
    expect(sampleCustomSchemaSections(withSubsection)[0]?.subsections[0]?.fields.map(field => field.id)).toEqual(['custom-strength'])
  })

  it('removes subsection and section fields together', () => {
    const withSection = addCustomRegistrySection(defaultSampleRegistryConfig(), 'Испытания')
    const sectionId = withSection.customSections![0].id
    const withSubsection = addCustomRegistrySubsection(withSection, sectionId, 'Прочность')
    const subsectionId = withSubsection.customSections![0].subsections[0].id
    const withField = {
      ...withSubsection,
      fields: [...withSubsection.fields, { id: 'custom-strength', label: 'Предел', type: 'text' as const, section: subsectionId, source: 'card' as const, visible: true, filterable: true, sortable: true }],
      columnOrder: ['code', 'custom-strength'],
    }
    const withoutSubsection = removeCustomRegistrySubsection(withField, subsectionId)
    expect(withoutSubsection.fields.some(field => field.id === 'custom-strength')).toBe(false)
    expect(withoutSubsection.columnOrder).toEqual(['code'])
    const restored = {
      ...withField,
      customSections: withField.customSections,
    }
    expect(removeCustomRegistrySection(restored, sectionId).customSections).toEqual([])
  })
})
