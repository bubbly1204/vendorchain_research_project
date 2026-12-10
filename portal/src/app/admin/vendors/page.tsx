'use client'

import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase-browser'
import { getVendorFromBlockchain, approveOrRejectSubmission } from '@/lib/api'
import DashboardShell from '@/components/DashboardShell'
import StatusBadge from '@/components/StatusBadge'

export default function AdminVendorsPage() {
  const [vendors, setVendors] = useState<any[]>([])
  const [chainCert, setChainCert] = useState<Record<string, boolean>>({})
  const [loading, setLoading] = useState(true)
  const [updating, setUpdating] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const supabase = createClient()

  const load = useCallback(async () => {
    const { data } = await supabase
      .from('vendors')
      .select('*, profiles(full_name)')
      .order('created_at', { ascending: false })
    setVendors(data || [])
    setLoading(false)

    // Check live ledger state for every vendor on the blockchain
    const certs: Record<string, boolean> = {}
    for (const vendor of data || []) {
      try {
        const res = await getVendorFromBlockchain(vendor.id)
        if (res.success && res.vendor) certs[vendor.id] = Boolean(res.vendor.certified)
      } catch {
        certs[vendor.id] = false
      }
    }
    setChainCert(certs)
  }, [supabase])

  useEffect(() => { load() }, [load])

  async function updateCertStatus(vendorId: string, action: 'approve' | 'reject') {
    setUpdating(vendorId)
    setNotice('')
    setError('')
    try {
      const res = await approveOrRejectSubmission(vendorId, action)
      if (res.success) {
        setNotice(`${action === 'approve' ? 'Approved' : 'Rejected'} — chain tx ${res.transactionId?.slice(0, 20)}...`)
      } else if (res.partial) {
        setNotice(`DB updated, blockchain failed: ${res.error}`)
      } else if (res.rolledBack) {
        setError(`Blockchain failed and status was rolled back to pending: ${res.error}`)
      } else {
        setError(res.error || 'Action failed')
      }
      await load()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Action failed')
    } finally {
      setUpdating(null)
    }
  }

  return (
    <DashboardShell role="admin" userName="Admin">
      <div className="p-8">
        <h1 className="text-2xl font-bold text-gray-900 mb-1">Vendor Management</h1>
        <p className="text-gray-500 text-sm mb-8">Review certificates and certify vendors on the blockchain</p>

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

        {loading && <p className="text-sm text-gray-500">Loading...</p>}

        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                {['Vendor', 'Company', 'Email', 'Certificate', 'Blockchain Cert', 'Joined', 'Actions'].map(h => (
                  <th key={h} className="px-4 py-3 text-left text-xs font-medium text-gray-500">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {vendors.map((vendor) => (
                <tr key={vendor.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 font-medium text-gray-900">
                    {vendor.profiles?.full_name || '—'}
                  </td>
                  <td className="px-4 py-3 text-gray-600">{vendor.company_name}</td>
                  <td className="px-4 py-3 text-gray-500 text-xs">{vendor.company_email}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={vendor.certificate_status} />
                  </td>
                  <td className="px-4 py-3">
                    {chainCert[vendor.id] === undefined ? (
                      <span className="text-xs text-gray-400">checking ledger…</span>
                    ) : chainCert[vendor.id] ? (
                      <span className="text-xs bg-green-100 text-green-700 px-2.5 py-0.5 rounded-full font-medium">
                        Certified ✓
                      </span>
                    ) : (
                      <span className="text-xs bg-red-100 text-red-700 px-2.5 py-0.5 rounded-full font-medium">
                        Not certified
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-gray-400 text-xs">
                    {new Date(vendor.created_at).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex gap-2">
                      {vendor.certificate_status !== 'approved' && (
                        <button
                          onClick={() => updateCertStatus(vendor.id, 'approve')}
                          disabled={updating === vendor.id}
                          className="px-3 py-1.5 bg-green-100 text-green-700 rounded-md text-xs font-medium hover:bg-green-200 transition disabled:opacity-50"
                        >
                          {updating === vendor.id ? '...' : 'Approve'}
                        </button>
                      )}
                      {vendor.certificate_status !== 'rejected' && (
                        <button
                          onClick={() => updateCertStatus(vendor.id, 'reject')}
                          disabled={updating === vendor.id}
                          className="px-3 py-1.5 bg-red-100 text-red-700 rounded-md text-xs font-medium hover:bg-red-200 transition disabled:opacity-50"
                        >
                          {updating === vendor.id ? '...' : 'Reject'}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {!loading && vendors.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-gray-400 text-sm">
                    No vendors registered yet
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </DashboardShell>
  )
}