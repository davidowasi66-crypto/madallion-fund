'use client'

import { PaymentCertificateCard, type PaymentCertificateDetails } from '@/components/payment-certificate-card'

export function WithdrawalCertificateCard({
  withdrawal,
  memberName = '',
  onPreview,
}: {
  withdrawal: PaymentCertificateDetails | null
  memberName?: string
  onPreview?: () => void
}) {
  return <PaymentCertificateCard kind="withdrawal" payment={withdrawal} memberName={memberName} onPreview={onPreview} />
}
