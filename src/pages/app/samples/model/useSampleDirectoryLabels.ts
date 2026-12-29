import { useEffect, useState } from 'react'
import { useDispatch, useSelector, useStore } from 'react-redux'
import type { AppDispatch, RootState } from '../../../../app/store/store'
import { selectSession } from '../../../../entities/session'
import { personnelApi } from '../../../../entities/personnel/model/personnelApi'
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

function requestStatus(reason: unknown): number | undefined {
  if (!reason || typeof reason !== 'object') return undefined
  if ('status' in reason && typeof reason.status === 'number') return reason.status
  if ('originalStatus' in reason && typeof reason.originalStatus === 'number') return reason.originalStatus
  return undefined
}

function roleFieldId(organizationId: number, fields: Array<{ id: string }>): string | undefined {
  return fields.find((field) => field.id === sampleStageRoleFieldId(organizationId) || field.id === sampleInspectionRoleFieldId(organizationId) || field.id.endsWith(':role'))?.id
}

export function useSampleDirectoryLabels(organizationId: number, fields: SampleRegistryField[]) {
  const dispatch = useDispatch<AppDispatch>()
  const store = useStore<RootState>()
  const session = useSelector(selectSession)
  const sessionKey = `${session.generation}:${session.subjectId ?? ''}`
  const [revision, setRevision] = useState(0)
  const ids = [...new Set(fields.flatMap(field => field.filterDirectoryId || field.directoryId ? [field.filterDirectoryId ?? field.directoryId!] : []))].sort().join('|')

  useEffect(() => {
    if (bindSampleDirectoryCache(organizationId, sessionKey)) setRevision(value => value + 1)
  }, [organizationId, sessionKey])

  useEffect(() => {
    if (!ids) return
    let active = true
    let busy = false
    const directoryIds = ids.split('|')
    const epoch = sampleDirectoryCacheEpoch()

    const applyDirectory = (directoryId: string, data: { directory: { archived: boolean; fields: Array<{ id: string }> }; records: Array<{ id: string; label: string; archived?: boolean; values?: Record<string, string> }> }) => {
      if (!sampleDirectoryWriteCurrent(organizationId, sessionKey, epoch)) return false
      let changed = setSampleDirectoryLabels(directoryId, sampleDirectoryRecordLabels(data.records, data.directory.archived))
      const roleId = roleFieldId(organizationId, data.directory.fields)
      if (roleId) changed = setSampleDirectoryRoles(directoryId, Object.fromEntries(data.records.map(row => [row.id, row.values?.[roleId] ?? '']))) || changed
      return changed
    }

    let seeded = false
    directoryIds.forEach((directoryId) => {
      const cached = personnelApi.endpoints.getDirectory.select({ organizationId, directoryId })(store.getState())
      if (cached.data) seeded = applyDirectory(directoryId, cached.data) || seeded
      else if (cached.isError) seeded = markSampleDirectoryUnavailable(directoryId, organizationId, true) || seeded
      else seeded = markSampleDirectoryLoading(directoryId, organizationId) || seeded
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
            changed = applyDirectory(directoryId, result.value) || changed
            return
          }
          const status = requestStatus(result.reason)
          if (status === 401 || status === 403 || status === 404) changed = markSampleDirectoryUnavailable(directoryId, organizationId) || changed
          else changed = markSampleDirectoryUnavailable(directoryId, organizationId, true) || changed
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
