import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

const ROLE_HOME: Record<string, string> = {
  admin: '/admin/dashboard',
  vendor: '/vendor/dashboard',
  customer: '/customer/dashboard',
}

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url)
  const code = requestUrl.searchParams.get('code')
  const origin = requestUrl.origin

  if (code) {
    const cookieStore = await cookies()
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() { return cookieStore.getAll() },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            )
          },
        },
      }
    )
    const { data: { user } } = await supabase.auth.exchangeCodeForSession(code)

    // Route by role instead of assuming the user is a vendor (admin and
    // customer accounts were landing on the vendor dashboard).
    if (user) {
      const role =
        user.user_metadata?.role as string | undefined
      const next = requestUrl.searchParams.get('next')
      if (next?.startsWith('/')) return NextResponse.redirect(`${origin}${next}`)
      return NextResponse.redirect(`${origin}${ROLE_HOME[role || ''] || '/customer/dashboard'}`)
    }
  }

  return NextResponse.redirect(`${origin}/auth/login`)
}