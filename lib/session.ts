import { headers } from 'next/headers'
import { auth } from './auth'

/**
 * The signed-in user's ID, or a 401 response to return as-is.
 *
 *   const userId = await requireUserId()
 *   if (userId instanceof Response) return userId
 */
export async function requireUserId(): Promise<string | Response> {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session) return Response.json({ error: 'Not signed in' }, { status: 401 })
  return session.user.id
}
