'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase-browser'
import { recordPurchaseOnBlockchain } from '@/lib/api'
import DashboardShell from '@/components/DashboardShell'
import StatusBadge from '@/components/StatusBadge'

export default function BrowseProductsPage() {
  const [products, setProducts] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [purchasing, setPurchasing] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState('')
  const supabase = createClient()

  useEffect(() => {
    async function load() {
      const { data } = await supabase
        .from('products')
        .select('*, vendors(company_name)')
        .in('status', ['approved', 'compliant'])
        .order('created_at', { ascending: false })
      setProducts(data || [])
      setLoading(false)
    }
    load()
  }, [])

  async function handleBuy(product: any) {
    setPurchasing(product.id)
    setSuccessMsg('')
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) throw new Error('Not logged in')

      // Create purchase in Supabase
      const { data: purchase, error } = await supabase
        .from('purchases')
        .insert({
          customer_id: user.id,
          product_id: product.id,
          vendor_id: product.vendor_id,
          amount: product.price,
        })
        .select()
        .single()

      if (error) throw new Error(error.message)

      // Record on blockchain
      try {
        await recordPurchaseOnBlockchain(
          user.id,
          product.id,
          product.vendor_id,
          product.price,
          purchase.id
        )
      } catch {
        console.warn('Blockchain unavailable — purchase saved to DB only')
      }

      setSuccessMsg(`Successfully purchased ${product.name}! Check My Purchases for blockchain receipt.`)
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Purchase failed'
      alert(message)
    } finally {
      setPurchasing(null)
    }
  }

  return (
    <DashboardShell role="customer" userName="Customer">
      <div className="p-8">
        <h1 className="text-2xl font-bold text-gray-900 mb-1">Verified Products</h1>
        <p className="text-gray-500 text-sm mb-8">
          Every product below passed compliance checks and is admin-approved on the blockchain
        </p>

        {successMsg && (
          <div className="bg-green-50 border border-green-200 text-green-700 text-sm px-4 py-3 rounded-lg mb-6">
            {successMsg}
          </div>
        )}

        {loading && <p className="text-sm text-gray-500">Loading products...</p>}

        {!loading && products.length === 0 && (
          <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
            <p className="text-gray-400 text-sm">No compliant products available yet.</p>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {products.map((product) => (
            <div key={product.id} className="bg-white rounded-xl border border-gray-200 p-5">
              <div className="flex justify-between items-start mb-3">
                <div>
                  <h3 className="font-semibold text-gray-900">{product.name}</h3>
                  <p className="text-xs text-gray-400 mt-0.5">v{product.version}</p>
                </div>
                <StatusBadge status="compliant" />
              </div>

              {product.description && (
                <p className="text-sm text-gray-500 mb-4 line-clamp-2">{product.description}</p>
              )}

              <div className="space-y-1.5 mb-4">
                <div className="flex justify-between text-xs">
                  <span className="text-gray-500">Vendor</span>
                  <span className="text-gray-700">{product.vendors?.company_name}</span>
                </div>
                {product.blockchain_tx_id && (
                  <div className="flex justify-between text-xs">
                    <span className="text-gray-500">Blockchain verified</span>
                    <span className="font-mono text-green-600">{product.blockchain_tx_id.slice(0, 12)}...</span>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between">
                <span className="text-lg font-bold text-gray-900">
                  {product.price > 0 ? `₹${product.price}` : 'Free'}
                </span>
                <button
                  onClick={() => handleBuy(product)}
                  disabled={purchasing === product.id}
                  className="px-4 py-2 bg-purple-600 text-white rounded-lg text-sm hover:bg-purple-700 transition disabled:opacity-60"
                >
                  {purchasing === product.id ? 'Processing...' : 'Buy Now'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </DashboardShell>
  )
}
