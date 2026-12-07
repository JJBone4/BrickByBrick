'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { authClient } from '@/lib/auth-client'

export default function UserMenu() {
  const router = useRouter()
  const pathname = usePathname()
  const { data: session } = authClient.useSession()
  if (!session) return null

  async function signOut() {
    await authClient.signOut()
    router.push('/sign-in')
    router.refresh()
  }

  return (
    <div className="ml-auto flex items-center gap-3 text-sm">
      <Link
        href="/settings"
        title="Account settings"
        className={`px-3 py-1.5 rounded-md transition-colors ${
          pathname.startsWith('/settings') ? 'bg-gray-800 text-gray-100' : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800'
        }`}
      >
        <span className="hidden sm:inline">{session.user.name || session.user.email}</span>
        <span className="sm:hidden">Settings</span>
      </Link>
      <button
        onClick={signOut}
        className="px-3 py-1.5 rounded-md text-gray-400 hover:text-gray-200 hover:bg-gray-800 transition-colors"
      >
        Sign out
      </button>
    </div>
  )
}
