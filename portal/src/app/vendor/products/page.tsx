'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase-browser'
import DashboardShell from '@/components/DashboardShell'
import StatusBadge from '@/components/StatusBadge'
import Link from 'next/link'

export default function VendorProductsPage() {
  const [products, setProducts] = useState<any[]>([])
  const [vendor, setVendor] = useState<any | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const supabase = createClient()

  useEffect(() => {
    let cancelled = false

    async function load() {
      try {
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) {
          if (!cancelled) setError('Not logged in — please sign in to view your products')
          return
        }

        const { data: vendor, error: vendorError } = await supabase
          .from('vendors')
          .select('id, company_name, certificate_status')
          .eq('profile_id', user.id)
          .single()
        if (vendorError) throw new Error(`Vendor profile lookup failed: ${vendorError.message}`)
        if (!vendor) throw new Error('Vendor profile not found — please register as a vendor first')

        const { data, error: productsError } = await supabase
          .from('products')
          .select('*')
          .eq('vendor_id', vendor.id)
          .order('created_at', { ascending: false })
        if (productsError) throw new Error(`Products query failed: ${productsError.message}`)

        if (!cancelled) {
          setVendor(vendor)
          setProducts(data || [])
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load products')
          setProducts([])
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()

    return () => { cancelled = true }
  }, [])

  return (
    <DashboardShell role="vendor" userName="Vendor">
      <div className="p-8">
        <div className="flex justify-between items-center mb-8">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">My Products</h1>
            <p className="text-gray-500 text-sm mt-1">All your submitted products</p>
            {vendor && (
              <div className="mt-2">
                <StatusBadge status={vendor.certificate_status || 'pending'} />
              </div>
            )}
          </div>
          <Link
            href="/vendor/upload"
            className="px-4 py-2 bg-green-600 text-white rounded-lg text-sm hover:bg-green-700 transition"
          >
            Upload new
          </Link>
        </div>

        {loading && <p className="text-sm text-gray-500">Loading...</p>}

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-lg mb-6">
            {error}
          </div>
        )}

        {!loading && !error && products.length === 0 && (
          <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
            <p className="text-gray-400 text-sm">No products yet.</p>
            <Link
              href="/vendor/upload"
              className="inline-block mt-4 px-4 py-2 bg-green-600 text-white text-sm rounded-lg hover:bg-green-700 transition"
            >
              Upload first product
            </Link>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {products.map((product) => (
            <div key={product.id} className="bg-white rounded-xl border border-gray-200 p-5">
              <div className="flex justify-between items-start mb-3">
                <div>
                  <h3 className="font-semibold text-gray-900">{product.name}</h3>
                  <p className="text-xs text-gray-400">v{product.version}</p>
                </div>
                <StatusBadge status={product.status} />
              </div>
              {product.description && (
                <p className="text-sm text-gray-500 mb-3 line-clamp-2">{product.description}</p>
              )}
              <div className="flex justify-between items-center text-sm">
                <span className="font-bold text-gray-900">
                  {product.price > 0 ? `₹${product.price}` : 'Free'}
                </span>
                <span className="text-xs text-gray-400">
                  {new Date(product.created_at).toLocaleDateString()}
                </span>
              </div>
              {product.blockchain_tx_id && (
                <p className="text-xs text-green-600 font-mono mt-2">
                  TX: {product.blockchain_tx_id.slice(0, 20)}...
                </p>
              )}
            </div>
          ))}
        </div>
      </div>
    </DashboardShell>
  )
}