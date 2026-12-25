import { describe, expect, it } from 'vitest'
import { buildStarter } from './template'
import { attributeSourceGroups } from './source-catalog'
import type { DirectoryCatalogSection } from './types'

describe('field source catalog', () => {
  it('uses saved block names, memberships and canonical attribute ids instead of directory sections', () => {
    const starter = buildStarter(101)
    const block = starter.config.blocks![0]
    const field = starter.config.fields.find((item) => item.blockId === block.id && item.type !== 'directory')!
    const config = { ...starter.config, blocks: starter.config.blocks!.map((item) => item.id === block.id ? { ...item, label: 'Обновлённая группа', catalogSections: ['personnel', 'equipment'] as DirectoryCatalogSection[] } : item), fields: starter.config.fields.map((item) => item.id === field.id ? { ...item, origin: { type: 'attribute' as const, attributeId: 'shared-source' } } : item) }
    const directory = { ...starter.directories[0], source: { type: 'manual' as const }, sections: ['personnel' as const], attributeSections: ['measurements' as const] }
    const groups = attributeSourceGroups([directory], config)
    expect(groups.find((item) => item.id === block.id)).toMatchObject({ label: 'Обновлённая группа', sections: ['personnel', 'equipment'] })
    expect(groups.find((item) => item.id === block.id)?.attributes.find((item) => item.id === field.id)?.sourceId).toBe('shared-source')
    expect(groups.find((item) => item.id === directory.id)?.sections).toEqual(['measurements'])
    const attached = { ...directory, attributeGroupId: block.id }
    const merged = attributeSourceGroups([attached], config)
    expect(merged.filter((item) => item.label === 'Обновлённая группа')).toHaveLength(1)
    expect(merged.some((item) => item.id === directory.id)).toBe(false)
    expect(merged.find((item) => item.id === block.id)?.attributes.some((item) => item.sourceId === directory.fields[0].id)).toBe(true)
    expect(groups.find((item) => item.id === block.id)?.attributes.every((item) => item.type !== ('directory' as string))).toBe(true)
  })
})
