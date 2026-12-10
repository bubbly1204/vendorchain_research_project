'use client'

import { useEffect, useState } from 'react'
import { getAdminStats } from '@/lib/api'
import DashboardShell from '@/components/DashboardShell'
import Link from 'next/link'

export default function AdminDashboard() {
  const [stats, setStats] = useState({
    totalVendors: 0,
    pendingVendors: 0,
    totalSubmissions: 0,
    pendingSubmissions: 0,
    passRate: 0,
    totalProducts: 0,
    verifiedProducts: 0,
    totalPurchases: 0,
  })
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function load() {
      try {
        const res = await getAdminStats()
        if (res.success) setStats(res.stats)
      } catch {
        // keep zeros; banner below will not render
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [])

  return (
    <DashboardShell role="admin" userName="Admin">
      <div className="p-8">
        <h1 className="text-2xl font-bold text-gray-900 mb-1">Admin Dashboard</h1>
        <p className="text-gray-500 text-sm mb-8">VendorChain system overview</p>

        {loading && <p className="text-xs text-gray-400 mb-4">Loading stats...</p>}

        {stats.pendingSubmissions > 0 && (
          <div className="bg-yellow-50 border border-yellow-200 rounded-xl p-4 mb-6 flex justify-between items-center">
            <div>
              <p className="text-sm font-medium text-yellow-800">
                {stats.pendingSubmissions} product submission{stats.pendingSubmissions > 1 ? 's' : ''} awaiting verification
              </p>
              <p className="text-xs text-yellow-600 mt-0.5">Review and approve to certify on the blockchain</p>
            </div>
            <Link
              href="/admin/submissions"
              className="px-4 py-2 bg-yellow-500 text-white rounded-lg text-sm hover:bg-yellow-600 transition"
            >
              Review now
            </Link>
          </div>
        )}

        {stats.pendingVendors > 0 && (
          <div className="bg-orange-50 border border-orange-200 rounded-xl p-4 mb-6 flex justify-between items-center">
            <div>
              <p className="text-sm font-medium text-orange-800">
                {stats.pendingVendors} vendor certificate{stats.pendingVendors > 1 ? 's' : ''} awaiting approval
              </p>
              <p className="text-xs text-orange-600 mt-0.5">Review vendor registrations</p>
            </div>
            <Link
              href="/admin/vendors"
              className="px-4 py-2 bg-orange-500 text-white rounded-lg text-sm hover:bg-orange-600 transition"
            >
              Review now
            </Link>
          </div>
        )}

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          {[
            { label: 'Total Vendors', value: stats.totalVendors, color: 'text-blue-600' },
            { label: 'Pending Compliance', value: stats.pendingSubmissions, color: 'text-yellow-600' },
            { label: 'Verified Products', value: stats.verifiedProducts, color: 'text-green-600' },
            { label: 'Total Purchases', value: stats.totalPurchases, color: 'text-purple-600' },
            { label: 'Pending Certs', value: stats.pendingVendors, color: 'text-orange-600' },
            { label: 'Submissions', value: stats.totalSubmissions, color: 'text-gray-900' },
            { label: 'Pass Rate', value: `${stats.passRate}%`, color: 'text-green-600' },
            { label: 'Products', value: stats.totalProducts, color: 'text-gray-900' },
          ].map((s) => (
            <div key={s.label} className="bg-white rounded-xl border border-gray-200 p-5">
              <p className="text-xs text-gray-500 mb-1">{s.label}</p>
              <p className={`text-3xl font-bold ${s.color}`}>{s.value}</p>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            { href: '/admin/vendors', title: 'Manage Vendors', desc: 'Approve or reject vendor certificates, certify on-chain', color: 'hover:border-blue-300' },
            { href: '/admin/submissions', title: 'Verify Submissions', desc: 'Approve product uploads and commit certification', color: 'hover:border-green-300' },
            { href: '/admin/audit', title: 'Audit Trail', desc: 'Query the blockchain audit ledger', color: 'hover:border-purple-300' },
          ].map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`bg-white rounded-xl border border-gray-200 p-6 transition ${item.color}`}
            >
              <p className="font-semibold text-gray-900 mb-1">{item.title}</p>
              <p className="text-sm text-gray-500">{item.desc}</p>
            </Link>
          ))}
        </div>
      </div>
    </DashboardShell>
  )
}