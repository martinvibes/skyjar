// SPDX-License-Identifier: Apache-2.0

// Docs navigation data. The layout hands it to the sidebar and the pager reads
// DOCS_PAGES, so the two can never disagree.

export type DocsNavItem = { href: string; label: string };
/** `hue` marks the group in the sidebar: a wayfinding colour, not a status. */
export type DocsNavGroup = { label: string; hue: string; items: DocsNavItem[] };

export const DOCS_NAV: DocsNavGroup[] = [
  {
    label: "Start here",
    hue: "#FFC857",
    items: [
      { href: "/docs", label: "What Skyjar is" },
      { href: "/docs/try-it", label: "Try it in five minutes" },
    ],
  },
  {
    label: "How it works",
    hue: "#3DDC97",
    items: [
      { href: "/docs/money-out", label: "Paying on Lightning" },
      { href: "/docs/money-in", label: "Getting paid" },
      { href: "/docs/trust", label: "Who you have to trust" },
    ],
  },
  {
    label: "Build with it",
    hue: "#5AC8FA",
    items: [
      { href: "/docs/sdk", label: "SDK and agents" },
      { href: "/docs/api", label: "HTTP API" },
      { href: "/docs/contract", label: "The contract" },
    ],
  },
  {
    label: "Status",
    hue: "#A78BFA",
    items: [{ href: "/docs/status", label: "Live, simulated, planned" }],
  },
];

export const DOCS_PAGES: DocsNavItem[] = DOCS_NAV.flatMap((g) => g.items);
