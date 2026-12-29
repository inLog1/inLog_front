import { describe, expect, it } from 'vitest'
import {
  sampleInspectionRoleFieldId,
  sampleStageRoleFieldId,
  sampleTypeClassificationFieldId,
  sampleTypeTitleFieldId,
} from '../../../entities/sample/model/catalog'
import { directoryHasSystemChoice, systemDirectoryChoice } from './system-directory-fields'

describe('system directory choice fields', () => {
  it('selects stage, inspection and classification by field id rather than directory title', () => {
    expect(systemDirectoryChoice(101, sampleStageRoleFieldId(101))?.options).toEqual([
      'Поступила',
      'На хранении',
      'На исследовании',
      'Запланирован отбор',
      'Утилизирована',
    ])
    expect(systemDirectoryChoice(101, sampleInspectionRoleFieldId(101))?.options).toContain('Не проведён')
    expect(systemDirectoryChoice(101, sampleTypeClassificationFieldId(101))?.options).toEqual(['Керн', 'Флюид'])
    expect(systemDirectoryChoice(101, sampleTypeTitleFieldId(101))).toBeNull()
    expect(systemDirectoryChoice(102, sampleStageRoleFieldId(101))).toBeNull()
    expect(directoryHasSystemChoice(101, [sampleTypeTitleFieldId(101), sampleTypeClassificationFieldId(101)])).toBe(true)
    expect(directoryHasSystemChoice(101, ['df:101:custom:title'])).toBe(false)
  })
})
