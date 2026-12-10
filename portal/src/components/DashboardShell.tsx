'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase-browser'

interface NavItem {
  label: string
  href: string
  icon: string
}

interface DashboardShellProps {
  children: React.ReactNode
  role: 'vendor' | 'customer' | 'admin'
  userName?: string
}

const navItems: Record<string, NavItem[]> = {
  vendor: [
    { label: 'Dashboard', href: '/vendor/dashboard', icon: '▦' },
    { label: 'My Products', href: '/vendor/products', icon: '📦' },
    { label: 'Upload Product', href: '/vendor/upload', icon: '⬆' },
    { label: 'Submissions', href: '/vendor/submissions', icon: '📋' },
    { label: 'Profile', href: '/vendor/profile', icon: '👤' },
  ],
  customer: [
    { label: 'Dashboard', href: '/customer/dashboard', icon: '▦' },
    { label: 'Browse Products', href: '/customer/products', icon: '🛒' },
    { label: 'My Purchases', href: '/customer/purchases', icon: '📦' },
    { label: 'Profile', href: '/customer/profile', icon: '👤' },
  ],
  admin: [
    { label: 'Dashboard', href: '/admin/dashboard', icon: '▦' },
    { label: 'All Vendors', href: '/admin/vendors', icon: '🏭' },
    { label: 'Submissions', href: '/admin/submissions', icon: '📋' },
    { label: 'Audit Trail', href: '/admin/audit', icon: '🔍' },
    { label: 'Profile', href: '/admin/profile', icon: '👤' },
  ],
}

const roleColors: Record<string, string> = {
  vendor: 'bg-blue-600',
  customer: 'bg-purple-600',
  admin: 'bg-red-600',
}

const GENERIC_NAMES = new Set(['Vendor', 'Customer', 'Admin', 'Loading...', 'User'])

export default function DashboardShell({ children, role, userName }: DashboardShellProps) {
  const pathname = usePathname()
  const router = useRouter()
  const supabase = createClient()
  const [resolvedName, setResolvedName] = useState<string | null>(null)

  useEffect(() => {
    if (userName && !GENERIC_NAMES.has(userName)) {
      setResolvedName(userName)
      return
    }
    let cancelled = false
    async function loadName() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user || cancelled) return
      const { data: profile } = await supabase
        .from('profiles')
        .select('full_name')
        .eq('id', user.id)
        .maybeSingle()
      if (!cancelled) {
        const name = profile?.full_name || (user.user_metadata?.full_name as string | undefined)
        if (name) setResolvedName(name)
      }
    }
    loadName()
    return () => { cancelled = true }
  }, [userName, supabase])

  const displayName =
    userName && !GENERIC_NAMES.has(userName)
      ? userName
      : resolvedName || userName || 'User'

  async function handleLogout() {
    await supabase.auth.signOut()
    router.push('/')
  }

  return (
    <div className="min-h-screen bg-gray-50 flex">

      {/* Sidebar */}
      <aside className="w-56 bg-white border-r border-gray-200 flex flex-col">
        <div className="p-4 border-b border-gray-200">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 bg-green-600 rounded-md flex items-center justify-center">
              <span className="text-white font-bold text-xs">VC</span>
            </div>
            <span className="font-semibold text-gray-900 text-sm">VendorChain</span>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems[role].map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition ${
                pathname === item.href
                  ? 'bg-green-50 text-green-700 font-medium'
                  : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
              }`}
            >
              <span className="text-base">{item.icon}</span>
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="p-3 border-t border-gray-200">
          <Link
            href={`/${role}/profile`}
            className="flex items-center gap-2 px-3 py-2 mb-2 rounded-lg hover:bg-gray-50 transition"
            title="View Profile"
          >
            <div className={`w-7 h-7 ${roleColors[role]} rounded-full flex items-center justify-center`}>
              <span className="text-white text-xs font-bold">
                {(displayName || role)[0].toUpperCase()}
              </span>
            </div>
            <div>
              <p className="text-xs font-medium text-gray-900 truncate w-28">
                {displayName}
              </p>
              <p className="text-xs text-gray-500 capitalize">{role}</p>
            </div>
          </Link>
          <button
            onClick={handleLogout}
            className="w-full text-left px-3 py-2 text-sm text-gray-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition"
          >
            Sign out
          </button>
        </div>
      </aside>

      {/* Main content */}
      <main className="flex-1 overflow-auto">
        {children}
      </main>

    </div>
  )
}
