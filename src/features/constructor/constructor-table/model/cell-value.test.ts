import { describe, expect, it } from 'vitest'
import { constructorCellValue } from './cell-value'

describe('constructorCellValue', () => {
  it('keeps record and directory refs on integer relation fields', () => {
    expect(constructorCellValue('integer', '@record:50')).toBe('@record:50')
    expect(constructorCellValue('integer', '@directory:de:102:plant:1')).toBe('@directory:de:102:plant:1')
  })

  it('still stores plain integers and drops invalid integer text', () => {
    expect(constructorCellValue('integer', '16')).toBe('16')
    expect(constructorCellValue('integer', 16)).toBe('16')
    expect(constructorCellValue('integer', 'REG-25-CHAIN')).toBe('')
  })
})
