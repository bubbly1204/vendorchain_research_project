const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:3001'

// Register vendor on blockchain
export async function registerVendorOnBlockchain(
  vendorId: string,
  name: string,
  company: string,
  profileId: string
) {
  const res = await fetch(`${BACKEND_URL}/api/vendor/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ vendorId, name, company, certified: false, profileId })
  })
  return res.json()
}

// Record compliance result on blockchain
export async function recordComplianceOnBlockchain(
  vendorId: string,
  sbomHash: string,
  opaResult: 'PASS' | 'FAIL',
  riskLevel: string,
  submissionId: string
) {
  const res = await fetch(`${BACKEND_URL}/api/compliance/record`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ vendorId, sbomHash, opaResult, riskLevel, submissionId })
  })
  return res.json()
}

// Record purchase on blockchain
export async function recordPurchaseOnBlockchain(
  customerId: string,
  productId: string,
  vendorId: string,
  amount: number,
  supabasePurchaseId: string
) {
  const res = await fetch(`${BACKEND_URL}/api/purchase/record`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ customerId, productId, vendorId, amount, supabasePurchaseId })
  })
  return res.json()
}

// Get audit history from blockchain
export async function getAuditHistory(key: string) {
  const res = await fetch(`${BACKEND_URL}/api/audit/${key}`)
  return res.json()
}

// Get vendor from blockchain
export async function getVendorFromBlockchain(vendorId: string) {
  const res = await fetch(`${BACKEND_URL}/api/vendor/${vendorId}`)
  return res.json()
}

// Resolve a Fabric tx ID hash to its vendor UUID (via Supabase blockchain_tx_id)
// and return the ledger record for that vendor
export async function getVendorByTransaction(txId: string) {
  const res = await fetch(`${BACKEND_URL}/api/vendor/tx/${encodeURIComponent(txId)}`)
  return res.json()
}

// ── ADMIN PIPELINE ───────────────────────────────────────────

// All submissions across all vendors; optional status: pending|approved|rejected|compliant|non_compliant
export async function getAdminSubmissions(status: string = 'all') {
  const res = await fetch(`/api/admin/submissions?status=${encodeURIComponent(status)}`)
  return res.json()
}

// Admin approve/reject -> updates Supabase + commits CertifyVendor on the ledger
export async function approveOrRejectSubmission(
  vendorId: string,
  action: 'approve' | 'reject',
  productId?: string,
  submissionId?: string
) {
  const res = await fetch('/api/admin/approve', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ vendorId, action, productId, submissionId })
  })
  return res.json()
}

// Dashboard numbers served by the backend (service-role, RLS-safe)
export async function getAdminStats() {
  const res = await fetch(`${BACKEND_URL}/api/admin/stats`)
  return res.json()
}

// ── CUSTOMER PIPELINE ────────────────────────────────────────

export async function getCustomerProducts() {
  const res = await fetch('/api/customer/products', { cache: 'no-store' })
  return res.json()
}

export async function getCustomerPurchases() {
  const res = await fetch('/api/customer/purchases', { cache: 'no-store' })
  return res.json()
}

export async function createCustomerPurchase(productId: string) {
  const res = await fetch('/api/customer/purchase', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ productId }),
  })
  return res.json()
}
