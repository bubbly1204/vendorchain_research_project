import { NextRequest, NextResponse } from 'next/server'

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:3001'

// POST /api/admin/approve
// Body: { submissionId?, productId?, vendorId, action: 'approve' | 'reject' }
//
// The Express backend, in order:
//  1. updates the product status (approved -> listed / rejected -> blocked)
//  2. updates the vendor certificate_status
//  3. submits CertifyVendor to Hyperledger Fabric (new tx ID per call)
export async function POST(request: NextRequest) {
  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json(
      { success: false, error: 'Invalid JSON body' },
      { status: 400 }
    )
  }

  const { vendorId, action } = body
  if (!vendorId || !['approve', 'reject'].includes(String(action))) {
    return NextResponse.json(
      { success: false, error: 'vendorId and action ("approve" | "reject") are required' },
      { status: 400 }
    )
  }

  try {
    const res = await fetch(`${BACKEND_URL}/api/admin/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
    })
    const data = await res.json()

    if (!res.ok) {
      throw new Error(data.error || `Backend responded ${res.status}`)
    }

    // 207 = DB updated but the Fabric leg failed — surface it to the UI
    const status = res.status === 207 ? 207 : 200
    return NextResponse.json(data, { status })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error'
    console.error('[/api/admin/approve]', message)
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    )
  }
}