// SPDX-License-Identifier: Apache-2.0

import { fileURLToPath } from "node:url";

/** Where the API runs: the public one, unless told otherwise. Read once, when the site is built. */
const API = process.env.SKYJAR_API_URL ?? "https://api-production-fad32692.up.railway.app";

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // The app shows its own progress (the receipt and the route loading state);
  // the dev server's corner spinner only competes with it.
  devIndicators: { buildActivity: false },
  // One folder with everything the server needs. It starts from the repo's
  // root, because the app shares packages/sdk with the API.
  output: "standalone",
  experimental: { outputFileTracingRoot: fileURLToPath(new URL("../..", import.meta.url)) },
  // The SDK is TypeScript source in this repo, not a built package.
  transpilePackages: ["@skyjar/sdk"],
  // The site and the API share one address. Browsers need no CORS, and
  // name@this-site is a working Lightning address.
  rewrites: async () => [
    { source: "/v1/:path*", destination: `${API}/v1/:path*` },
    { source: "/.well-known/lnurlp/:path*", destination: `${API}/.well-known/lnurlp/:path*` },
    { source: "/lnurlp/:path*", destination: `${API}/lnurlp/:path*` },
  ],
  // Privy asks for these two only to fund a Solana wallet and to run inside a
  // Farcaster mini app. Neither is used here, so they resolve to nothing.
  webpack: (config) => {
    config.resolve.alias = { ...config.resolve.alias, "@solana-program/system": false, "@farcaster/mini-app-solana": false };
    return config;
  },
};

export default nextConfig;
