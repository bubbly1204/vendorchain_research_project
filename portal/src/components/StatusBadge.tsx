interface StatusBadgeProps {
  status: string
}

const statusConfig: Record<string, { bg: string; text: string; label: string }> = {
  PASS:         { bg: 'bg-green-100', text: 'text-green-700', label: 'PASS' },
  FAIL:         { bg: 'bg-red-100',   text: 'text-red-700',   label: 'FAIL' },
  PENDING:      { bg: 'bg-yellow-100', text: 'text-yellow-700', label: 'Pending' },
  compliant:    { bg: 'bg-green-100', text: 'text-green-700', label: 'Compliant' },
  non_compliant:{ bg: 'bg-red-100',   text: 'text-red-700',   label: 'Non-Compliant' },
  pending:      { bg: 'bg-yellow-100', text: 'text-yellow-700', label: 'Pending' },
  approved:     { bg: 'bg-green-100', text: 'text-green-700', label: 'Approved' },
  rejected:     { bg: 'bg-red-100',   text: 'text-red-700',   label: 'Rejected' },
  low:          { bg: 'bg-green-100', text: 'text-green-700', label: 'Low Risk' },
  medium:       { bg: 'bg-yellow-100', text: 'text-yellow-700', label: 'Medium Risk' },
  high:         { bg: 'bg-red-100',   text: 'text-red-700',   label: 'High Risk' },
}

export default function StatusBadge({ status }: StatusBadgeProps) {
  const config = statusConfig[status] || { bg: 'bg-gray-100', text: 'text-gray-600', label: status }
  return (
    <span className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-medium ${config.bg} ${config.text}`}>
      {config.label}
    </span>
  )
}
