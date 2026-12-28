import { useEffect, useState } from 'react'
import { useDispatch } from 'react-redux'
import type { AppDispatch } from '../../../../app/store/store'
import { personnelApi } from '../../../../entities/personnel/model/personnelApi'
import type { SampleRegistryField } from './registry-config'
import { setSampleDirectoryLabels, setSampleDirectoryRoles } from './catalog-fields'

export function useSampleDirectoryLabels(organizationId: number, fields: SampleRegistryField[]) {
  const dispatch = useDispatch<AppDispatch>()
  const [revision, setRevision] = useState(0)
  const ids = [...new Set(fields.flatMap(field => field.filterDirectoryId || field.directoryId ? [field.filterDirectoryId ?? field.directoryId!] : []))].sort().join('|')
  useEffect(() => {
    if (!ids) return
    let active = true
    let busy = false
    async function refresh() {
      if (busy || !active) return
      busy = true
      const requests = ids.split('|').map(directoryId => dispatch(personnelApi.endpoints.getDirectory.initiate({ organizationId, directoryId }, { forceRefetch: true })))
      try {
        const results = await Promise.allSettled(requests.map(request => request.unwrap()))
        if (!active) return
        let changed = false
        results.forEach((result, index) => {
          if (result.status === 'fulfilled') {
            const directoryId = ids.split('|')[index]
            const roleField = result.value.directory.fields.find(field => field.id.endsWith(':role') || field.label === 'Роль')
            changed = setSampleDirectoryLabels(directoryId, Object.fromEntries(result.value.records.map(row => [row.id, `${row.label}${row.archived || result.value.directory.archived ? ' (архив)' : ''}`]))) || changed
            if (roleField) changed = setSampleDirectoryRoles(directoryId, Object.fromEntries(result.value.records.map(row => [row.id, row.values?.[roleField.id] ?? '']))) || changed
          }
          else if ([401,403,404].includes(result.reason?.status)) changed = setSampleDirectoryLabels(ids.split('|')[index], {}) || changed
        })
        if (changed) setRevision(value => value + 1)
      } finally { requests.forEach(request => request.unsubscribe()); busy = false }
    }
    void refresh()
    const interval = window.setInterval(() => { if (document.visibilityState === 'visible') void refresh() }, 3000)
    window.addEventListener('focus', refresh)
    return () => { active = false; ids.split('|').forEach(id => setSampleDirectoryLabels(id, {})); clearInterval(interval); window.removeEventListener('focus', refresh) }
  }, [dispatch, ids, organizationId])
  return revision
}
