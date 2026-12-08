import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { MockRegisterForm } from '../../../features/auth/ui/MockRegisterForm'
import { TEMPORARY_PUBLIC_MOCK_REGISTRATION } from '../../../features/auth/model/temporary-public-registration'
import { getApiMode } from '../../../shared/config/runtime'
import { routes } from '../../../shared/lib/routes'
import { Button } from '../../../shared/ui/button'
import { AuthLayout } from '../../../widgets/auth-layout'
import { AuthTopBar } from '../../../widgets/auth-layout/ui/AuthTopBar'

const RegisterPage = () => {
  const { t } = useTranslation()
  if (getApiMode() === 'mock' && TEMPORARY_PUBLIC_MOCK_REGISTRATION) {
    return (
      <div className="auth-stage flex h-dvh flex-col overflow-hidden bg-background text-foreground">
        <AuthTopBar variant="workspace" />
        <main className="mx-auto flex min-h-0 w-full min-w-0 max-w-lg flex-1 items-start justify-center overflow-y-auto px-4 py-8">
          <MockRegisterForm />
        </main>
      </div>
    )
  }

  return (
    <AuthLayout>
      <div className="space-y-4 text-center">
        <h2 className="text-2xl font-semibold">{t('login-page.registration-closed-title')}</h2>
        <p className="text-sm text-muted-foreground">{t('login-page.registration-closed-text')}</p>
        <Button asChild>
          <Link to={routes.login()}>{t('login-page.back-to-login')}</Link>
        </Button>
      </div>
    </AuthLayout>
  )
}

export default RegisterPage
