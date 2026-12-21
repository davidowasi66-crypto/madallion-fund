'use client'

import { PaymentCertificateCard, type PaymentCertificateDetails } from '@/components/payment-certificate-card'

export function DepositCertificateCard({
  deposit,
  memberName = '',
}: {
  deposit: PaymentCertificateDetails | null
  memberName?: string
}) {
  return <PaymentCertificateCard kind="deposit" payment={deposit} memberName={memberName} />
}
