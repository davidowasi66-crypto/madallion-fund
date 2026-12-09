const nextConfig = {
  env: {
    NEXT_PUBLIC_XANO_BASE_URL:
      process.env.NEXT_PUBLIC_XANO_BASE_URL ?? process.env.XANO_BASE_URL,
    NEXT_PUBLIC_XANO_AUTH_URL:
      process.env.NEXT_PUBLIC_XANO_AUTH_URL ?? process.env.XANO_AUTH_URL,
    NEXT_PUBLIC_XANO_EVENT_LOG_URL:
      process.env.NEXT_PUBLIC_XANO_EVENT_LOG_URL ?? process.env.XANO_EVENT_LOG_URL,
    NEXT_PUBLIC_XANO_LEDGER_URL:
      process.env.NEXT_PUBLIC_XANO_LEDGER_URL ?? process.env.XANO_LEDGER_URL,
    NEXT_PUBLIC_XANO_ADMIN_URL:
      process.env.NEXT_PUBLIC_XANO_ADMIN_URL ?? process.env.XANO_ADMIN_URL,
    NEXT_PUBLIC_XANO_PAYMENT_URL:
      process.env.NEXT_PUBLIC_XANO_PAYMENT_URL ?? process.env.XANO_PAYMENT_URL ?? process.env.XANO_PAYMENTS,
  },
  allowedDevOrigins: [
    'work-1-bwvjjsbljxkanmbo.prod-runtime.all-hands.dev',
    'work-2-bwvjjsbljxkanmbo.prod-runtime.all-hands.dev',
  ],
  typescript: { ignoreBuildErrors: false },
  agentRules: false,
  images: { unoptimized: true },
  experimental: { agentUpgrade: 'security' },
  async redirects() {
    return [{ source: '/create-account', destination: '/register', permanent: true }]
  },
}

export default nextConfig
