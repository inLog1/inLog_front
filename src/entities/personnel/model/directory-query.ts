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

const deniedAccess = new Set<string>()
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

/** Bind directory access memory to the current session. A new session drops previous denials. */
export function bindDirectoryQuerySession(sessionKey: string): boolean {
  const changed = Boolean(boundSessionKey) && boundSessionKey !== sessionKey
  if (changed) deniedAccess.clear()
  boundSessionKey = sessionKey
  return changed
}

export function resetDirectoryQueryAccess(): void {
  deniedAccess.clear()
  boundSessionKey = ''
}

export function isDirectoryQueryAccessDenied(identity: DirectoryQueryIdentity): boolean {
  if (!identity.directoryId) return false
  return deniedAccess.has(accessKey(identity))
}

/** Remember 401/403/404 until a later successful authorized response for the same directory, organization and session. */
export function observeDirectoryQueryAccess<T>(identity: DirectoryQueryIdentity | undefined, query: DirectoryQueryState<T>): void {
  if (!identity?.directoryId) return
  if (identity.sessionKey) bindDirectoryQuerySession(identity.sessionKey)
  const key = accessKey(identity)
  if (query.isError && isDirectoryQueryDenied(query.error)) {
    deniedAccess.add(key)
    return
  }
  if (querySucceeded(query)) deniedAccess.delete(key)
}

/** Directory payload that is safe to show for the current request and access context. */
export function allowedDirectoryQueryData<T>(query: DirectoryQueryState<T>, identity?: DirectoryQueryIdentity): T | undefined {
  observeDirectoryQueryAccess(identity, query)
  if (identity && isDirectoryQueryAccessDenied(identity)) return undefined
  if (query.isError && isDirectoryQueryDenied(query.error)) return undefined
  return queryPayload(query)
}
