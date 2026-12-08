const VERIFIED_STATUS = /paid|completed|matured|success|settled|credited|approved/i
const ACTIVE_INVESTMENT_STATUS = /active|completed|matured/i

const markedVerified = (flag: unknown) => flag === true || flag === 1 || flag === 'true'

/** A certificate is verified only when the ledger says so and the record is in a settled state. */
export function certificateIsVerified(flag: unknown, status: unknown): boolean {
  return markedVerified(flag) && VERIFIED_STATUS.test(String(status ?? '').toLowerCase())
}

/** Investments are live while active, so "active" is a verified state for them (unlike payouts). */
export function investmentCertificateIsVerified(flag: unknown, status: unknown): boolean {
  return markedVerified(flag) && ACTIVE_INVESTMENT_STATUS.test(String(status ?? '').toLowerCase())
}

export function certificateVerificationLabel(verified: boolean): string {
  return verified ? 'Verified by Madallion Fund' : 'Verification pending'
}
