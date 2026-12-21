import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useDispatch, useSelector } from 'react-redux'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { selectSession, sessionActions } from '../../../entities/session'
import { useLoginMutation } from '../../../features/auth/model/authSlice'
import { requestLogout } from '../../../shared/api/session-events'
import { routes } from '../../../shared/lib/routes'
import { canQuickLogin, type DemoUserRow } from './demo-users'

export function useQuickDemoLogin() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const dispatch = useDispatch()
  const session = useSelector(selectSession)
  const [login] = useLoginMutation()
  const [pendingId, setPendingId] = useState<string | null>(null)

  const signIn = async (user: DemoUserRow) => {
    if (!canQuickLogin(user) || !user.password || pendingId) return
    setPendingId(user.id)
    try {
      if (session.phase === 'authenticated') {
        await requestLogout({ reason: 'switch', callApi: false, navigate: false })
      }
      await login({ email: user.login, password: user.password }).unwrap()
      dispatch(sessionActions.beginBootstrap())
      dispatch(sessionActions.bumpEpoch())
      navigate(routes.dashboard())
    } catch {
      toast.error(t('demo-users.sign-in-failed'))
    } finally {
      setPendingId(null)
    }
  }

  return { signIn, pendingId }
}
