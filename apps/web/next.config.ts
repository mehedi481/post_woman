import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Cache Components are disabled: almost every screen is per-user and session-bound,
  // so prerendered static shells give little benefit. See ADR-015.
  transpilePackages: ["@post-woman/shared", "@post-woman/database"],
  serverExternalPackages: ["@prisma/adapter-mariadb", "mariadb", "nodemailer"],
  poweredByHeader: false,
  // Self-contained server bundle for Docker (apps/web/.next/standalone).
  output: "standalone",
  outputFileTracingRoot: path.resolve(import.meta.dirname, "../.."),
  turbopack: {
    root: path.resolve(import.meta.dirname, "../.."),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
