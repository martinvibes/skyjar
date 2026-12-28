// SPDX-License-Identifier: Apache-2.0

/** The app's signs, drawn in one line weight in a 24×24 box. */
const PATHS = {
  activity: "M4.6 10A7.7 7.7 0 1 1 5 15.2M4.2 5.6V10h4.4M12 8v4.4l2.9 1.7",
  alert: "M12 7.5v6M12 17h.01",
  back: "M14.5 5.5 8 12l6.5 6.5",
  bank: "M4 10 12 5l8 5M6.5 10.5v6M10.2 10.5v6M13.8 10.5v6M17.5 10.5v6M4 19.5h16",
  check: "M5.5 12.5 10 17l8.5-9.5",
  close: "M7 7l10 10M17 7 7 17",
  copy: "M9.5 9.5V7A1.5 1.5 0 0 1 11 5.5h6A1.5 1.5 0 0 1 18.5 7v6a1.5 1.5 0 0 1-1.5 1.5h-2.5M7 9.5h6a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 17v-6A1.5 1.5 0 0 1 7 9.5z",
  in: "M17 7 7 17M15.5 17H7V8.5",
  info: "M12 11v5.5M12 7.5h.01",
  key: "M10.8 13.2 18.5 5.5M16 8l2.5 2.5M8.5 11.5a4 4 0 1 0 0 8 4 4 0 0 0 0-8z",
  leave: "M13.5 5H7a1.5 1.5 0 0 0-1.5 1.5v11A1.5 1.5 0 0 0 7 19h6.5M10.5 12H20M16.5 8.5 20 12l-3.5 3.5",
  link: "M10 14a4 4 0 0 0 6 .4l2.6-2.6a4 4 0 0 0-5.7-5.7L11.6 7.4M14 10a4 4 0 0 0-6-.4l-2.6 2.6a4 4 0 0 0 5.7 5.7l1.3-1.3",
  look: "M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM15.5 15.5 20 20",
  more: "M6 12h.01M12 12h.01M18 12h.01",
  next: "M9.5 5.5 16 12l-6.5 6.5",
  open: "M8 16 17 7M9.5 7H17v7.5",
  out: "M7 17 17 7M8.5 7H17v8.5",
  person: "M12 4.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM5 19.5c1.1-3.3 3.7-5 7-5s5.9 1.7 7 5",
  phone: "M8.5 3.5h7A1.5 1.5 0 0 1 17 5v14a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 19V5a1.5 1.5 0 0 1 1.5-1.5zM11 17.5h2",
  plus: "M12 6v12M6 12h12",
  return: "M8.5 14.5 4.5 10.5l4-4M5 10.5h9a4.5 4.5 0 0 1 0 9h-3",
  shield: "M12 3.5 18.5 6v5.5c0 4.2-2.6 7.1-6.5 9-3.9-1.9-6.5-4.8-6.5-9V6z",
  wallet: "M5.5 7.5h12A1.5 1.5 0 0 1 19 9v8.5a1.5 1.5 0 0 1-1.5 1.5h-12A1.5 1.5 0 0 1 4 17.5V7a2 2 0 0 1 2-2h10.5M15.5 13.25h.01",
} as const;

export type IconName = keyof typeof PATHS;

const DOTS: readonly IconName[] = ["more"];

export function Icon({ name, className = "h-5 w-5" }: { name: IconName; className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={DOTS.includes(name) ? 2.6 : 1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
