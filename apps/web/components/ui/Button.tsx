// SPDX-License-Identifier: Apache-2.0

import Link from "next/link";

/** `solid` is the one thing to press. `soft` is anything else. `quiet` is only words. */
export type Look = "solid" | "soft" | "quiet";
type Size = "md" | "sm";

const LOOKS: Record<Look, string> = {
  solid: "bg-paper text-ink hover:bg-smoke",
  soft: "bg-white/[0.08] text-paper hover:bg-white/[0.14]",
  quiet: "text-smoke hover:bg-white/[0.06] hover:text-paper",
};

const SIZES: Record<Size, string> = {
  md: "h-[52px] gap-2.5 px-6 text-[16px]",
  sm: "h-9 gap-2 px-4 text-[14px]",
};

const buttonClass = (look: Look, size: Size, className: string) =>
  `inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap rounded-pill font-semibold transition duration-200 ease-glide active:scale-[0.97] disabled:pointer-events-none disabled:opacity-60 motion-reduce:transform-none ${LOOKS[look]} ${SIZES[size]} ${className}`;

type Common = { look?: Look; size?: Size; className?: string; children: React.ReactNode };

export function Button({
  look = "solid",
  size = "md",
  busy = false,
  className = "",
  children,
  disabled,
  type = "button",
  ...rest
}: Common & { busy?: boolean } & React.ComponentPropsWithoutRef<"button">) {
  return (
    <button type={type} disabled={disabled || busy} aria-busy={busy || undefined} className={buttonClass(look, size, className)} {...rest}>
      {busy ? <Spinner /> : null}
      {children}
    </button>
  );
}

/** Looks like a button, goes somewhere. */
export function ButtonLink({ look = "solid", size = "md", className = "", children, href, onClick }: Common & { href: string; onClick?: () => void }) {
  return (
    <Link href={href} onClick={onClick} className={buttonClass(look, size, className)}>
      {children}
    </Link>
  );
}

export function Spinner({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 16 16" fill="none" className={`shrink-0 animate-spin ${className}`}>
      <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2" />
      <path d="M14.5 8A6.5 6.5 0 0 0 8 1.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
