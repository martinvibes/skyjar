// SPDX-License-Identifier: Apache-2.0

/** A round picture for an account: colours from its address, a letter from its name. */
export function Avatar({ address, name, className = "h-9 w-9 text-[14px]" }: { address: string; name: string; className?: string }) {
  const turn = [...address].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 360, 7);
  return (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center rounded-pill font-semibold uppercase text-ink ${className}`}
      style={{ background: `linear-gradient(150deg, hsl(${turn} 78% 76%), hsl(${(turn + 50) % 360} 72% 58%))` }}
    >
      {name.charAt(0)}
    </span>
  );
}
