import { NextResponse, type NextRequest } from 'next/server'
import { getSessionCookie } from 'better-auth/cookies'

// Pages anyone can open without signing in
const PUBLIC_PAGES = ['/sign-in', '/sign-up', '/forgot-password', '/reset-password']

/**
 * Optimistic check only: sends visitors without a session cookie to the sign-in page.
 * API routes check the real session themselves (see lib/session.ts).
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl
  if (PUBLIC_PAGES.some((p) => pathname.startsWith(p))) return NextResponse.next()
  if (getSessionCookie(request)) return NextResponse.next()

  const url = new URL('/sign-in', request.url)
  if (pathname !== '/') url.searchParams.set('next', pathname + search)
  return NextResponse.redirect(url)
}

export const config = {
  // Pages only: skip API routes, Next.js internals and files with an extension (images, favicon)
  matcher: ['/((?!api|_next/static|_next/image|.*\\..*).*)'],
}
