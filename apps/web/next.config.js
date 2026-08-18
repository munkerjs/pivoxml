/** @type {import('next').NextConfig} */
const nextConfig = {
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  transpilePackages: ["@velocity/db", "@velocity/auth"],
  // jsdom (isomorphic-dompurify + scraper) bundle'a gömülürse default-stylesheet.css'i bulamaz → build patlar.
  // Harici bırakınca node_modules'tan normal require edilir.
  serverExternalPackages: ["postgres", "jsdom", "isomorphic-dompurify"],
  experimental: {
    // Arka-plan toplu yayın: 50k ürün seçiminde plan (ürün-başı kategori/marka eşlemesi) + id listesi
    // birkaç MB olabilir → server action gövde sınırı yükseltildi (dahili + kimlik-doğrulamalı uç).
    serverActions: { bodySizeLimit: "16mb" },
  },
  // Güvenlik başlıkları (clickjacking / MIME-sniff / TLS zorlama / referrer). CSP frame-ancestors
  // ile çerçeveleme engellenir; kaynak-yükleme kırılmasın diye tam script-src CSP eklenmedi (nginx katmanında öneri).
  async headers() {
    const base = [
      { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
    ];
    return [
      {
        // Yüklenen dosyalar (yetki belgeleri, görseller) mağaza sitelerinde iframe ile GÖMÜLEBİLMELİ →
        // çerçeveleme engeli YOK. İçerik statik/genel (etkileşimsiz) olduğundan clickjacking riski taşımaz.
        source: "/uploads/:path*",
        headers: base,
      },
      {
        // /uploads dışındaki her yol: çerçeveleme tamamen engellenir (panel clickjacking'e karşı).
        source: "/((?!uploads/).*)",
        headers: [
          ...base,
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        ],
      },
    ];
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
