'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { authClient } from '@/lib/auth-client'
import { Field, FormMessage } from '@/components/AuthCard'

const MIN_PASSWORD = 8

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="bg-gray-900 border border-gray-800 rounded-xl p-6">
      <h2 className="text-lg font-semibold text-white">{title}</h2>
      {description && <p className="mt-1 text-sm text-gray-400">{description}</p>}
      <div className="mt-5">{children}</div>
    </section>
  )
}

function Button({ busy, danger, children }: { busy: boolean; danger?: boolean; children: React.ReactNode }) {
  const colors = danger
    ? 'bg-red-600 text-white hover:bg-red-500'
    : 'bg-yellow-400 text-gray-900 hover:bg-yellow-300'
  return (
    <button
      type="submit"
      disabled={busy}
      className={`px-4 py-2 rounded-lg text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed transition-colors ${colors}`}
    >
      {children}
    </button>
  )
}

type Status = { kind: 'error' | 'info'; text: string } | null

function ProfileSection({ name: savedName, email }: { name: string; email: string }) {
  const [name, setName] = useState(savedName)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<Status>(null)

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    const { error } = await authClient.updateUser({ name: name.trim() })
    setBusy(false)
    setStatus(error ? { kind: 'error', text: error.message || 'Could not save' } : { kind: 'info', text: 'Saved.' })
  }

  return (
    <Section title="Profile">
      <form onSubmit={save} className="space-y-4 max-w-md">
        {status && <FormMessage kind={status.kind}>{status.text}</FormMessage>}
        <Field id="name" label="Name" required value={name} onChange={(e) => setName(e.target.value)} />
        <Field id="email" label="Email" type="email" value={email} disabled readOnly />
        <Button busy={busy || !name.trim() || name.trim() === savedName}>{busy ? 'Saving…' : 'Save'}</Button>
      </form>
    </Section>
  )
}

function PasswordSection() {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<Status>(null)

  async function change(e: React.FormEvent) {
    e.preventDefault()
    if (next.length < MIN_PASSWORD) return setStatus({ kind: 'error', text: `New password must be at least ${MIN_PASSWORD} characters` })
    if (next !== confirm) return setStatus({ kind: 'error', text: "New passwords don't match" })
    setBusy(true)
    const { error } = await authClient.changePassword({ currentPassword: current, newPassword: next, revokeOtherSessions: true })
    setBusy(false)
    if (error) return setStatus({ kind: 'error', text: error.message || 'Could not change password' })
    setCurrent('')
    setNext('')
    setConfirm('')
    setStatus({ kind: 'info', text: 'Password changed. Other devices have been signed out.' })
  }

  return (
    <Section title="Password">
      <form onSubmit={change} className="space-y-4 max-w-md">
        {status && <FormMessage kind={status.kind}>{status.text}</FormMessage>}
        <Field
          id="current-password"
          label="Current password"
          type="password"
          autoComplete="current-password"
          required
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
        />
        <Field
          id="new-password"
          label={`New password (at least ${MIN_PASSWORD} characters)`}
          type="password"
          autoComplete="new-password"
          required
          minLength={MIN_PASSWORD}
          value={next}
          onChange={(e) => setNext(e.target.value)}
        />
        <Field
          id="confirm-password"
          label="Confirm new password"
          type="password"
          autoComplete="new-password"
          required
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
        />
        <Button busy={busy}>{busy ? 'Changing…' : 'Change password'}</Button>
      </form>
    </Section>
  )
}

function ExportSection() {
  const link = 'inline-flex px-4 py-2 rounded-lg text-sm font-semibold bg-gray-800 text-gray-100 border border-gray-700 hover:bg-gray-700 transition-colors'
  return (
    <Section
      title="Export your data"
      description="Download a spreadsheet (CSV) of what you've entered. Opens in Excel, Numbers or Google Sheets."
    >
      <div className="flex flex-wrap gap-3">
        <a href="/api/account/export?list=collection" className={link}>
          Download collection
        </a>
        <a href="/api/account/export?list=wishlist" className={link}>
          Download wish list
        </a>
      </div>
    </Section>
  )
}

function DeleteSection() {
  const router = useRouter()
  const [password, setPassword] = useState('')
  const [confirmText, setConfirmText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function remove(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const { error } = await authClient.deleteUser({ password })
    if (error) {
      setBusy(false)
      setError(error.message || 'Could not delete your account')
      return
    }
    router.push('/sign-up')
    router.refresh()
  }

  return (
    <Section
      title="Delete account"
      description="Permanently deletes your account, collection and wish list. This can't be undone, so download your data first if you want to keep it."
    >
      <form onSubmit={remove} className="space-y-4 max-w-md">
        {error && <FormMessage kind="error">{error}</FormMessage>}
        <Field
          id="delete-password"
          label="Your password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <Field
          id="delete-confirm"
          label='Type "delete" to confirm'
          required
          value={confirmText}
          onChange={(e) => setConfirmText(e.target.value)}
        />
        <Button busy={busy || confirmText.trim().toLowerCase() !== 'delete'} danger>
          {busy ? 'Deleting…' : 'Delete my account'}
        </Button>
      </form>
    </Section>
  )
}

export default function SettingsPage() {
  const { data: session, isPending } = authClient.useSession()

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6">
      <h1 className="text-2xl font-bold text-white mb-6">Settings</h1>
      {isPending || !session ? (
        <div className="text-center py-20 text-gray-500 animate-pulse">Loading...</div>
      ) : (
        <div className="space-y-6">
          <ProfileSection name={session.user.name} email={session.user.email} />
          <PasswordSection />
          <ExportSection />
          <DeleteSection />
        </div>
      )}
    </div>
  )
}
