export type SsoCancelledDecision = 'none' | 'skip' | 'show'

function hasSsoCancelled(search: string): boolean {
  return new URLSearchParams(search.replace(/^\?/, '')).get('sso') === 'cancelled'
}

/**
 * `?sso=cancelled` stays in the address after refresh, back/forward and a copied link.
 * Opening the login page that way is not a new cancellation, so the notice stays hidden
 * until the flag disappears and a later visit sets it again.
 */
export function createSsoCancelledGate(initialSearch: string) {
  let blockDocumentCancelled = hasSsoCancelled(initialSearch)

  return function classifySsoCancelled(search: string): SsoCancelledDecision {
    const cancelled = hasSsoCancelled(search)
    if (blockDocumentCancelled) {
      if (!cancelled) queueMicrotask(() => {
        blockDocumentCancelled = false
      })
      return cancelled ? 'skip' : 'none'
    }
    return cancelled ? 'show' : 'none'
  }
}

export const classifySsoCancelled = createSsoCancelledGate(
  typeof window === 'undefined' ? '' : window.location.search,
)
