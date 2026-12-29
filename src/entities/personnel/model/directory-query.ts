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

type DirectoryQueryState<T> = {
  data?: T
  currentData?: T
  error?: unknown
  isError?: boolean
}

/** Directory payload that is safe to show for the current request and access context. */
export function allowedDirectoryQueryData<T>(query: DirectoryQueryState<T>): T | undefined {
  if (query.isError && isDirectoryQueryDenied(query.error)) return undefined
  if ('currentData' in query) return query.currentData
  return query.data
}
