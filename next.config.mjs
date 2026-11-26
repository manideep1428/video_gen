/** @type {import('next').NextConfig} */
const nextConfig = {
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  experimental: {
    optimizePackageImports: ['lucide-react', '@base-ui/react'],
  },
  async rewrites() {
    return [
      {
        source: "/gemini",
        destination: "/",
      },
      {
        source: "/app",
        destination: "/",
      },
      {
        source: "/page",
        destination: "/",
      },
    ];
  },
}

export default nextConfig
