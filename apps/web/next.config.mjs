/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ["@velocity/db", "@velocity/auth"],
  serverExternalPackages: ["postgres"],
  // @velocity/auth is transpiled, so webpack follows its import of @node-rs/argon2
  // (a native .node addon) into the bundle and chokes on the binary. Force it to
  // stay an external require() on the server.
  webpack: (config, { isServer }) => {
    if (isServer) {
      config.externals.push("@node-rs/argon2");
    }
    return config;
  },
};

export default nextConfig;
