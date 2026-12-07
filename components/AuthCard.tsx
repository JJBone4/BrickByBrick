import Link from 'next/link'

/** Centered card shared by the sign-in, sign-up and password pages. */
export default function AuthCard({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string
  subtitle?: string
  children: React.ReactNode
  footer?: React.ReactNode
}) {
  return (
    <div className="min-h-full flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="bg-gray-900 border border-gray-800 rounded-xl p-6">
          <h1 className="text-xl font-bold text-white">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-gray-400">{subtitle}</p>}
          <div className="mt-6">{children}</div>
        </div>
        {footer && <div className="mt-4 text-center text-sm text-gray-400">{footer}</div>}
      </div>
    </div>
  )
}

export function Field({
  label,
  ...input
}: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div>
      <label htmlFor={input.id} className="block text-xs font-medium text-gray-400 mb-1">
        {label}
      </label>
      <input
        {...input}
        className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm placeholder-gray-500 focus:outline-none focus:border-yellow-400"
      />
    </div>
  )
}

export function SubmitButton({ busy, children }: { busy: boolean; children: React.ReactNode }) {
  return (
    <button
      type="submit"
      disabled={busy}
      className="w-full px-4 py-2.5 rounded-lg bg-yellow-400 text-gray-900 text-sm font-semibold hover:bg-yellow-300 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
    >
      {children}
    </button>
  )
}

export function FormMessage({ kind, children }: { kind: 'error' | 'info'; children: React.ReactNode }) {
  const styles =
    kind === 'error'
      ? 'text-red-400 bg-red-950/50 border-red-800'
      : 'text-gray-200 bg-gray-800 border-gray-700'
  return <div className={`text-sm border rounded-lg px-3 py-2 ${styles}`}>{children}</div>
}

export function TextLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="text-yellow-400 hover:text-yellow-300 font-medium">
      {children}
    </Link>
  )
}
