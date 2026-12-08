import { describe, expect, it } from 'vitest'
import { createSsoCancelledGate } from './sso-notice'

describe('sso cancelled notice', () => {
  it('stays hidden when the document opened on the cancelled flag, including a repeated read', async () => {
    const classify = createSsoCancelledGate('?sso=cancelled')
    expect(classify('sso=cancelled')).toBe('skip')
    expect(classify('?sso=cancelled')).toBe('skip')
    expect(classify('')).toBe('none')
    await Promise.resolve()
    expect(classify('sso=cancelled')).toBe('show')
  })

  it('stays hidden when other params were loaded together with the flag', async () => {
    const classify = createSsoCancelledGate('?returnTo=%2F&sso=cancelled')
    expect(classify('returnTo=%2F&sso=cancelled')).toBe('skip')
    expect(classify('returnTo=%2F')).toBe('none')
    await Promise.resolve()
    expect(classify('sso=cancelled')).toBe('show')
  })

  it('shows the notice when cancellation happens after a normal open', () => {
    const classify = createSsoCancelledGate('')
    expect(classify('')).toBe('none')
    expect(classify('sso=cancelled')).toBe('show')
    expect(classify('sso=cancelled&returnTo=%2F')).toBe('show')
  })
})
