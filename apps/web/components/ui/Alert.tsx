// SPDX-License-Identifier: Apache-2.0

import { Icon, type IconName } from "@/components/ui/Icon";

const TONES: Record<"problem" | "info", { icon: IconName; box: string; sign: string }> = {
  problem: { icon: "alert", box: "bg-rose/[0.09] ring-rose/25", sign: "bg-rose text-ink" },
  info: { icon: "info", box: "bg-white/[0.05] ring-white/[0.07]", sign: "bg-white/[0.14] text-paper" },
};

/** Something to know before pressing on. It sits right where it matters. */
export function Alert({ tone = "problem", title, note, children }: { tone?: keyof typeof TONES; title: string; note: React.ReactNode; children?: React.ReactNode }) {
  const { icon, box, sign } = TONES[tone];
  return (
    <div role={tone === "problem" ? "alert" : undefined} className={`flex animate-appear gap-3 rounded-field p-4 text-left ring-1 ring-inset ${box}`}>
      <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-pill ${sign}`}>
        <Icon name={icon} className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold leading-6 text-paper">{title}</p>
        <p className="mt-0.5 text-[14px] leading-[21px] text-smoke">{note}</p>
        {children ? <div className="mt-3">{children}</div> : null}
      </div>
    </div>
  );
}
