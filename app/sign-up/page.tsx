'use client'

import { useState } from 'react'
import { authClient } from '@/lib/auth-client'
import AuthCard, { Field, FormMessage, SubmitButton, TextLink } from '@/components/AuthCard'

const MIN_PASSWORD = 8

export default function SignUpPage() {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sentTo, setSentTo] = useState('')

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (password.length < MIN_PASSWORD) {
      setError(`Password must be at least ${MIN_PASSWORD} characters`)
      return
    }
    setBusy(true)
    setError('')
    // The verification link signs the user in and lands on their collection
    const { error } = await authClient.signUp.email({ name: name.trim(), email, password, callbackURL: '/collection' })
    setBusy(false)
    if (error) {
      setError(error.message || 'Sign up failed')
      return
    }
    setSentTo(email)
  }

  if (sentTo) {
    return (
      <AuthCard
        title="Check your email"
        footer={
          <>
            Already verified? <TextLink href="/sign-in">Sign in</TextLink>
          </>
        }
      >
        <p className="text-sm text-gray-300">
          We sent a verification link to <strong className="text-white">{sentTo}</strong>. Click it to finish creating
          your account. The link expires in an hour.
        </p>
      </AuthCard>
    )
  }

  return (
    <AuthCard
      title="Create your account"
      subtitle="Track your minifigs and sets, and what they're worth."
      footer={
        <>
          Already have an account? <TextLink href="/sign-in">Sign in</TextLink>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <FormMessage kind="error">{error}</FormMessage>}
        <Field
          id="name"
          label="Name"
          autoComplete="name"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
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
          label={`Password (at least ${MIN_PASSWORD} characters)`}
          type="password"
          autoComplete="new-password"
          required
          minLength={MIN_PASSWORD}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <SubmitButton busy={busy}>{busy ? 'Creating account…' : 'Create account'}</SubmitButton>
      </form>
    </AuthCard>
  )
}
