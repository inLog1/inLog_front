export function directoryQueryHttpStatus(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined
  if ('status' in error && typeof error.status === 'number') return error.status
  if ('originalStatus' in error && typeof error.originalStatus === 'number') return error.originalStatus
  return undefined
}

export function isDirectoryQueryDenied(error: unknown): boolean {
  const status = directoryQueryHttpStatus(error)
  return status === 401 || status === 403 || status === 404
}

export type DirectoryQueryState<T> = {
  data?: T
  currentData?: T
  error?: unknown
  isError?: boolean
  isFetching?: boolean
  isLoading?: boolean
  isSuccess?: boolean
  status?: string
}

export type DirectoryQueryIdentity = {
  organizationId: number
  directoryId: string
  sessionKey?: string
}

export type DirectoryQueryDenialListener = (identity: DirectoryQueryIdentity) => void

const deniedAccess = new Set<string>()
const denialListeners = new Set<DirectoryQueryDenialListener>()
let boundSessionKey = ''

function accessKey(identity: DirectoryQueryIdentity): string {
  const sessionKey = identity.sessionKey ?? boundSessionKey
  return `${sessionKey}:${identity.organizationId}:${identity.directoryId}`
}

function queryPayload<T>(query: DirectoryQueryState<T>): T | undefined {
  if ('currentData' in query) return query.currentData
  return query.data
}

function queryPending(query: DirectoryQueryState<unknown>): boolean {
  return Boolean(query.isFetching || query.isLoading || query.status === 'pending')
}

function querySucceeded<T>(query: DirectoryQueryState<T>): boolean {
  if (query.isError || queryPending(query)) return false
  if (query.isSuccess === false) return false
  return queryPayload(query) !== undefined
}

function rememberDenial(identity: DirectoryQueryIdentity): void {
  deniedAccess.add(accessKey(identity))
  for (const listener of denialListeners) listener(identity)
}

/** Bind directory access memory to the current session. A new session drops previous denials. */
export function bindDirectoryQuerySession(sessionKey: string): boolean {
  const previous = boundSessionKey
  const changed = Boolean(previous) && previous !== sessionKey
  if (changed) deniedAccess.clear()
  else if (!previous && sessionKey) {
    for (const key of [...deniedAccess]) {
      if (!key.startsWith(':')) continue
      deniedAccess.add(`${sessionKey}${key}`)
      deniedAccess.delete(key)
    }
  }
  boundSessionKey = sessionKey
  return changed
}

export function currentDirectoryQuerySession(): string {
  return boundSessionKey
}

export function directoryQuerySessionMatches(startedSession: string): boolean {
  if (startedSession && boundSessionKey && startedSession !== boundSessionKey) return false
  return true
}

export function resetDirectoryQueryAccess(): void {
  deniedAccess.clear()
  boundSessionKey = ''
}

export function isDirectoryQueryAccessDenied(identity: DirectoryQueryIdentity): boolean {
  if (!identity.directoryId) return false
  return deniedAccess.has(accessKey(identity))
}

export function subscribeDirectoryQueryAccessDenied(listener: DirectoryQueryDenialListener): () => void {
  denialListeners.add(listener)
  return () => {
    denialListeners.delete(listener)
  }
}

export function directoryQueryRejection(reason: unknown): unknown {
  if (
    reason
    && typeof reason === 'object'
    && 'error' in reason
    && ('isUnhandledError' in reason || 'meta' in reason)
  ) {
    return (reason as { error: unknown }).error
  }
  return reason
}

/** Remember 401/403/404 until a later successful authorized response for the same directory, organization and session. */
export function observeDirectoryQueryAccess<T>(identity: DirectoryQueryIdentity | undefined, query: DirectoryQueryState<T>): void {
  if (!identity?.directoryId) return
  if (identity.sessionKey) bindDirectoryQuerySession(identity.sessionKey)
  if (query.isError && isDirectoryQueryDenied(query.error)) {
    deniedAccess.add(accessKey(identity))
    return
  }
  if (querySucceeded(query)) deniedAccess.delete(accessKey(identity))
}

/** Record a finished RTK Query result even when no UI consumer is mounted. */
export function settleDirectoryQueryAccess(
  identity: DirectoryQueryIdentity & { startedSession: string },
  result: { ok: true; data: unknown } | { ok: false; error: unknown },
): void {
  if (!identity.directoryId) return
  if (!directoryQuerySessionMatches(identity.startedSession)) return
  const sessionKey = identity.sessionKey || boundSessionKey || identity.startedSession
  const current = { organizationId: identity.organizationId, directoryId: identity.directoryId, sessionKey }
  if (result.ok) {
    observeDirectoryQueryAccess(current, { data: result.data, isError: false, isSuccess: true })
    return
  }
  if (isDirectoryQueryDenied(result.error)) {
    if (sessionKey) bindDirectoryQuerySession(sessionKey)
    rememberDenial(current)
    return
  }
  observeDirectoryQueryAccess(current, { isError: true, error: result.error })
}

/** Directory payload that is safe to show for the current request and access context. */
export function allowedDirectoryQueryData<T>(query: DirectoryQueryState<T>, identity?: DirectoryQueryIdentity): T | undefined {
  observeDirectoryQueryAccess(identity, query)
  if (identity && isDirectoryQueryAccessDenied(identity)) return undefined
  if (query.isError && isDirectoryQueryDenied(query.error)) return undefined
  return queryPayload(query)
}
