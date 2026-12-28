// SPDX-License-Identifier: Apache-2.0

import { fileURLToPath } from "node:url";

const PUBLIC_API = "https://api-production-fad32692.up.railway.app";
/** Where the API runs: the public one, unless told otherwise. Read once, when the site is built. */
const { SKYJAR_API_URL: PRIVATE_API } = process.env;
const API = PRIVATE_API ?? PUBLIC_API;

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
  // Browsers go straight to the public API. That is one hop less, and the API
  // sees each visitor's own address, which its limits need. A private API is
  // reached through this site instead.
  env: { NEXT_PUBLIC_SKYJAR_API_URL: PRIVATE_API ? "" : PUBLIC_API },
  // The API answers at this site's address too, because name@this-site has to
  // be a working Lightning address.
  rewrites: async () => [
    { source: "/v1/:path*", destination: `${API}/v1/:path*` },
    { source: "/.well-known/lnurlp/:path*", destination: `${API}/.well-known/lnurlp/:path*` },
    { source: "/lnurlp/:path*", destination: `${API}/lnurlp/:path*` },
  ],
  webpack: (config) => {
    // Privy asks for these two only to fund a Solana wallet and to run inside a
    // Farcaster mini app. Neither is used here, so they resolve to nothing.
    config.resolve.alias = { ...config.resolve.alias, "@solana-program/system": false, "@farcaster/mini-app-solana": false };
    // "mtn.png?inline" is the picture itself and not a link to it. Logos and
    // flags are a few KB each, and this way they never pop in after the words.
    config.module.rules.find((rule) => rule.loader === "next-image-loader").resourceQuery.not.push(/inline/);
    config.module.rules.push({ resourceQuery: /inline/, type: "asset", parser: { dataUrlCondition: { maxSize: 16 * 1024 } } });
    return config;
  },
};

export default nextConfig;
