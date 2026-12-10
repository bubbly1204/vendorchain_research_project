'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase-browser'
import { getAuditHistory } from '@/lib/api'
import DashboardShell from '@/components/DashboardShell'

export default function CustomerPurchasesPage() {
  const [purchases, setPurchases] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [receipt, setReceipt] = useState<any[] | null>(null)
  const [receiptKey, setReceiptKey] = useState<string | null>(null)
  const [receiptLoading, setReceiptLoading] = useState(false)
  const supabase = createClient()

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        setLoading(false)
        return
      }

      const { data } = await supabase
        .from('purchases')
        .select('*, products(name, version), vendors(company_name)')
        .eq('customer_id', user.id)
        .order('created_at', { ascending: false })

      setPurchases(data || [])
      setLoading(false)
    }
    load()
  }, [])

  async function viewReceipt(purchase: any) {
    if (!purchase.blockchain_tx_id) return
    setReceiptKey(purchase.id)
    setReceiptLoading(true)
    setReceipt(null)
    try {
      const res = await getAuditHistory(purchase.blockchain_tx_id)
      setReceipt(res.history || [])
    } catch {
      setReceipt([])
    } finally {
      setReceiptLoading(false)
    }
  }

  return (
    <DashboardShell role="customer" userName="Customer">
      <div className="p-8">
        <h1 className="text-2xl font-bold text-gray-900 mb-1">My Purchases</h1>
        <p className="text-gray-500 text-sm mb-8">Purchase history with blockchain-verified receipts</p>

        {loading && <p className="text-sm text-gray-500">Loading...</p>}

        {!loading && purchases.length === 0 && (
          <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
            <p className="text-gray-400 text-sm">No purchases yet. Browse verified products to get started.</p>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white rounded-xl border border-gray-200 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  {['Product', 'Vendor', 'Amount', 'Purchased', 'Receipt'].map(h => (
                    <th key={h} className="px-4 py-3 text-left text-xs font-medium text-gray-500">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {purchases.map((p) => (
                  <tr key={p.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 font-medium text-gray-900">{p.products?.name || '—'}</td>
                    <td className="px-4 py-3 text-gray-600">{p.vendors?.company_name || '—'}</td>
                    <td className="px-4 py-3 font-semibold text-gray-900">
                      {p.amount > 0 ? `₹${p.amount}` : 'Free'}
                    </td>
                    <td className="px-4 py-3 text-gray-400 text-xs">
                      {new Date(p.created_at).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() => viewReceipt(p)}
                        disabled={!p.blockchain_tx_id || receiptLoading}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium transition disabled:opacity-50 ${
                          p.blockchain_tx_id
                            ? 'bg-purple-100 text-purple-700 hover:bg-purple-200'
                            : 'bg-gray-100 text-gray-400 cursor-not-allowed'
                        }`}
                      >
                        {receiptLoading && receiptKey === p.id
                          ? 'Loading...'
                          : p.blockchain_tx_id ? 'View receipt' : 'No receipt'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {receiptKey && (
            <div className="bg-white rounded-xl border border-gray-200 p-6 max-h-96 overflow-y-auto">
              <h2 className="font-semibold text-gray-900 mb-1">Blockchain Receipt</h2>
              <p className="text-xs text-gray-500 mb-4">
                Verified ledger history for this purchase
              </p>
              {receipt === null ? (
                <p className="text-sm text-gray-400">Querying the ledger...</p>
              ) : receipt.length === 0 ? (
                <p className="text-sm text-gray-400">
                  No ledger records found — Fabric network or backend may be offline.
                </p>
              ) : (
                <div className="space-y-3">
                  {receipt.map((entry, i) => (
                    <div key={i} className="bg-gray-50 rounded-lg p-3 text-xs">
                      <div className="flex justify-between mb-1">
                        <span className="text-gray-500">Tx ID</span>
                        <span className="font-mono text-gray-700 break-all">{entry.txID}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-gray-500">Timestamp</span>
                        <span className="text-gray-700">{entry.timestamp}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </DashboardShell>
  )
}