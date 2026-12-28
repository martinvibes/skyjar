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
  /** The demo film. */
  film: "https://youtu.be/1_e03GDDLyQ",
  /** Where Circle gives away the test USDC that this site uses. */
  faucet: "https://faucet.circle.com",
} as const;

/** Skyjar's app at dashboard.privy.io, for signing in with an email. Not a secret: every page that uses it shows it. */
const OUR_PRIVY_APP = "cmy6e8zww00130gl8ffemd5ot";

/** Another copy may set an app of its own, or an empty one. Then the button for it is not there. */
export const PRIVY_APP_ID = (process.env.NEXT_PUBLIC_PRIVY_APP_ID ?? OUR_PRIVY_APP) || null;

/** A file or folder of the repository, on GitHub. */
export function sourceUrl(path: string): string {
  return `${SITE.repo}/${/\.\w+$/.test(path) ? "blob" : "tree"}/main/${path}`;
}
