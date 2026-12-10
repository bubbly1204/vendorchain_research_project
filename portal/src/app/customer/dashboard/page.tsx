'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase-browser'
import DashboardShell from '@/components/DashboardShell'
import Link from 'next/link'

export default function CustomerDashboard() {
  const [userName, setUserName] = useState('Customer')
  const [stats, setStats] = useState({ totalProducts: 0, myPurchases: 0 })
  const [recentPurchases, setRecentPurchases] = useState<any[]>([])
  const supabase = createClient()

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) return

        const { data: profile } = await supabase
          .from('profiles')
          .select('full_name')
          .eq('id', user.id)
          .single()
        if (!cancelled) setUserName(profile?.full_name || 'Customer')

        const { count: productCount } = await supabase
          .from('products')
          .select('*', { count: 'exact', head: true })
          .in('status', ['approved', 'compliant'])

        const { data: purchases } = await supabase
          .from('purchases')
          .select('*, products(name, version)')
          .eq('customer_id', user.id)
          .order('created_at', { ascending: false })
          .limit(5)

        if (!cancelled) {
          setStats({ totalProducts: productCount || 0, myPurchases: purchases?.length || 0 })
          setRecentPurchases(purchases || [])
        }
      } catch {
        // non-blocking — keep defaults
      }
    }
    load()
    return () => { cancelled = true }
  }, [])

  return (
    <DashboardShell role="customer" userName={userName}>
      <div className="p-8">
        <h1 className="text-2xl font-bold text-gray-900 mb-1">
          Hello, {userName.split(' ')[0]} 👋
        </h1>
        <p className="text-gray-500 text-sm mb-8">Browse blockchain-verified products</p>

        <div className="grid grid-cols-2 gap-4 mb-8">
          <div className="bg-white rounded-xl border border-gray-200 p-5">
            <p className="text-xs text-gray-500 mb-1">Verified Products</p>
            <p className="text-3xl font-bold text-purple-600">{stats.totalProducts}</p>
          </div>
          <div className="bg-white rounded-xl border border-gray-200 p-5">
            <p className="text-xs text-gray-500 mb-1">My Purchases</p>
            <p className="text-3xl font-bold text-gray-900">{stats.myPurchases}</p>
          </div>
        </div>

        <Link
          href="/customer/products"
          className="block bg-purple-600 text-white rounded-xl p-6 hover:bg-purple-700 transition mb-6"
        >
          <p className="text-2xl mb-2">🛒</p>
          <p className="font-semibold">Browse Verified Products</p>
          <p className="text-sm text-purple-100 mt-1">
            All products are blockchain-verified and compliance-checked
          </p>
        </Link>

        {recentPurchases.length > 0 && (
          <div className="bg-white rounded-xl border border-gray-200">
            <div className="px-6 py-4 border-b border-gray-200">
              <h2 className="font-semibold text-gray-900">Recent purchases</h2>
            </div>
            <div className="divide-y divide-gray-100">
              {recentPurchases.map((p) => (
                <div key={p.id} className="px-6 py-4 flex justify-between items-center">
                  <div>
                    <p className="text-sm font-medium text-gray-900">
                      {p.products?.name} v{p.products?.version}
                    </p>
                    <p className="text-xs text-gray-400">{new Date(p.created_at).toLocaleDateString()}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-medium text-gray-900">₹{p.amount}</p>
                    {p.blockchain_tx_id && (
                      <p className="text-xs text-green-600 font-mono">{p.blockchain_tx_id.slice(0, 12)}...</p>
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
