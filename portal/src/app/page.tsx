import Link from 'next/link'

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-gray-50">

      {/* Navbar */}
      <nav className="bg-white border-b border-gray-200 px-6 py-4 flex justify-between items-center">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 bg-green-600 rounded-lg flex items-center justify-center">
            <span className="text-white font-bold text-sm">VC</span>
          </div>
          <span className="font-semibold text-gray-900 text-lg">VendorChain</span>
        </div>
        <div className="flex gap-3">
          <Link
            href="/auth/login"
            className="px-4 py-2 text-sm text-gray-600 hover:text-gray-900 border border-gray-300 rounded-lg hover:bg-gray-50 transition"
          >
            Login
          </Link>
          <Link
            href="/auth/register"
            className="px-4 py-2 text-sm text-white bg-green-600 rounded-lg hover:bg-green-700 transition"
          >
            Get Started
          </Link>
        </div>
      </nav>

      {/* Hero */}
      <section className="max-w-4xl mx-auto px-6 py-24 text-center">
        <div className="inline-block bg-green-100 text-green-700 text-sm px-3 py-1 rounded-full mb-6">
          Blockchain-Powered Supply Chain Security
        </div>
        <h1 className="text-5xl font-bold text-gray-900 mb-6 leading-tight">
          Trust Every Vendor.<br />Verify Every Product.
        </h1>
        <p className="text-xl text-gray-500 mb-10 max-w-2xl mx-auto">
          VendorChain automatically scans vendor software, enforces security policies,
          and records every compliance result permanently on the blockchain.
        </p>
        <div className="flex gap-4 justify-center">
          <Link
            href="/auth/register"
            className="px-6 py-3 bg-green-600 text-white rounded-lg hover:bg-green-700 transition font-medium"
          >
            Register as Vendor
          </Link>
          <Link
            href="/auth/register?role=customer"
            className="px-6 py-3 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition font-medium"
          >
            Browse Products
          </Link>
        </div>
      </section>

      {/* How it works */}
      <section className="max-w-5xl mx-auto px-6 pb-24">
        <h2 className="text-2xl font-semibold text-gray-900 text-center mb-12">
          How VendorChain works
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
          {[
            { step: '01', title: 'Vendor Registers', desc: 'Vendor signs up and registers their company on the blockchain.' },
            { step: '02', title: 'Product Uploaded', desc: 'Vendor uploads software — SBOM is auto-generated and signed.' },
            { step: '03', title: 'OPA Policy Check', desc: 'Automated security policies evaluate the SBOM for compliance.' },
            { step: '04', title: 'Blockchain Record', desc: 'Every pass or fail is permanently recorded on Hyperledger Fabric.' },
          ].map((item) => (
            <div key={item.step} className="bg-white rounded-xl border border-gray-200 p-6">
              <div className="text-green-600 font-bold text-lg mb-3">{item.step}</div>
              <h3 className="font-semibold text-gray-900 mb-2">{item.title}</h3>
              <p className="text-sm text-gray-500 leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

    </div>
  )
}
