'use client'

import { useState } from 'react'
import { getAuditHistory, getVendorFromBlockchain, getVendorByTransaction } from '@/lib/api'
import DashboardShell from '@/components/DashboardShell'

export default function AuditPage() {
  const [key, setKey] = useState('')
  const [result, setResult] = useState<any>(null)
  const [vendorInfo, setVendorInfo] = useState<any>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')
    setResult(null)
    setVendorInfo(null)

    try {
      const trimmed = key.trim()
      const isVendorUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed)
      const isTxId = /^[0-9a-f]{64}$/i.test(trimmed)

      // A Fabric tx hash is NOT a vendor key on the ledger — QueryVendor looks
      // up by vendor UUID. Resolve the hash to its UUID via Supabase first.
      let vendorKey: string | null = isVendorUuid ? trimmed : null
      if (isTxId) {
        const resolved = await getVendorByTransaction(trimmed)
        if (resolved?.success && resolved.vendorId) {
          vendorKey = resolved.vendorId
        } else {
          setError(`No vendor or product record found for transaction ${trimmed}.`)
          return
        }
      }

      // History is keyed by vendor UUID (or record ID); only query the vendor
      // record when the key is a vendor UUID.
      const historyKey = vendorKey ?? trimmed
      const [historyRes, vendorRes] = await Promise.allSettled([
        getAuditHistory(historyKey),
        vendorKey ? getVendorFromBlockchain(vendorKey) : Promise.resolve({ success: false })
      ])

      if (historyRes.status === 'fulfilled' && historyRes.value.success) {
        setResult(historyRes.value.history || [])
      } else {
        setError('No blockchain records found for this key, or Fabric network is not running.')
      }

      if (vendorRes.status === 'fulfilled' && vendorRes.value.success) {
        setVendorInfo(vendorRes.value.vendor)
      }
    } catch {
      setError('Could not reach blockchain. Make sure the Fabric network and backend API are running.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <DashboardShell role="admin" userName="Admin">
      <div className="p-8 max-w-3xl">
        <h1 className="text-2xl font-bold text-gray-900 mb-1">Blockchain Audit Trail</h1>
        <p className="text-gray-500 text-sm mb-8">
          Query the Hyperledger Fabric ledger for any vendor ID, compliance record ID, or transaction ID
        </p>

        <form onSubmit={handleSearch} className="flex gap-3 mb-8">
          <input
            type="text"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder="Enter vendor ID, record ID, or TX ID..."
            required
            className="flex-1 px-4 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-400"
          />
          <button
            type="submit"
            disabled={loading}
            className="px-5 py-2.5 bg-red-600 text-white rounded-lg text-sm font-medium hover:bg-red-700 transition disabled:opacity-60"
          >
            {loading ? 'Searching...' : 'Search'}
          </button>
        </form>

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-lg mb-6">
            {error}
          </div>
        )}

        {vendorInfo && (
          <div className="bg-white rounded-xl border border-gray-200 p-6 mb-6">
            <div className="flex justify-between items-start mb-3">
              <h2 className="font-semibold text-gray-900">Vendor Record (Blockchain)</h2>
              {typeof vendorInfo.certified === 'boolean' && (
                <span className={`text-xs font-medium px-2.5 py-0.5 rounded-full ${
                  vendorInfo.certified
                    ? 'bg-green-100 text-green-700'
                    : 'bg-red-100 text-red-700'
                }`}>
                  {vendorInfo.certified ? 'Certified ✓' : 'Certified: false'}
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm">
              {Object.entries(vendorInfo).map(([k, v]) => (
                <div key={k}>
                  <p className="text-xs text-gray-500 capitalize">{k}</p>
                  <p className="font-medium text-gray-900">{String(v)}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {result && (
          <div className="bg-white rounded-xl border border-gray-200">
            <div className="px-6 py-4 border-b border-gray-200">
              <h2 className="font-semibold text-gray-900">
                Audit History — {result.length} immutable entries
              </h2>
            </div>
            {result.length === 0 && (
              <div className="px-6 py-8 text-center text-gray-400 text-sm">
                No history found for this key
              </div>
            )}
            <div className="divide-y divide-gray-100">
              {result.map((entry: any, i: number) => (
                <div key={i} className="px-6 py-4">
                  <div className="flex justify-between items-start mb-2">
                    <span className="text-xs font-medium text-gray-500">Entry #{i + 1}</span>
                    {entry.isDeleted && (
                      <span className="text-xs bg-red-100 text-red-600 px-2 py-0.5 rounded-full">deleted</span>
                    )}
                  </div>
                  <div className="space-y-1.5 text-xs">
                    <div className="flex gap-3">
                      <span className="text-gray-400 w-20">TX ID</span>
                      <span className="font-mono text-gray-700 break-all">{entry.txID}</span>
                    </div>
                    <div className="flex gap-3">
                      <span className="text-gray-400 w-20">Timestamp</span>
                      <span className="text-gray-700">{entry.timestamp}</span>
                    </div>
                    {entry.value && (
                      <>
                        <div className="flex gap-3">
                          <span className="text-gray-400 w-20">Value</span>
                          <span className="font-mono text-gray-600 text-xs break-all">
                            {entry.value.slice(0, 120)}...
                          </span>
                        </div>
                        <div className="flex gap-3">
                          <span className="text-gray-400 w-20">JSON</span>
                          <pre className="bg-gray-50 rounded-lg p-3 text-xs text-gray-700 font-mono overflow-x-auto max-h-40">
                            {(() => {
                              try { return JSON.stringify(JSON.parse(entry.value), null, 2) }
                              catch { return entry.value }
                            })()}
                          </pre>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </DashboardShell>
  )
}
