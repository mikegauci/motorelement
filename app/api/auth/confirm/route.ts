import { NextResponse } from 'next/server'
import { isSameOriginRequest } from '@/lib/api/rateLimit'
import { isAdminUser } from '@/lib/auth/roles'
import { isSignInLinkType, safeAccountPath } from '@/lib/auth/customerSignIn'
import { createClient } from '@/lib/supabase/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function redirectTo(request: Request, path: string) {
  return NextResponse.redirect(new URL(path, request.url), 303)
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const form = await request.formData().catch(() => null)
  const tokenHash = form?.get('token_hash')
  const type = form?.get('type')
  const next = safeAccountPath(form?.get('next'))

  if (typeof tokenHash !== 'string' || !/^[A-Za-z0-9_-]{20,200}$/.test(tokenHash) || !isSignInLinkType(type)) {
    return redirectTo(request, '/login?link=invalid')
  }

  const supabase = await createClient()
  const { data, error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type })
  if (error || !data.user) {
    return redirectTo(request, '/login?link=expired')
  }

  if (isAdminUser(data.user)) {
    await supabase.auth.signOut({ scope: 'local' })
    return redirectTo(request, '/login?link=staff')
  }

  return redirectTo(request, next)
}
