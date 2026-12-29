import { useEffect, useState } from 'react'
import { useDispatch, useSelector, useStore } from 'react-redux'
import type { AppDispatch, RootState } from '../../../../app/store/store'
import { selectSession } from '../../../../entities/session'
import { personnelApi, type DirectoryDetailResponse } from '../../../../entities/personnel/model/personnelApi'
import {
  bindDirectoryQuerySession,
  directoryQueryHttpStatus,
  isDirectoryQueryAccessDenied,
  isDirectoryQueryDenied,
  observeDirectoryQueryAccess,
  subscribeDirectoryQueryAccessDenied,
} from '../../../../entities/personnel/model/directory-query'
import {
  sampleInspectionRoleFieldId,
  sampleStageRoleFieldId,
} from '../../../../entities/sample/model/catalog'
import type { SampleRegistryField } from './registry-config'
import {
  bindSampleDirectoryCache,
  markSampleDirectoryLoading,
  markSampleDirectoryUnavailable,
  sampleDirectoryCacheEpoch,
  sampleDirectoryRecordLabels,
  sampleDirectoryWriteCurrent,
  setSampleDirectoryLabels,
  setSampleDirectoryRoles,
} from './catalog-fields'

subscribeDirectoryQueryAccessDenied(({ directoryId, organizationId }) => {
  markSampleDirectoryUnavailable(directoryId, organizationId)
})

function roleFieldId(organizationId: number, fields: Array<{ id: string }>): string | undefined {
  return fields.find((field) => field.id === sampleStageRoleFieldId(organizationId) || field.id === sampleInspectionRoleFieldId(organizationId) || field.id.endsWith(':role'))?.id
}

export function applySampleDirectoryPayload(
  directoryId: string,
  organizationId: number,
  sessionKey: string,
  epoch: number,
  data: DirectoryDetailResponse,
): boolean {
  if (!sampleDirectoryWriteCurrent(organizationId, sessionKey, epoch)) return false
  observeDirectoryQueryAccess({ organizationId, directoryId, sessionKey }, { data, isError: false, isSuccess: true })
  let changed = setSampleDirectoryLabels(directoryId, sampleDirectoryRecordLabels(data.records, data.directory.archived))
  const roleId = roleFieldId(organizationId, data.directory.fields)
  if (roleId) changed = setSampleDirectoryRoles(directoryId, Object.fromEntries(data.records.map(row => [row.id, row.values?.[roleId] ?? '']))) || changed
  return changed
}

export function seedSampleDirectoryFromQuery(
  directoryId: string,
  organizationId: number,
  sessionKey: string,
  epoch: number,
  cached: { data?: DirectoryDetailResponse; currentData?: DirectoryDetailResponse; isError: boolean; error?: unknown; isFetching?: boolean; isLoading?: boolean; isSuccess?: boolean; status?: string },
): boolean {
  const identity = { organizationId, directoryId, sessionKey }
  observeDirectoryQueryAccess(identity, cached)
  if (isDirectoryQueryAccessDenied(identity) || (cached.isError && isDirectoryQueryDenied(cached.error))) {
    return markSampleDirectoryUnavailable(directoryId, organizationId)
  }
  if (cached.isError) return markSampleDirectoryUnavailable(directoryId, organizationId, true)
  if (cached.data) return applySampleDirectoryPayload(directoryId, organizationId, sessionKey, epoch, cached.data)
  return markSampleDirectoryLoading(directoryId, organizationId)
}

export function applySampleDirectoryQueryFailure(
  directoryId: string,
  organizationId: number,
  reason: unknown,
  sessionKey = '',
): boolean {
  const identity = { organizationId, directoryId, sessionKey }
  observeDirectoryQueryAccess(identity, { isError: true, error: reason })
  const status = directoryQueryHttpStatus(reason)
  if (status === 401 || status === 403 || status === 404 || isDirectoryQueryAccessDenied(identity)) {
    return markSampleDirectoryUnavailable(directoryId, organizationId)
  }
  return markSampleDirectoryUnavailable(directoryId, organizationId, true)
}

export function useSampleDirectoryLabels(organizationId: number, fields: SampleRegistryField[]) {
  const dispatch = useDispatch<AppDispatch>()
  const store = useStore<RootState>()
  const session = useSelector(selectSession)
  const sessionKey = `${session.generation}:${session.subjectId ?? ''}`
  bindDirectoryQuerySession(sessionKey)
  const [revision, setRevision] = useState(0)
  const ids = [...new Set(fields.flatMap(field => field.filterDirectoryId || field.directoryId ? [field.filterDirectoryId ?? field.directoryId!] : []))].sort().join('|')

  useEffect(() => subscribeDirectoryQueryAccessDenied(() => {
    setRevision(value => value + 1)
  }), [])

  useEffect(() => {
    if (bindSampleDirectoryCache(organizationId, sessionKey)) setRevision(value => value + 1)
  }, [organizationId, sessionKey])

  useEffect(() => {
    if (!ids) return
    let active = true
    let busy = false
    const directoryIds = ids.split('|')
    const epoch = sampleDirectoryCacheEpoch()

    let seeded = false
    directoryIds.forEach((directoryId) => {
      const cached = personnelApi.endpoints.getDirectory.select({ organizationId, directoryId })(store.getState())
      seeded = seedSampleDirectoryFromQuery(directoryId, organizationId, sessionKey, epoch, cached) || seeded
    })
    if (seeded) setRevision(value => value + 1)

    async function refresh() {
      if (busy || !active) return
      busy = true
      const requests = directoryIds.map(directoryId => dispatch(personnelApi.endpoints.getDirectory.initiate({ organizationId, directoryId }, { forceRefetch: true })))
      try {
        const results = await Promise.allSettled(requests.map(request => request.unwrap()))
        if (!active || !sampleDirectoryWriteCurrent(organizationId, sessionKey, epoch)) return
        let changed = false
        results.forEach((result, index) => {
          const directoryId = directoryIds[index]
          if (result.status === 'fulfilled') {
            changed = applySampleDirectoryPayload(directoryId, organizationId, sessionKey, epoch, result.value) || changed
            return
          }
          changed = applySampleDirectoryQueryFailure(directoryId, organizationId, result.reason, sessionKey) || changed
        })
        if (changed) setRevision(value => value + 1)
      } finally {
        requests.forEach(request => request.unsubscribe())
        busy = false
      }
    }

    void refresh()
    const interval = window.setInterval(() => { if (document.visibilityState === 'visible') void refresh() }, 3000)
    window.addEventListener('focus', refresh)
    return () => {
      active = false
      clearInterval(interval)
      window.removeEventListener('focus', refresh)
    }
  }, [dispatch, ids, organizationId, sessionKey, store])
  return revision
}
