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

type DirectoryAccessRecord = {
  generation: number
  allowedGeneration: number
  deniedGeneration: number
}

const accessByKey = new Map<string, DirectoryAccessRecord>()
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

function accessRecord(identity: DirectoryQueryIdentity): DirectoryAccessRecord {
  const key = accessKey(identity)
  const existing = accessByKey.get(key)
  if (existing) return existing
  const created = { generation: 0, allowedGeneration: 0, deniedGeneration: 0 }
  accessByKey.set(key, created)
  return created
}

function resolvedIdentity(identity: DirectoryQueryIdentity & { startedSession?: string }): DirectoryQueryIdentity {
  return {
    organizationId: identity.organizationId,
    directoryId: identity.directoryId,
    sessionKey: identity.sessionKey || boundSessionKey || identity.startedSession || '',
  }
}

function rememberDenial(identity: DirectoryQueryIdentity): void {
  for (const listener of denialListeners) listener(identity)
}

function migrateUnboundKeys(sessionKey: string): void {
  for (const [key, record] of [...accessByKey]) {
    if (!key.startsWith(':')) continue
    accessByKey.set(`${sessionKey}${key}`, record)
    accessByKey.delete(key)
  }
}

/** Bind directory access memory to the current session. A new session drops previous denials. */
export function bindDirectoryQuerySession(sessionKey: string): boolean {
  const previous = boundSessionKey
  const changed = Boolean(previous) && previous !== sessionKey
  if (changed) accessByKey.clear()
  else if (!previous && sessionKey) migrateUnboundKeys(sessionKey)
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
  accessByKey.clear()
  boundSessionKey = ''
}

export function isDirectoryQueryAccessDenied(identity: DirectoryQueryIdentity): boolean {
  if (!identity.directoryId) return false
  const record = accessByKey.get(accessKey(identity))
  if (!record) return false
  return record.deniedGeneration > record.allowedGeneration
}

export function subscribeDirectoryQueryAccessDenied(listener: DirectoryQueryDenialListener): () => void {
  denialListeners.add(listener)
  return () => {
    denialListeners.delete(listener)
  }
}

/** Start a directory request and return the generation that later settlements must match. */
export function beginDirectoryQueryAccess(
  identity: DirectoryQueryIdentity & { startedSession: string },
): number {
  if (!identity.directoryId) return 0
  if (!directoryQuerySessionMatches(identity.startedSession)) return 0
  const current = resolvedIdentity(identity)
  if (current.sessionKey) bindDirectoryQuerySession(current.sessionKey)
  const record = accessRecord(current)
  record.generation += 1
  return record.generation
}

/** Record a finished RTK Query result even when no UI consumer is mounted. */
export function settleDirectoryQueryAccess(
  identity: DirectoryQueryIdentity & { startedSession: string; generation: number },
  result: { ok: true; data: unknown } | { ok: false; error: unknown },
): void {
  if (!identity.directoryId || !identity.generation) return
  if (!directoryQuerySessionMatches(identity.startedSession)) return
  const current = resolvedIdentity(identity)
  const record = accessRecord(current)
  if (identity.generation !== record.generation) return
  if (result.ok) {
    record.allowedGeneration = identity.generation
    return
  }
  if (isDirectoryQueryDenied(result.error)) {
    record.deniedGeneration = identity.generation
    rememberDenial(current)
  }
}

/** Directory payload that is safe to show for the current request and access context. */
export function allowedDirectoryQueryData<T>(query: DirectoryQueryState<T>, identity?: DirectoryQueryIdentity): T | undefined {
  if (identity && isDirectoryQueryAccessDenied(identity)) return undefined
  if (query.isError && isDirectoryQueryDenied(query.error)) return undefined
  return queryPayload(query)
}
