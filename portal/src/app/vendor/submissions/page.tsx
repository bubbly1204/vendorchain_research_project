'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase-browser'
import { getAuditHistory } from '@/lib/api'
import DashboardShell from '@/components/DashboardShell'
import StatusBadge from '@/components/StatusBadge'

export default function SubmissionsPage() {
  const [submissions, setSubmissions] = useState<any[]>([])
  const [selectedSub, setSelectedSub] = useState<any | null>(null)
  const [auditHistory, setAuditHistory] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [auditError, setAuditError] = useState('')
  const supabase = createClient()

  useEffect(() => {
    let cancelled = false

    async function load() {
      try {
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) {
          if (!cancelled) setError('Not logged in — please sign in to view your submissions')
          return
        }

        const { data: vendor, error: vendorError } = await supabase
          .from('vendors')
          .select('id')
          .eq('profile_id', user.id)
          .single()
        if (vendorError) throw new Error(`Vendor profile lookup failed: ${vendorError.message}`)
        if (!vendor) throw new Error('Vendor profile not found — please register as a vendor first')

        const { data: subs, error: subsError } = await supabase
          .from('submissions')
          .select('*, products(name, version, price)')
          .eq('vendor_id', vendor.id)
          .order('created_at', { ascending: false })
        if (subsError) throw new Error(`Submissions query failed: ${subsError.message}`)

        if (!cancelled) setSubmissions(subs || [])
      } catch (err: unknown) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load submissions')
          setSubmissions([])
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()

    return () => { cancelled = true }
  }, [])

  async function viewAuditTrail(sub: any) {
    setSelectedSub(sub)
    setAuditError('')
    setAuditHistory([])
    if (!sub.blockchain_tx_id) return
    try {
      const res = await getAuditHistory(sub.blockchain_tx_id)
      if (!res || !res.history) throw new Error('Blockchain backend returned no audit history')
      setAuditHistory(res.history || [])
    } catch (err: unknown) {
      setAuditHistory([])
      setAuditError(err instanceof Error ? err.message : 'Could not fetch audit trail')
    }
  }

  return (
    <DashboardShell role="vendor" userName="Vendor">
      <div className="p-8">
        <h1 className="text-2xl font-bold text-gray-900 mb-1">Submissions</h1>
        <p className="text-gray-500 text-sm mb-8">All your product compliance submissions</p>

        {loading && <p className="text-sm text-gray-500">Loading...</p>}

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-lg mb-6">
            {error}
          </div>
        )}

        {!loading && !error && submissions.length === 0 && (
          <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
            <p className="text-gray-400 text-sm">No submissions yet.</p>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Submissions list */}
          <div className="space-y-3">
            {submissions.map((sub) => (
              <div
                key={sub.id}
                onClick={() => viewAuditTrail(sub)}
                className={`bg-white rounded-xl border p-5 cursor-pointer hover:border-green-300 transition ${
                  selectedSub?.id === sub.id ? 'border-green-400 ring-1 ring-green-300' : 'border-gray-200'
                }`}
              >
                <div className="flex justify-between items-start mb-3">
                  <div>
                    <p className="font-medium text-gray-900 text-sm">
                      {sub.products?.name} v{sub.products?.version}
                    </p>
                    <p className="text-xs text-gray-400 mt-0.5">
                      {new Date(sub.created_at).toLocaleDateString('en-IN', {
                        year: 'numeric', month: 'short', day: 'numeric',
                        hour: '2-digit', minute: '2-digit'
                      })}
                    </p>
                  </div>
                  <StatusBadge status={sub.opa_result || 'PENDING'} />
                </div>
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-gray-500">Risk level</span>
                    <StatusBadge status={sub.risk_level || 'unknown'} />
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-gray-500">SBOM hash</span>
                    <span className="font-mono text-gray-700">{(sub.sbom_hash || '').slice(0, 16)}...</span>
                  </div>
                  {sub.blockchain_tx_id && (
                    <div className="flex justify-between text-xs">
                      <span className="text-gray-500">Blockchain TX</span>
                      <span className="font-mono text-gray-700">{sub.blockchain_tx_id.slice(0, 16)}...</span>
                    </div>
                  )}
                </div>
                <p className="text-xs text-green-600 mt-3">Click to view blockchain audit trail →</p>
              </div>
            ))}
          </div>

          {/* Audit trail panel */}
          {selectedSub && (
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <h2 className="font-semibold text-gray-900 mb-1">Blockchain Audit Trail</h2>
              <p className="text-xs text-gray-500 mb-4">
                Immutable record for TX: {selectedSub.blockchain_tx_id?.slice(0, 20)}...
              </p>

              <div className="bg-gray-50 rounded-lg p-4 mb-4 space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500">Product</span>
                  <span className="font-medium">{selectedSub.products?.name} v{selectedSub.products?.version}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500">OPA result</span>
                  <StatusBadge status={selectedSub.opa_result || 'PENDING'} />
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500">Risk level</span>
                  <StatusBadge status={selectedSub.risk_level || 'unknown'} />
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500">Submitted</span>
                  <span>{new Date(selectedSub.created_at).toLocaleDateString()}</span>
                </div>
              </div>

              {auditError && (
                <div className="bg-red-50 border border-red-200 text-red-700 text-xs px-3 py-2 rounded-lg mb-3">
                  Audit query failed: {auditError}
                </div>
              )}

              {auditHistory.length > 0 ? (
                <div>
                  <p className="text-xs font-medium text-gray-600 mb-2">
                    {auditHistory.length} blockchain entries found:
                  </p>
                  <div className="space-y-2 max-h-48 overflow-y-auto">
                    {auditHistory.map((entry, i) => (
                      <div key={i} className="bg-gray-50 rounded-lg p-3 text-xs">
                        <div className="flex justify-between mb-1">
                          <span className="text-gray-500">Transaction ID</span>
                          <span className="font-mono text-gray-700">{entry.txID?.slice(0, 16)}...</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-gray-500">Timestamp</span>
                          <span className="text-gray-700">{entry.timestamp}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="text-center py-6 text-gray-400 text-sm">
                  {selectedSub.blockchain_tx_id
                    ? 'Blockchain node not reachable — start Fabric network to view history'
                    : 'No blockchain record yet'}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </DashboardShell>
  )
}
