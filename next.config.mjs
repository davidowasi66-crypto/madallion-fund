const nextConfig = {
  // Agent Canvas preview hosts rotate per session.
  allowedDevOrigins: ['*.prod-runtime.all-hands.dev'],
  typescript: { ignoreBuildErrors: false },
  agentRules: false,
  images: { unoptimized: true },
  experimental: { agentUpgrade: 'security' },
  async redirects() {
    return [{ source: '/create-account', destination: '/register', permanent: true }]
  },
}

export default nextConfig
