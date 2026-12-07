'use client'

import { Suspense, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { authClient } from '@/lib/auth-client'
import AuthCard, { Field, FormMessage, SubmitButton, TextLink } from '@/components/AuthCard'

const MIN_PASSWORD = 8

function ResetPasswordForm() {
  const params = useSearchParams()
  const token = params.get('token')
  // Set by the reset link's redirect when the token is expired or already used
  const linkError = params.get('error')

  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (password.length < MIN_PASSWORD) return setError(`Password must be at least ${MIN_PASSWORD} characters`)
    if (password !== confirm) return setError("Passwords don't match")
    setBusy(true)
    setError('')
    const { error } = await authClient.resetPassword({ newPassword: password, token: token! })
    setBusy(false)
    if (error) setError(error.message || 'Reset failed. The link may have expired.')
    else setDone(true)
  }

  if (!token || linkError) {
    return (
      <AuthCard title="Link expired" footer={<TextLink href="/sign-in">Back to sign in</TextLink>}>
        <p className="text-sm text-gray-300">
          This reset link is invalid or has expired. <TextLink href="/forgot-password">Request a new one</TextLink>.
        </p>
      </AuthCard>
    )
  }

  if (done) {
    return (
      <AuthCard title="Password updated">
        <p className="text-sm text-gray-300">
          Your password has been changed and other devices have been signed out.{' '}
          <TextLink href="/sign-in">Sign in</TextLink> with your new password.
        </p>
      </AuthCard>
    )
  }

  return (
    <AuthCard title="Choose a new password">
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <FormMessage kind="error">{error}</FormMessage>}
        <Field
          id="password"
          label={`New password (at least ${MIN_PASSWORD} characters)`}
          type="password"
          autoComplete="new-password"
          required
          minLength={MIN_PASSWORD}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <Field
          id="confirm"
          label="Confirm new password"
          type="password"
          autoComplete="new-password"
          required
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
        />
        <SubmitButton busy={busy}>{busy ? 'Saving…' : 'Set new password'}</SubmitButton>
      </form>
    </AuthCard>
  )
}

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetPasswordForm />
    </Suspense>
  )
}
