'use client'

import { useCallback, useEffect, useState } from 'react'
import { getAdminSubmissions, approveOrRejectSubmission } from '@/lib/api'
import DashboardShell from '@/components/DashboardShell'
import StatusBadge from '@/components/StatusBadge'

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'pending', label: 'Pending' },
  { key: 'approved', label: 'Approved' },
  { key: 'rejected', label: 'Rejected' },
]

export default function AdminSubmissionsPage() {
  const [submissions, setSubmissions] = useState<any[]>([])
  const [filter, setFilter] = useState('pending')
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await getAdminSubmissions(filter)
      if (!res.success) throw new Error(res.error || 'Failed to load submissions')
      setSubmissions(res.submissions || [])
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to load submissions'
      setError(message)
      setSubmissions([])
    } finally {
      setLoading(false)
    }
  }, [filter])

  useEffect(() => { load() }, [load])

  async function handleDecision(sub: any, action: 'approve' | 'reject') {
    setBusyId(sub.id)
    setNotice('')
    setError('')
    try {
      const res = await approveOrRejectSubmission(
        sub.vendor_id,
        action,
        sub.product_id,
        sub.id
      )
      if (res.success) {
        setNotice(
          `${action === 'approve' ? 'Approved' : 'Rejected'} — committed on-chain as tx ${res.transactionId?.slice(0, 20)}...`
        )
        load()
      } else if (res.partial) {
        setNotice(`DB updated but blockchain failed: ${res.error}`)
        load()
      } else if (res.rolledBack) {
        setError(`Blockchain failed and status was rolled back to pending: ${res.error}`)
        load()
      } else {
        setError(res.error || 'Decision failed')
      }
    } catch (err: any) {
      setError(err.message || 'Decision failed')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <DashboardShell role="admin" userName="Admin">
      <div className="p-8">
        <h1 className="text-2xl font-bold text-gray-900 mb-1">Vendor Submissions</h1>
        <p className="text-gray-500 text-sm mb-6">
          Every product upload across all vendors — approve to certify on the blockchain
        </p>

        <div className="flex gap-2 mb-6">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              onClick={() => setFilter(f.key)}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition ${
                filter === f.key
                  ? 'bg-red-600 text-white'
                  : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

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

        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                {['Product', 'Vendor', 'OPA Result', 'Risk', 'SBOM Hash', 'Submitted', 'Blockchain', 'Status', 'Actions'].map(h => (
                  <th key={h} className="px-4 py-3 text-left text-xs font-medium text-gray-500">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {submissions.map((sub) => (
                <tr key={sub.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3">
                    <p className="font-medium text-gray-900">
                      {sub.products?.name || '—'} <span className="text-gray-400 text-xs">v{sub.products?.version}</span>
                    </p>
                  </td>
                  <td className="px-4 py-3 text-gray-600">{sub.vendors?.company_name || '—'}</td>
                  <td className="px-4 py-3"><StatusBadge status={sub.opa_result || 'PENDING'} /></td>
                  <td className="px-4 py-3"><StatusBadge status={sub.risk_level || 'unknown'} /></td>
                  <td className="px-4 py-3 font-mono text-xs text-gray-500">{(sub.sbom_hash || '').slice(0, 14)}...</td>
                  <td className="px-4 py-3 text-gray-400 text-xs">
                    {sub.created_at ? new Date(sub.created_at).toLocaleDateString() : '—'}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-green-600">
                    {sub.blockchain_tx_id ? `${sub.blockchain_tx_id.slice(0, 14)}...` : '—'}
                  </td>
                  <td className="px-4 py-3"><StatusBadge status={sub.products?.status || 'pending'} /></td>
                  <td className="px-4 py-3">
                    {sub.products?.status !== 'approved' && (
                      <button
                        onClick={() => handleDecision(sub, 'approve')}
                        disabled={busyId === sub.id}
                        className="px-3 py-1.5 bg-green-100 text-green-700 rounded-md text-xs font-medium hover:bg-green-200 transition disabled:opacity-50 mr-2"
                      >
                        {busyId === sub.id ? '...' : 'Approve'}
                      </button>
                    )}
                    {sub.products?.status !== 'rejected' && (
                      <button
                        onClick={() => handleDecision(sub, 'reject')}
                        disabled={busyId === sub.id}
                        className="px-3 py-1.5 bg-red-100 text-red-700 rounded-md text-xs font-medium hover:bg-red-200 transition disabled:opacity-50"
                      >
                        {busyId === sub.id ? '...' : 'Reject'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {!loading && submissions.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-gray-400 text-sm">
                    No submissions with status "{filter}"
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