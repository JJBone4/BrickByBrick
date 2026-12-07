'use client'

import { Suspense, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { authClient } from '@/lib/auth-client'
import AuthCard, { Field, FormMessage, SubmitButton, TextLink } from '@/components/AuthCard'

function SignInForm() {
  const router = useRouter()
  const params = useSearchParams()
  // Only follow same-site paths, never a full URL from the query string
  const nextParam = params.get('next')
  const next = nextParam?.startsWith('/') && !nextParam.startsWith('//') ? nextParam : '/collection'

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [unverified, setUnverified] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setUnverified(false)
    const { error } = await authClient.signIn.email({ email, password, callbackURL: next })
    if (error) {
      // Signing in unverified also re-sends the verification link (sendOnSignIn)
      if (error.code === 'EMAIL_NOT_VERIFIED') setUnverified(true)
      else setError(error.message || 'Sign in failed')
      setBusy(false)
      return
    }
    router.push(next)
    router.refresh()
  }

  return (
    <AuthCard
      title="Sign in"
      subtitle="Welcome back to your collection."
      footer={
        <>
          New here? <TextLink href="/sign-up">Create an account</TextLink>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <FormMessage kind="error">{error}</FormMessage>}
        {unverified && (
          <FormMessage kind="info">
            Please verify your email first. We just sent a new link to <strong>{email}</strong>.
          </FormMessage>
        )}
        <Field
          id="email"
          label="Email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Field
          id="password"
          label="Password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <div className="text-right -mt-2">
          <TextLink href="/forgot-password">Forgot password?</TextLink>
        </div>
        <SubmitButton busy={busy}>{busy ? 'Signing in…' : 'Sign in'}</SubmitButton>
      </form>
    </AuthCard>
  )
}

export default function SignInPage() {
  return (
    <Suspense>
      <SignInForm />
    </Suspense>
  )
}
