'use client'

import { useState } from 'react'
import { authClient } from '@/lib/auth-client'
import AuthCard, { Field, FormMessage, SubmitButton, TextLink } from '@/components/AuthCard'

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const { error } = await authClient.requestPasswordReset({ email, redirectTo: '/reset-password' })
    setBusy(false)
    if (error) setError(error.message || 'Something went wrong. Please try again.')
    else setSent(true)
  }

  return (
    <AuthCard
      title="Reset your password"
      subtitle="We'll email you a link to choose a new one."
      footer={<TextLink href="/sign-in">Back to sign in</TextLink>}
    >
      {sent ? (
        // Same message whether or not the account exists, so this can't be used to look up emails
        <p className="text-sm text-gray-300">
          If an account exists for <strong className="text-white">{email}</strong>, a reset link is on its way. It
          expires in an hour.
        </p>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && <FormMessage kind="error">{error}</FormMessage>}
          <Field
            id="email"
            label="Email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <SubmitButton busy={busy}>{busy ? 'Sending…' : 'Send reset link'}</SubmitButton>
        </form>
      )}
    </AuthCard>
  )
}
