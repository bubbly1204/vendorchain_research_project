'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase-browser'
import { getVendorFromBlockchain, getCustomerPurchases } from '@/lib/api'
import DashboardShell from '@/components/DashboardShell'
import StatusBadge from '@/components/StatusBadge'
import Link from 'next/link'

interface ProfileViewProps {
  role: 'vendor' | 'customer' | 'admin'
}

export default function ProfileView({ role }: ProfileViewProps) {
  const supabase = createClient()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  const [userId, setUserId] = useState('')
  const [email, setEmail] = useState('')
  const [fullName, setFullName] = useState('')
  const [createdAt, setCreatedAt] = useState('')
  const [vendor, setVendor] = useState<any | null>(null)
  const [chainVendor, setChainVendor] = useState<any | null>(null)
  const [purchaseCount, setPurchaseCount] = useState<number>(0)

  useEffect(() => {
    let cancelled = false

    async function load() {
      try {
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) {
          if (!cancelled) setError('Not logged in — please sign in to view your profile.')
          return
        }

        const { data: profile } = await supabase
          .from('profiles')
          .select('full_name, role, created_at')
          .eq('id', user.id)
          .maybeSingle()

        if (cancelled) return
        setUserId(user.id)
        setEmail(user.email || '')
        setFullName(profile?.full_name || (user.user_metadata?.full_name as string) || '')
        setCreatedAt(profile?.created_at || user.created_at || '')

        if (role === 'vendor') {
          const { data: vendorRow } = await supabase
            .from('vendors')
            .select('*')
            .eq('profile_id', user.id)
            .maybeSingle()

          if (!cancelled && vendorRow) {
            setVendor(vendorRow)
            try {
              const chainRes = await getVendorFromBlockchain(vendorRow.id)
              if (!cancelled && chainRes.success && chainRes.vendor) {
                setChainVendor(chainRes.vendor)
              }
            } catch {
              // Fabric offline — keep DB info visible
            }
          }
        } else if (role === 'customer') {
          const purRes = await getCustomerPurchases()
          if (!cancelled && purRes.success) {
            setPurchaseCount((purRes.purchases || []).length)
          }
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load profile')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    load()
    return () => { cancelled = true }
  }, [role, supabase])

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setNotice('')
    setError('')
    try {
      const trimmed = fullName.trim()
      if (!trimmed) throw new Error('Full name cannot be empty')

      const { error: profileErr } = await supabase
        .from('profiles')
        .upsert({ id: userId, full_name: trimmed, role })
      if (profileErr) throw new Error(profileErr.message)

      await supabase.auth.updateUser({ data: { full_name: trimmed } })
      setFullName(trimmed)
      setNotice('Profile updated successfully.')
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update profile')
    } finally {
      setSaving(false)
    }
  }

  return (
    <DashboardShell role={role} userName={fullName || undefined}>
      <div className="p-8 max-w-3xl">
        <h1 className="text-2xl font-bold text-gray-900 mb-1">My Profile</h1>
        <p className="text-gray-500 text-sm mb-8">
          Account details and verification status for your {role} workspace
        </p>

        {loading && <p className="text-sm text-gray-500">Loading profile...</p>}

        {notice && (
          <div className="bg-green-50 border border-green-200 text-green-700 text-sm px-4 py-3 rounded-lg mb-6">
            {notice}
          </div>
        )}
        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-lg mb-6">
            {error}
          </div>
        )}

        {!loading && userId && (
          <div className="space-y-6">
            {/* Account info + edit full name */}
            <form onSubmit={handleSave} className="bg-white rounded-xl border border-gray-200 p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-gray-100 pb-4">
                <div>
                  <h2 className="font-semibold text-gray-900">Account Information</h2>
                  <p className="text-xs text-gray-500 mt-0.5">Identity stored in Supabase Auth & profiles</p>
                </div>
                <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-gray-100 text-gray-700 capitalize">
                  {role}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1">Full Name</label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    required
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1">Email</label>
                  <input
                    type="email"
                    value={email}
                    disabled
                    className="w-full px-3 py-2 border border-gray-200 bg-gray-50 text-gray-500 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1">User ID</label>
                  <p className="font-mono text-xs text-gray-700 bg-gray-50 px-3 py-2 rounded-lg break-all">
                    {userId}
                  </p>
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1">Member Since</label>
                  <p className="text-sm text-gray-700 bg-gray-50 px-3 py-2 rounded-lg">
                    {createdAt ? new Date(createdAt).toLocaleDateString() : '—'}
                  </p>
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-700 transition disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>

            {/* Role-specific card */}
            {role === 'vendor' && vendor && (
              <div className="bg-white rounded-xl border border-gray-200 p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-gray-100 pb-4">
                  <div>
                    <h2 className="font-semibold text-gray-900">Vendor & Blockchain Record</h2>
                    <p className="text-xs text-gray-500 mt-0.5">Company registration and Hyperledger Fabric status</p>
                  </div>
                  <StatusBadge status={vendor.certificate_status || 'pending'} />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                  <div>
                    <p className="text-xs text-gray-500 mb-0.5">Company Name</p>
                    <p className="font-medium text-gray-900">{vendor.company_name}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500 mb-0.5">Company Email</p>
                    <p className="text-gray-700">{vendor.company_email || email}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500 mb-0.5">Vendor ID (Ledger Key)</p>
                    <p className="font-mono text-xs text-gray-700 break-all">{vendor.id}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500 mb-0.5">Latest Certification TX</p>
                    <p className="font-mono text-xs text-green-700 break-all">
                      {vendor.blockchain_tx_id || 'Pending certification'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500 mb-0.5">On-Chain Certification</p>
                    {chainVendor ? (
                      <span className={`inline-block text-xs font-medium px-2.5 py-0.5 rounded-full ${
                        chainVendor.certified ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'
                      }`}>
                        {chainVendor.certified ? 'Certified ✓' : 'Registered (Not yet certified)'}
                      </span>
                    ) : (
                      <span className="text-xs text-gray-400">Unavailable (check backend/Fabric)</span>
                    )}
                  </div>
                </div>
              </div>
            )}

            {role === 'customer' && (
              <div className="bg-white rounded-xl border border-gray-200 p-6 flex items-center justify-between">
                <div>
                  <h2 className="font-semibold text-gray-900">Customer Activity</h2>
                  <p className="text-sm text-gray-500 mt-0.5">
                    You have {purchaseCount} recorded purchase{purchaseCount === 1 ? '' : 's'}.
                  </p>
                </div>
                <div className="flex gap-2">
                  <Link
                    href="/customer/products"
                    className="px-4 py-2 bg-purple-600 text-white rounded-lg text-sm hover:bg-purple-700 transition"
                  >
                    Browse Products
                  </Link>
                  <Link
                    href="/customer/purchases"
                    className="px-4 py-2 border border-gray-300 text-gray-700 rounded-lg text-sm hover:bg-gray-50 transition"
                  >
                    My Purchases
                  </Link>
                </div>
              </div>
            )}

            {role === 'admin' && (
              <div className="bg-white rounded-xl border border-gray-200 p-6 flex items-center justify-between">
                <div>
                  <h2 className="font-semibold text-gray-900">Administrator Privileges</h2>
                  <p className="text-sm text-gray-500 mt-0.5">
                    Authorized to certify vendors, approve submissions, and audit the Fabric ledger.
                  </p>
                </div>
                <div className="flex gap-2">
                  <Link
                    href="/admin/submissions"
                    className="px-4 py-2 bg-red-600 text-white rounded-lg text-sm hover:bg-red-700 transition"
                  >
                    Submissions
                  </Link>
                  <Link
                    href="/admin/audit"
                    className="px-4 py-2 border border-gray-300 text-gray-700 rounded-lg text-sm hover:bg-gray-50 transition"
                  >
                    Audit Trail
                  </Link>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </DashboardShell>
  )
}
