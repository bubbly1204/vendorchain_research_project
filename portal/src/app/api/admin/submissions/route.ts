import { NextRequest, NextResponse } from 'next/server'

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:3001'

// GET /api/admin/submissions?status=pending
// Proxies to the Express backend which queries Supabase with the service-role
// key (bypasses RLS) — the browser anon key can never see other vendors' rows.
export async function GET(request: NextRequest) {
  const status = request.nextUrl.searchParams.get('status') || 'all'

  try {
    const res = await fetch(
      `${BACKEND_URL}/api/admin/submissions?status=${encodeURIComponent(status)}`,
      { cache: 'no-store' }
    )
    const data = await res.json()

    if (!res.ok) {
      throw new Error(data.error || `Backend responded ${res.status}`)
    }

    return NextResponse.json(data)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error'
    console.error('[/api/admin/submissions]', message)
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    )
  }
}