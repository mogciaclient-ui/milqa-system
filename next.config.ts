import type { NextConfig } from "next";
const config: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: process.cwd(),
  serverExternalPackages: ["pdfkit", "@google-cloud/storage"],
  outputFileTracingIncludes: {
    "/api/documents/**": ["./public/fonts/**"],
    // 公式アセスメントシートのひな形（data/sources は本番イメージに含めないので別に置く）
    "/api/assessment/**": ["./templates/**"],
  },
  logging: { incomingRequests: { ignore: [/\/api\/auth\/callback(?:\?|$)/] } },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Cache-Control", value: "no-store" },
          // Keep Origin on same-origin form POSTs; suppress cross-site referrers.
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
        ],
      },
    ];
  },
};
export default config;
