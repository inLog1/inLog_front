import { Check, Copy, Loader2, LogIn } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Badge } from '../../../shared/ui/badge'
import { Button } from '../../../shared/ui/button'
import { Card, CardContent } from '../../../shared/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../../shared/ui/table'
import { canQuickLogin, type DemoUserRow } from '../model/demo-users'
import { useQuickDemoLogin } from '../model/use-quick-demo-login'

type DemoUsersTableProps = {
  users: readonly DemoUserRow[]
  caption: string
}

export function DemoUsersTable({ users, caption }: DemoUsersTableProps) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState<string | null>(null)
  const { signIn, pendingId } = useQuickDemoLogin()

  const copyValue = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(key)
      toast.success(t('demo-users.copied'))
    } catch {
      toast.error(t('demo-users.copy-failed'))
    }
  }

  return (
    <>
      <div className="space-y-3 md:hidden">
        {users.map((user) => (
          <Card key={user.id}>
            <CardContent className="space-y-3 p-4">
              <div className="flex items-start justify-between gap-3">
                <p className="font-medium">{user.fullName}</p>
                <Badge variant={user.status === 'active' ? 'secondary' : 'destructive'}>
                  {t(user.status === 'active' ? 'demo-users.status-active' : 'demo-users.status-blocked')}
                </Badge>
              </div>
              <p className="text-sm text-muted-foreground">{t(user.roleKey)}</p>
              <CopyField
                label={t('demo-users.col-login')}
                value={user.login}
                copied={copied === `${user.id}:login`}
                copyLabel={t('demo-users.copy-login')}
                copiedLabel={t('demo-users.copied')}
                onCopy={() => void copyValue(`${user.id}:login`, user.login)}
              />
              {user.password ? (
                <CopyField
                  label={t('demo-users.col-password')}
                  value={user.password}
                  copied={copied === `${user.id}:password`}
                  copyLabel={t('demo-users.copy-password')}
                  copiedLabel={t('demo-users.copied')}
                  onCopy={() => {
                    if (user.password) void copyValue(`${user.id}:password`, user.password)
                  }}
                />
              ) : (
                <p className="text-sm text-muted-foreground">
                  <span className="block text-xs">{t('demo-users.col-password')}</span>
                  {t('demo-users.password-none')}
                </p>
              )}
              <QuickLoginButton
                user={user}
                pending={pendingId === user.id}
                disabled={Boolean(pendingId)}
                onSignIn={() => void signIn(user)}
              />
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="hidden overflow-x-auto rounded-xl border border-border bg-card md:block">
        <Table>
          <caption className="sr-only">{caption}</caption>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="px-4">{t('demo-users.col-name')}</TableHead>
              <TableHead className="px-4">{t('demo-users.col-status')}</TableHead>
              <TableHead className="px-4">{t('demo-users.col-role')}</TableHead>
              <TableHead className="px-4">{t('demo-users.col-login')}</TableHead>
              <TableHead className="px-4">{t('demo-users.col-password')}</TableHead>
              <TableHead className="sticky right-0 z-10 bg-card px-4 text-right">{t('demo-users.col-sign-in')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.map((user) => {
              const loginKey = `${user.id}:login`
              const passwordKey = `${user.id}:password`
              return (
                <TableRow key={user.id}>
                  <TableCell className="px-4 font-medium whitespace-nowrap">{user.fullName}</TableCell>
                  <TableCell className="px-4">
                    <Badge variant={user.status === 'active' ? 'secondary' : 'destructive'}>
                      {t(user.status === 'active' ? 'demo-users.status-active' : 'demo-users.status-blocked')}
                    </Badge>
                  </TableCell>
                  <TableCell className="max-w-xs px-4 text-muted-foreground">{t(user.roleKey)}</TableCell>
                  <TableCell className="px-4 whitespace-nowrap">
                    <CopyField
                      value={user.login}
                      copied={copied === loginKey}
                      copyLabel={t('demo-users.copy-login')}
                      copiedLabel={t('demo-users.copied')}
                      onCopy={() => void copyValue(loginKey, user.login)}
                    />
                  </TableCell>
                  <TableCell className="px-4 whitespace-nowrap">
                    {user.password ? (
                      <CopyField
                        value={user.password}
                        copied={copied === passwordKey}
                        copyLabel={t('demo-users.copy-password')}
                        copiedLabel={t('demo-users.copied')}
                        onCopy={() => {
                          if (user.password) void copyValue(passwordKey, user.password)
                        }}
                      />
                    ) : (
                      <span className="text-sm text-muted-foreground">{t('demo-users.password-none')}</span>
                    )}
                  </TableCell>
                  <TableCell className="sticky right-0 bg-card px-4 text-right">
                    <QuickLoginButton
                      user={user}
                      pending={pendingId === user.id}
                      disabled={Boolean(pendingId)}
                      onSignIn={() => void signIn(user)}
                    />
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>
    </>
  )
}

function QuickLoginButton({
  user,
  pending,
  disabled,
  onSignIn,
}: {
  user: DemoUserRow
  pending: boolean
  disabled: boolean
  onSignIn: () => void
}) {
  const { t } = useTranslation()
  const available = canQuickLogin(user)
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      disabled={!available || disabled}
      title={available ? undefined : t('demo-users.sign-in-unavailable')}
      aria-label={t('demo-users.sign-in')}
      onClick={onSignIn}
    >
      {pending ? <Loader2 className="animate-spin" /> : <LogIn />}
      {t('demo-users.sign-in')}
    </Button>
  )
}

function CopyField({
  label,
  value,
  copied,
  copyLabel,
  copiedLabel,
  onCopy,
}: {
  label?: string
  value: string
  copied: boolean
  copyLabel: string
  copiedLabel: string
  onCopy: () => void
}) {
  return (
    <div>
      {label ? <span className="block text-xs text-muted-foreground">{label}</span> : null}
      <div className="flex items-center gap-1">
        <span className="min-w-0 font-mono text-xs sm:text-sm">{value}</span>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="h-7 w-7 shrink-0"
          aria-label={copied ? copiedLabel : copyLabel}
          onClick={onCopy}
        >
          {copied ? <Check /> : <Copy />}
        </Button>
      </div>
    </div>
  )
}
