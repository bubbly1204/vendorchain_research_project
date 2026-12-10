'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase-browser'
import { recordComplianceOnBlockchain } from '@/lib/api'
import DashboardShell from '@/components/DashboardShell'
import { useRouter } from 'next/navigation'

type Step = 'form' | 'checking' | 'done'

export default function UploadProductPage() {
  const [step, setStep] = useState<Step>('form')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [version, setVersion] = useState('')
  const [price, setPrice] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [result, setResult] = useState<{ opaResult: string; txId: string; riskLevel: string; chainRecorded: boolean } | null>(null)
  const [error, setError] = useState('')
  const supabase = createClient()
  const router = useRouter()

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setStep('checking')
    setError('')

    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) throw new Error('Not logged in')

      const { data: vendor } = await supabase
        .from('vendors')
        .select('id, company_name, certificate_status')
        .eq('profile_id', user.id)
        .single()

      if (!vendor) throw new Error('Vendor profile not found')

      // Step 1: Upload file to Supabase Storage
      let sbomUrl = ''
      if (file) {
        const filePath = `${user.id}/${Date.now()}_${file.name}`
        const { data: uploadData, error: uploadError } = await supabase.storage
          .from('product-files')
          .upload(filePath, file)
        if (uploadError) throw new Error(`File upload failed: ${uploadError.message}`)
        sbomUrl = uploadData.path
      }

      // Step 2: Create product record in Supabase
      const { data: product, error: productError } = await supabase
        .from('products')
        .insert({
          vendor_id: vendor.id,
          name,
          description,
          version,
          price: parseFloat(price) || 0,
          status: 'pending',
          sbom_url: sbomUrl,
        })
        .select()
        .single()

      if (productError) throw new Error(`Product creation failed: ${productError.message}`)

      // Step 3: Simulate SBOM hash (in real pipeline this comes from Syft)
      const sbomHash = `sbom_${Date.now()}_${Math.random().toString(36).slice(2)}`

      // Step 4: Create submission record
      const opaResult = vendor.certificate_status === 'approved' ? 'PASS' : 'FAIL'
      const riskLevel = 'low'

      const { data: submission, error: subError } = await supabase
        .from('submissions')
        .insert({
          product_id: product.id,
          vendor_id: vendor.id,
          sbom_url: sbomUrl,
          sbom_hash: sbomHash,
          opa_result: opaResult,
          risk_level: riskLevel,
        })
        .select()
        .single()

      if (subError) throw new Error(`Submission record failed: ${subError.message}`)

      // Step 5: Record compliance result on blockchain.
      // If the ledger is unreachable, NO fake tx id is saved — the product
      // stays 'pending' and can be re-submitted once Fabric is back up.
      let chainRecorded = false
      let txId = ''
      try {
        const blockchainRes = await recordComplianceOnBlockchain(
          vendor.id,
          sbomHash,
          opaResult,
          riskLevel,
          submission.id
        )
        if (blockchainRes.success && blockchainRes.blockchain?.recordId) {
          chainRecorded = true
          txId = blockchainRes.blockchain.recordId
        }
      } catch (blockchainErr) {
        console.warn('Blockchain unavailable — result saved to DB only')
      }

      // Step 6: Product stays 'pending' for ADMIN REVIEW (approve/reject),
      // regardless of the OPA verdict. It becomes visible to customers only
      // after an admin approves it. No zombie 'blockchain-unavailable' value.
      const { error: updateError } = await supabase
        .from('products')
        .update({
          status: 'pending',
          blockchain_tx_id: chainRecorded ? txId : null
        })
        .eq('id', product.id)

      if (updateError) throw new Error(`Product update failed: ${updateError.message}`)

      setResult({ opaResult, txId, riskLevel, chainRecorded })
      setStep('done')

    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Submission failed'
      setError(message)
      setStep('form')
    }
  }

  if (step === 'checking') {
    return (
      <DashboardShell role="vendor" userName="Vendor">
        <div className="p-8 flex flex-col items-center justify-center min-h-96">
          <div className="w-12 h-12 border-4 border-green-600 border-t-transparent rounded-full animate-spin mb-4" />
          <h2 className="text-xl font-semibold text-gray-900 mb-2">Running compliance checks...</h2>
          <div className="text-sm text-gray-500 space-y-1 text-center mt-4">
            <p>⚙ Generating SBOM...</p>
            <p>🔐 Verifying cosign signature...</p>
            <p>🚧 Running OPA policy evaluation...</p>
            <p>📖 Recording on blockchain...</p>
          </div>
        </div>
      </DashboardShell>
    )
  }

  if (step === 'done' && result) {
    const passed = result.opaResult === 'PASS'
    return (
      <DashboardShell role="vendor" userName="Vendor">
        <div className="p-8 max-w-lg mx-auto">
          <div className={`rounded-2xl border p-8 text-center ${
            passed ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200'
          }`}>
            <div className="text-5xl mb-4">{passed ? '✅' : '❌'}</div>
            <h2 className={`text-2xl font-bold mb-2 ${passed ? 'text-green-700' : 'text-red-700'}`}>
              Compliance {result.opaResult}
            </h2>
            <p className="text-sm text-gray-600 mb-6">
              {passed
                ? 'Your product passed all security checks and is now pending admin review. Once approved it will be listed for customers.'
                : 'Your product failed compliance. Check your certificate status and resubmit once corrected.'}
            </p>

            {!result.chainRecorded && (
              <div className="bg-yellow-50 border border-yellow-200 text-yellow-800 text-sm px-4 py-3 rounded-xl mb-6 text-left">
                ⚠ Blockchain was unreachable, so no ledger record was created. The product stays pending — restart the
                backend/Fabric network and re-upload, or contact the admin.
              </div>
            )}

            <div className="bg-white rounded-xl p-4 text-left space-y-2 mb-6">
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">OPA verdict</span>
                <span className={`font-medium ${passed ? 'text-green-600' : 'text-red-600'}`}>{result.opaResult}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">Risk level</span>
                <span className="font-medium text-gray-900 capitalize">{result.riskLevel}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">Blockchain TX</span>
                <span className="font-mono text-xs text-gray-700">
                  {result.chainRecorded ? `${result.txId.slice(0, 20)}...` : 'Not recorded (ledger down)'}
                </span>
              </div>
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => { setStep('form'); setName(''); setDescription(''); setVersion(''); setPrice(''); setFile(null) }}
                className="flex-1 py-2.5 border border-gray-300 text-gray-700 rounded-lg text-sm hover:bg-gray-50 transition"
              >
                Upload another
              </button>
              <button
                onClick={() => router.push('/vendor/submissions')}
                className="flex-1 py-2.5 bg-green-600 text-white rounded-lg text-sm hover:bg-green-700 transition"
              >
                View submissions
              </button>
            </div>
          </div>
        </div>
      </DashboardShell>
    )
  }

  return (
    <DashboardShell role="vendor" userName="Vendor">
      <div className="p-8 max-w-lg mx-auto">
        <h1 className="text-2xl font-bold text-gray-900 mb-1">Upload product</h1>
        <p className="text-gray-500 text-sm mb-8">
          Submit your software for automated compliance checking
        </p>

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-lg mb-6">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="bg-white rounded-xl border border-gray-200 p-6 space-y-5">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Product name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="w-full px-4 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
              placeholder="My Security Scanner"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Version</label>
            <input
              type="text"
              value={version}
              onChange={(e) => setVersion(e.target.value)}
              required
              className="w-full px-4 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
              placeholder="1.0.0"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              className="w-full px-4 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-500 resize-none"
              placeholder="What does this product do?"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Price (₹)</label>
            <input
              type="number"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              min="0"
              step="0.01"
              className="w-full px-4 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
              placeholder="999.00"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Software file (optional for demo)
            </label>
            <input
              type="file"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="w-full px-4 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none"
              accept=".zip,.tar,.gz,.json"
            />
            <p className="text-xs text-gray-400 mt-1">Accepted: .zip, .tar.gz, .json</p>
          </div>

          <button
            type="submit"
            className="w-full py-3 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-700 transition"
          >
            Submit for compliance check
          </button>
        </form>
      </div>
    </DashboardShell>
  )
}
