'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase-browser'
import DashboardShell from '@/components/DashboardShell'
import StatusBadge from '@/components/StatusBadge'
import Link from 'next/link'
import { useRouter } from 'next/navigation'

export default function VendorDashboard() {
  const [user, setUser] = useState<{ name: string; company: string; certStatus: string } | null>(null)
  const [stats, setStats] = useState({ products: 0, passed: 0, failed: 0, pending: 0 })
  const [recentSubmissions, setRecentSubmissions] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const supabase = createClient()
  const router = useRouter()

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const { data: { user: authUser } } = await supabase.auth.getUser()

        if (!authUser) {
          if (cancelled) return
          router.replace('/auth/login')
          return
        }

        const { data: profile } = await supabase
          .from('profiles')
          .select('full_name')
          .eq('id', authUser.id)
          .single()

        const { data: vendor } = await supabase
          .from('vendors')
          .select('id, company_name, certificate_status')
          .eq('profile_id', authUser.id)
          .single()

        if (!vendor) {
          setError('Vendor profile not found. Please register as a vendor first.')
          return
        }

        setUser({
          name: profile?.full_name || 'Vendor',
          company: vendor.company_name,
          certStatus: vendor.certificate_status
        })

        const { data: products } = await supabase
          .from('products')
          .select('status')
          .eq('vendor_id', vendor.id)

        const productList = products || []
        setStats({
          products: productList.length,
          passed: productList.filter(p => p.status === 'approved' || p.status === 'compliant').length,
          failed: productList.filter(p => p.status === 'rejected' || p.status === 'non_compliant').length,
          pending: productList.filter(p => p.status === 'pending').length,
        })

        const { data: subs } = await supabase
          .from('submissions')
          .select('*, products(name, version)')
          .eq('vendor_id', vendor.id)
          .order('created_at', { ascending: false })
          .limit(5)

        setRecentSubmissions(subs || [])
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load dashboard')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [])

  if (loading) {
    return (
      <DashboardShell role="vendor" userName="Loading...">
        <div className="p-8 text-gray-500 text-sm">Loading dashboard...</div>
      </DashboardShell>
    )
  }

  return (
    <DashboardShell role="vendor" userName={user?.name}>
      <div className="p-8">
        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-lg mb-6">
            {error}
          </div>
        )}

        <div className="mb-8">
          <h1 className="text-2xl font-bold text-gray-900">Welcome back, {user?.name?.split(' ')[0]}</h1>
          <div className="flex items-center gap-2 mt-1">
            <p className="text-gray-500 text-sm">{user?.company}</p>
            <StatusBadge status={user?.certStatus || 'pending'} />
          </div>
        </div>

        {user?.certStatus === 'pending' && (
          <div className="bg-yellow-50 border border-yellow-200 rounded-xl p-4 mb-6">
            <p className="text-sm text-yellow-800 font-medium">Certificate pending approval</p>
            <p className="text-xs text-yellow-600 mt-1">
              Your vendor certificate is waiting for admin approval. You can still upload products — they will be reviewed once your certificate is approved.
            </p>
          </div>
        )}

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          {[
            { label: 'Total Products', value: stats.products, color: 'text-gray-900' },
            { label: 'Compliant', value: stats.passed, color: 'text-green-600' },
            { label: 'Failed', value: stats.failed, color: 'text-red-600' },
            { label: 'Pending', value: stats.pending, color: 'text-yellow-600' },
          ].map((s) => (
            <div key={s.label} className="bg-white rounded-xl border border-gray-200 p-5">
              <p className="text-xs text-gray-500 mb-1">{s.label}</p>
              <p className={`text-3xl font-bold ${s.color}`}>{s.value}</p>
            </div>
          ))}
        </div>

        {/* Quick actions */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-8">
          <Link
            href="/vendor/upload"
            className="bg-green-600 text-white rounded-xl p-6 hover:bg-green-700 transition"
          >
            <p className="text-2xl mb-2">⬆</p>
            <p className="font-semibold">Upload New Product</p>
            <p className="text-sm text-green-100 mt-1">Submit software for compliance checking</p>
          </Link>
          <Link
            href="/vendor/submissions"
            className="bg-white border border-gray-200 rounded-xl p-6 hover:bg-gray-50 transition"
          >
            <p className="text-2xl mb-2">📋</p>
            <p className="font-semibold text-gray-900">View Submissions</p>
            <p className="text-sm text-gray-500 mt-1">See all your compliance results</p>
          </Link>
        </div>

        {/* Recent submissions */}
        {recentSubmissions.length > 0 && (
          <div className="bg-white rounded-xl border border-gray-200">
            <div className="px-6 py-4 border-b border-gray-200">
              <h2 className="font-semibold text-gray-900">Recent submissions</h2>
            </div>
            <div className="divide-y divide-gray-100">
              {recentSubmissions.map((sub) => (
                <div key={sub.id} className="px-6 py-4 flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-gray-900">
                      {sub.products?.name} v{sub.products?.version}
                    </p>
                    <p className="text-xs text-gray-500 mt-0.5">
                      {new Date(sub.created_at).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    {sub.blockchain_tx_id && (
                      <span className="text-xs text-gray-400 font-mono">
                        {sub.blockchain_tx_id.slice(0, 12)}...
                      </span>
                    )}
                    <StatusBadge status={sub.opa_result || 'PENDING'} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {recentSubmissions.length === 0 && (
          <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
            <p className="text-gray-400 text-sm">No submissions yet.</p>
            <Link
              href="/vendor/upload"
              className="inline-block mt-4 px-4 py-2 bg-green-600 text-white text-sm rounded-lg hover:bg-green-700 transition"
            >
              Upload your first product
            </Link>
          </div>
        )}
      </div>
    </DashboardShell>
  )
}
