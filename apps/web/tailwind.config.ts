// SPDX-License-Identifier: Apache-2.0

import type { Config } from "tailwindcss";

// "Cinematic darkroom" design system: paper type on a near-black stage, with
// colour reserved for meaning. Each signal hue below has one job, and each
// screen of the app has a hue of its own (lib/places.ts).
//
// Two families of shape. The landing page and the docs are set in sharp panels.
// In the app, whatever you act on or whatever floats is round (sheets, fields,
// buttons, toasts), and facts sit on the page itself, between hairlines.
const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      // Wide enough for the list of screens to sit in a column beside them.
      screens: { seated: "1024px" },
      colors: {
        paper: "#FFFFFF",
        ink: "#000000",
        carbon: "#0C0C0E",
        // Raised surfaces on carbon: table heads, inputs, the receipt card.
        coal: "#141417",
        // What floats above the page: sheets, menus, toasts.
        slate: "#121216",
        // Greys, lightest first. Each holds AA contrast on ink at its size.
        smoke: "#C4C4CA",
        pewter: "#A3A3AA",
        ash: "#8E8E96",
        graphite: "#6E6E76",
        // Signals.
        amber: "#FFAC2E", // on its way, or waiting for someone
        mint: "#3DDC97", // paid, done, safe
        rose: "#FF5C72", // stopped, refused, stolen
        sky: "#5AC8FA", // information, and money that came back
        iris: "#A78BFA", // only yours: keys, and checking things yourself
      },
      fontFamily: {
        // Inter everywhere, wired through next/font's CSS variable.
        sans: ["var(--font-inter)", "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      borderRadius: {
        none: "0px",
        field: "16px",
        sheet: "28px",
        pill: "999px",
      },
      transitionTimingFunction: {
        // Fast out of the gate, soft on arrival. For anything that moves because someone pressed something.
        glide: "cubic-bezier(0.22, 1, 0.36, 1)",
      },
      keyframes: {
        // New content taking the place of old.
        appear: { from: { opacity: "0", transform: "translateY(6px)" } },
        pop: { from: { opacity: "0", transform: "scale(0.6)" } },
      },
      animation: {
        appear: "appear 280ms cubic-bezier(0.22, 1, 0.36, 1) backwards",
        pop: "pop 320ms cubic-bezier(0.34, 1.56, 0.64, 1) backwards",
      },
    },
  },
  plugins: [],
};

export default config;
