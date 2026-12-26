// SPDX-License-Identifier: Apache-2.0

/** The API writes links and Lightning addresses for this site, wherever a copy of it runs. */
const url = process.env.NEXT_PUBLIC_SITE_URL ?? "https://skyjar.vercy.fun";

export const SITE = {
  name: "Skyjar",
  title: "Skyjar: pay anyone on Lightning, get paid in dollars",
  description:
    "Send Stellar USDC to any Lightning invoice or address, and take Lightning payments as USDC. A contract holds the money until there is proof of payment, so no company in the middle can keep it.",
  url,
  /** What comes after the @ in everyone's Lightning address. */
  host: new URL(url).host,
  repo: "https://github.com/martinvibes/skyjar",
} as const;

/** Signing in with an email needs an app at dashboard.privy.io. Without one, that button is not there. */
export const PRIVY_APP_ID = process.env.NEXT_PUBLIC_PRIVY_APP_ID || null;

/** A file or folder of the repository, on GitHub. */
export function sourceUrl(path: string): string {
  return `${SITE.repo}/${/\.\w+$/.test(path) ? "blob" : "tree"}/main/${path}`;
}
