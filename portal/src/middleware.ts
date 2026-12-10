import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

const ROLE_HOME: Record<string, string> = {
  admin: '/admin/dashboard',
  vendor: '/vendor/dashboard',
  customer: '/customer/dashboard',
}

export async function middleware(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() { return request.cookies.getAll() },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  const { data: { user } } = await supabase.auth.getUser()
  const path = request.nextUrl.pathname

  if (!user) {
    if (
      path.startsWith('/admin') ||
      path.startsWith('/vendor') ||
      path.startsWith('/customer')
    ) {
      const redirectUrl = new URL('/auth/login', request.url)
      redirectUrl.searchParams.set('next', path)
      return NextResponse.redirect(redirectUrl)
    }
    return supabaseResponse
  }

  // Resolve role: profiles row first (self-read RLS policy), then JWT metadata fallback
  let role: string | undefined = user.user_metadata?.role as string | undefined
  try {
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single()
    if (profile?.role) role = profile.role
  } catch {
    // RLS/network hiccup — fall back to metadata role below
  }
  role = role || 'customer'

  // Send logged-in users back to their own dashboard
  if (path.startsWith('/auth/')) {
    return NextResponse.redirect(new URL(ROLE_HOME[role] || '/', request.url))
  }

  // Role guards: only the matching role may open a section
  if (path.startsWith('/admin') && role !== 'admin') {
    return NextResponse.redirect(new URL(ROLE_HOME[role] || '/', request.url))
  }
  if (path.startsWith('/vendor') && role !== 'vendor') {
    return NextResponse.redirect(new URL(ROLE_HOME[role] || '/', request.url))
  }
  if (path.startsWith('/customer') && role !== 'customer' && role !== 'admin') {
    return NextResponse.redirect(new URL(ROLE_HOME[role] || '/', request.url))
  }

  return supabaseResponse
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}