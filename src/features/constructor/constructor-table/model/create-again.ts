export type CreateAgainOutcome = 'busy' | 'invalid' | 'closed' | 'again' | 'failed'

/**
 * One submission. A failed save leaves the draft to the caller.
 * "again" means the save succeeded and the dialog should stay open for the next item.
 */
export async function runCreateAgain(input: {
  pending: boolean
  valid: boolean
  again: boolean
  submit: () => void | Promise<unknown>
}): Promise<CreateAgainOutcome> {
  if (input.pending) return 'busy'
  if (!input.valid) return 'invalid'
  try {
    await input.submit()
  } catch {
    return 'failed'
  }
  return input.again ? 'again' : 'closed'
}
