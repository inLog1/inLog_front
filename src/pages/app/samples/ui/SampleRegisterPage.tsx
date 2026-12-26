import { Navigate, useSearchParams } from 'react-router-dom'
import { routes } from '../../../../shared/lib/routes'

export function SampleRegisterPage() {
  const [search] = useSearchParams()
  const next = new URLSearchParams(search)
  const parent = next.get('parent')
  next.set('register', parent ? 'manual' : 'choose')
  const query = next.toString()
  return <Navigate to={`${routes.samples.list()}${query ? `?${query}` : ''}`} replace />
}
