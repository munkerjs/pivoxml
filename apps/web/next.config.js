/** @type {import('next').NextConfig} */
const nextConfig = {
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  transpilePackages: ["@velocity/db", "@velocity/auth"],
  serverExternalPackages: ["postgres"],
  experimental: {
    serverActions: { bodySizeLimit: "5mb" },
  },
  webpack: (config) => {
    // Keep the native argon2 addon out of the bundle; require it at runtime.
    config.externals = config.externals || [];
    if (Array.isArray(config.externals)) {
      config.externals.push("@node-rs/argon2");
    }
    return config;
  },
};

module.exports = nextConfig;
