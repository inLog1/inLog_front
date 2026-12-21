export type ApplyOrganizationStep = 'choose-organization' | 'confirm-replace' | 'apply'

export function nextApplyStep(input: {
  organizationId: number | null
  hasStructure: boolean
}): ApplyOrganizationStep {
  if (input.organizationId == null) return 'choose-organization'
  if (input.hasStructure) return 'confirm-replace'
  return 'apply'
}

export function applyFailureMessage(error: unknown, translate: (key: string) => string): string {
  if (error && typeof error === 'object' && 'status' in error) {
    const status = (error as { status?: unknown }).status
    if (status === 'FETCH_ERROR' || status === 'TIMEOUT_ERROR') return translate('errors.network-error')
  }
  const code = errorCode(error)
  if (code === 'mock_writer_held' || code === 'writer_lock_unavailable') return translate('errors.writer-held')
  if (code === 'stale_write') return translate('errors.organization-stale')
  if (code === 'forbidden') return translate('db-constructor.apply-forbidden')
  if (code === 'not_found') return translate('db-constructor.apply-not-found')
  if (code === 'structure_exists') return translate('db-constructor.apply-unchanged')
  if (code === 'invalid_template') return translate('db-constructor.apply-invalid')
  return translate('db-constructor.apply-failed')
}

function errorCode(error: unknown): string | null {
  if (!error || typeof error !== 'object' || !('data' in error)) return null
  const data = (error as { data?: unknown }).data
  if (!data || typeof data !== 'object' || !('code' in data)) return null
  const code = (data as { code?: unknown }).code
  return typeof code === 'string' ? code : null
}
