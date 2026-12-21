import { ArrowLeft } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useSelector } from 'react-redux'
import { useNavigate } from 'react-router-dom'
import { selectSession } from '../../../entities/session'
import { routes } from '../../../shared/lib/routes'
import { Button } from '../../../shared/ui/button'
import { PageHeader, WorkPage } from '../../../shared/ui/page'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../../shared/ui/tabs'
import { AuthTopBar } from '../../../widgets/auth-layout/ui/AuthTopBar'
import { DEMO_INSTALLATION_USERS, PERSONAL_INSTALLATION_USERS } from '../model/demo-users'
import { DemoUsersTable } from './DemoUsersTable'

export function DemoUsersPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const session = useSelector(selectSession)

  const goBack = () => {
    const historyIndex = window.history.state?.idx
    if (typeof historyIndex === 'number' && historyIndex > 0) {
      navigate(-1)
      return
    }
    navigate(session.phase === 'authenticated' ? routes.dashboard() : routes.login())
  }

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <AuthTopBar variant="workspace" />
      <main className="mx-auto w-full min-w-0 max-w-6xl flex-1 px-4">
        <WorkPage>
          <Button type="button" variant="outline" className="w-fit" onClick={goBack}>
            <ArrowLeft />
            {t('demo-users.back')}
          </Button>
          <PageHeader title={t('demo-users.title')} description={t('demo-users.description')} />
          <p className="max-w-3xl text-sm text-muted-foreground">{t('demo-users.note-roles')}</p>
          <Tabs defaultValue="demo">
            <TabsList className="h-auto w-full flex-wrap justify-start sm:w-fit">
              <TabsTrigger value="demo">{t('demo-users.tab-demo')}</TabsTrigger>
              <TabsTrigger value="personal">{t('demo-users.tab-personal')}</TabsTrigger>
            </TabsList>
            <TabsContent value="demo" className="space-y-3">
              <p className="text-sm text-muted-foreground">{t('demo-users.demo-hint')}</p>
              <DemoUsersTable users={DEMO_INSTALLATION_USERS} caption={t('demo-users.tab-demo')} />
            </TabsContent>
            <TabsContent value="personal" className="space-y-3">
              <p className="text-sm text-muted-foreground">{t('demo-users.personal-hint')}</p>
              <DemoUsersTable users={PERSONAL_INSTALLATION_USERS} caption={t('demo-users.tab-personal')} />
            </TabsContent>
          </Tabs>
        </WorkPage>
      </main>
    </div>
  )
}
