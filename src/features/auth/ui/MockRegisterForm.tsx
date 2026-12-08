import { zodResolver } from '@hookform/resolvers/zod'
import { Eye, EyeOff, Loader2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { useDispatch } from 'react-redux'
import { Link, useNavigate } from 'react-router-dom'
import * as z from 'zod'
import { sessionActions } from '../../../entities/session'
import { routes } from '../../../shared/lib/routes'
import { Button } from '../../../shared/ui/button'
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '../../../shared/ui/form'
import { Input } from '../../../shared/ui/input'
import { useMockRegisterMutation } from '../model/authSlice'

const FIELD_ORDER = ['givenName', 'surname', 'email', 'password', 'passwordConfirmation'] as const

type FieldName = (typeof FIELD_ORDER)[number]

function readCode(error: unknown): string | null {
  if (!error || typeof error !== 'object' || !('data' in error)) return null
  const data = (error as { data?: unknown }).data
  if (!data || typeof data !== 'object' || !('code' in data)) return null
  const code = (data as { code?: unknown }).code
  return typeof code === 'string' ? code : null
}

function readStatus(error: unknown): number | string | null {
  if (!error || typeof error !== 'object' || !('status' in error)) return null
  const status = (error as { status?: unknown }).status
  return typeof status === 'number' || typeof status === 'string' ? status : null
}

function RequiredMark() {
  const { t } = useTranslation()
  return (
    <>
      <span className="ml-1 text-destructive" aria-hidden="true">*</span>
      <span className="sr-only"> {t('validation.required')}</span>
    </>
  )
}

function focusField(form: HTMLFormElement | null, field: string) {
  if (!form) return
  const shell = form.querySelector<HTMLElement>(`[data-field="${CSS.escape(field)}"]`)
  const scroller = form.closest('main')
  if (scroller instanceof HTMLElement && shell) {
    const top = shell.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop
    scroller.scrollTo({ top: Math.max(0, top - scroller.clientHeight / 2), behavior: 'smooth' })
  } else {
    shell?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }
  const control = shell?.querySelector<HTMLElement>('input, textarea, button, select')
  control?.focus()
}

export function MockRegisterForm() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const dispatch = useDispatch()
  const formRef = useRef<HTMLFormElement>(null)
  const [registerUser, { isLoading }] = useMockRegisterMutation()
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmation, setShowConfirmation] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const formSchema = z.object({
    givenName: z.string().trim().min(1, { message: t('validation.required') }),
    surname: z.string().trim().min(1, { message: t('validation.required') }),
    email: z.string().trim().min(1, { message: t('validation.required') }).email({ message: t('validation.email') }),
    password: z.string().min(8, { message: t('validation.password') }),
    passwordConfirmation: z.string().min(1, { message: t('validation.required') }),
  }).refine((data) => data.password === data.passwordConfirmation, {
    message: t('validation.password-not-match'),
    path: ['passwordConfirmation'],
  })

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      givenName: '',
      surname: '',
      email: '',
      password: '',
      passwordConfirmation: '',
    },
  })

  const onInvalid = (errors: Partial<Record<FieldName, unknown>>) => {
    const first = FIELD_ORDER.find((name) => errors[name])
    if (first) focusField(formRef.current, first)
  }

  const onSubmit = async (values: z.infer<typeof formSchema>) => {
    setFormError(null)
    try {
      await registerUser(values).unwrap()
      dispatch(sessionActions.beginBootstrap())
      dispatch(sessionActions.bumpEpoch())
      navigate(routes.dashboard())
    } catch (error) {
      const status = readStatus(error)
      const code = readCode(error)
      if (status === 'FETCH_ERROR' || status === 'TIMEOUT_ERROR') {
        setFormError(t('login-page.network'))
        return
      }
      if (typeof status === 'number' && status >= 500) {
        setFormError(t('login-page.server'))
        return
      }
      if (code === 'email_taken') {
        form.setError('email', { message: t('login-page.mock-register-email-taken') })
        focusField(formRef.current, 'email')
        return
      }
      if (code === 'installation_unavailable') {
        setFormError(t('login-page.mock-register-unavailable'))
        return
      }
      if (code === 'invalid_registration') {
        setFormError(t('login-page.mock-register-invalid'))
        return
      }
      setFormError(t('login-page.mock-register-failed'))
    }
  }

  return (
    <div className="w-full min-w-0 max-w-[440px] rounded-2xl border border-[var(--auth-border)] bg-[var(--auth-card)] p-6 shadow-sm sm:p-8">
      <h2 className="text-2xl font-semibold text-[var(--auth-text)]">{t('login-page.mock-register-title')}</h2>
      <p className="mt-2 text-sm text-[var(--auth-muted)]">{t('login-page.mock-register-lead')}</p>
      <Form {...form}>
        <form
          ref={formRef}
          onSubmit={form.handleSubmit(onSubmit, onInvalid)}
          className="mt-6 space-y-4"
          noValidate
        >
          <FormField
            control={form.control}
            name="givenName"
            render={({ field }) => (
              <FormItem data-field="givenName">
                <FormLabel htmlFor="register-given-name">
                  {t('fields.first-name')}
                  <RequiredMark />
                </FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    id="register-given-name"
                    autoComplete="given-name"
                    className="h-12 rounded-[10px] border-[var(--auth-border)]"
                    disabled={isLoading}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="surname"
            render={({ field }) => (
              <FormItem data-field="surname">
                <FormLabel htmlFor="register-surname">
                  {t('fields.surname')}
                  <RequiredMark />
                </FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    id="register-surname"
                    autoComplete="family-name"
                    className="h-12 rounded-[10px] border-[var(--auth-border)]"
                    disabled={isLoading}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="email"
            render={({ field }) => (
              <FormItem data-field="email">
                <FormLabel htmlFor="register-email">
                  {t('login-page.work-email')}
                  <RequiredMark />
                </FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    id="register-email"
                    type="email"
                    autoComplete="email"
                    placeholder={t('login-page.work-email-placeholder')}
                    className="h-12 rounded-[10px] border-[var(--auth-border)]"
                    disabled={isLoading}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="password"
            render={({ field }) => (
              <FormItem data-field="password">
                <FormLabel htmlFor="register-password">
                  {t('fields.password')}
                  <RequiredMark />
                </FormLabel>
                <FormControl>
                  <div className="relative">
                    <Input
                      {...field}
                      id="register-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      className="h-12 rounded-[10px] border-[var(--auth-border)] pr-12"
                      disabled={isLoading}
                    />
                    <button
                      type="button"
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--auth-muted)]"
                      onClick={() => setShowPassword((value) => !value)}
                      aria-pressed={showPassword}
                      aria-label={showPassword ? t('fields.hide-password') : t('fields.show-password')}
                    >
                      {showPassword ? <Eye className="h-5 w-5" /> : <EyeOff className="h-5 w-5" />}
                    </button>
                  </div>
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="passwordConfirmation"
            render={({ field }) => (
              <FormItem data-field="passwordConfirmation">
                <FormLabel htmlFor="register-password-confirmation">
                  {t('fields.confirm-password')}
                  <RequiredMark />
                </FormLabel>
                <FormControl>
                  <div className="relative">
                    <Input
                      {...field}
                      id="register-password-confirmation"
                      type={showConfirmation ? 'text' : 'password'}
                      autoComplete="new-password"
                      className="h-12 rounded-[10px] border-[var(--auth-border)] pr-12"
                      disabled={isLoading}
                    />
                    <button
                      type="button"
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--auth-muted)]"
                      onClick={() => setShowConfirmation((value) => !value)}
                      aria-pressed={showConfirmation}
                      aria-label={showConfirmation ? t('fields.hide-password') : t('fields.show-password')}
                    >
                      {showConfirmation ? <Eye className="h-5 w-5" /> : <EyeOff className="h-5 w-5" />}
                    </button>
                  </div>
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          {formError ? <p role="alert" className="text-sm text-destructive">{formError}</p> : null}
          <Button
            type="submit"
            className="h-12 w-full rounded-[10px] bg-[var(--auth-primary)] text-white hover:bg-[var(--auth-primary)]/90"
            disabled={isLoading}
          >
            {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : t('login-page.mock-register-submit')}
          </Button>
        </form>
      </Form>
      <p className="mt-6 text-center text-sm text-[var(--auth-muted)]">
        {t('login-page.mock-register-have-account')}{' '}
        <Link to={routes.login()} className="font-medium text-[var(--auth-primary)] hover:underline">
          {t('login-page.submit')}
        </Link>
      </p>
    </div>
  )
}
