import type { NextConfig } from "next";

const config: NextConfig = {
  // Pembaca tulisan hanya memakai WASM. Paket WebGPU dua kali lebih besar dan belum merata di ponsel.
  turbopack: { resolveAlias: { "onnxruntime-web": "onnxruntime-web/wasm" } },
  async headers() {
    return [
      // Alamatnya memuat versi peta, jadi HP cukup mengunduhnya sekali.
      { source: "/maplibre/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      {
        source: "/(.*)",
        headers: [
          { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(self)" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
        ],
      },
    ];
  },
};

export default config;
