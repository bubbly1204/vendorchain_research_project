'use client'

import { useState, Suspense } from 'react'
import { createClient } from '@/lib/supabase-browser'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { registerVendorOnBlockchain } from '@/lib/api'

function RegisterForm() {
  const searchParams = useSearchParams()
  const defaultRole = searchParams.get('role') || 'vendor'

  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState<'vendor' | 'customer'>(defaultRole as 'vendor' | 'customer')
  const [companyName, setCompanyName] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const router = useRouter()
  const supabase = createClient()

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')

    try {
      // Step 1: Create the auth account
      const { data, error: signUpError } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { full_name: fullName, role }
        }
      })

      if (signUpError) throw new Error(signUpError.message)
      if (!data.user) throw new Error('Registration failed — please try again')

      if (role === 'vendor' && companyName) {
        // Step 2: Upsert the profiles row (trigger already created it on signUp) with role hardcoded to vendor
        const { error: profileError } = await supabase
          .from('profiles')
          .upsert({
            id: data.user.id,
            role: 'vendor',
            full_name: fullName
          })

        if (profileError) throw new Error(`Profile record failed: ${profileError.message}`)

        // Step 3: Insert the vendors metadata row (FK child) referencing the profile
        const { data: vendor, error: vendorError } = await supabase
          .from('vendors')
          .insert({
            profile_id: data.user.id,
            company_name: companyName,
            company_email: email,
            certificate_status: 'pending'
          })
          .select()
          .single()

        if (vendorError) throw new Error(`Vendor record failed: ${vendorError.message}`)

        // Step 4: Register on blockchain last so chain records and admin certify
        // lookups line up (best effort — don't block registration if backend is down)
        try {
          await registerVendorOnBlockchain(
            vendor.id,
            fullName,
            companyName,
            data.user.id
          )
        } catch (blockchainErr) {
          console.warn('Blockchain registration skipped (is the backend running?):', blockchainErr)
        }
      }

      router.push(role === 'vendor' ? '/vendor/dashboard' : '/customer/dashboard')

    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Registration failed'
      setError(message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center">
      <div className="bg-white rounded-2xl border border-gray-200 p-8 w-full max-w-md">

        <div className="flex items-center gap-2 mb-8">
          <div className="w-8 h-8 bg-green-600 rounded-lg flex items-center justify-center">
            <span className="text-white font-bold text-sm">VC</span>
          </div>
          <span className="font-semibold text-gray-900">VendorChain</span>
        </div>

        <h1 className="text-2xl font-bold text-gray-900 mb-2">Create account</h1>
        <p className="text-gray-500 mb-6 text-sm">Join VendorChain as a vendor or customer</p>

        {/* Role selector */}
        <div className="grid grid-cols-2 gap-3 mb-6">
          {(['vendor', 'customer'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRole(r)}
              className={`py-3 rounded-lg border text-sm font-medium transition capitalize ${
                role === r
                  ? 'border-green-600 bg-green-50 text-green-700'
                  : 'border-gray-200 text-gray-600 hover:bg-gray-50'
              }`}
            >
              {r === 'vendor' ? '🏭 Vendor' : '🛒 Customer'}
            </button>
          ))}
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-lg mb-4">
            {error}
          </div>
        )}

        <form onSubmit={handleRegister} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Full name</label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
              className="w-full px-4 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
              placeholder="John Doe"
            />
          </div>

          {role === 'vendor' && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Company name</label>
              <input
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                required={role === 'vendor'}
                className="w-full px-4 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
                placeholder="Acme Corp Pvt Ltd"
              />
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="w-full px-4 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
              placeholder="you@example.com"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
              className="w-full px-4 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
              placeholder="At least 6 characters"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-700 transition disabled:opacity-60"
          >
            {loading ? 'Creating account...' : 'Create account'}
          </button>
        </form>

        <p className="text-sm text-gray-500 text-center mt-6">
          Already have an account?{' '}
          <Link href="/auth/login" className="text-green-600 hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  )
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-gray-50 flex items-center justify-center">Loading...</div>}>
      <RegisterForm />
    </Suspense>
  )
}
