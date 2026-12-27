// SPDX-License-Identifier: Apache-2.0

"use client";

import { toast, Toaster } from "sonner";
import { Spinner } from "@/components/ui/Button";
import { Icon, type IconName } from "@/components/ui/Icon";
import { explain } from "@/lib/explain";
import { useSeated } from "@/lib/useMedia";

/** Something worth saying from the corner of the screen. */
export type Notice = {
  title: string;
  note?: React.ReactNode;
  /** Where to see it for yourself. */
  link?: { label: string; href: string };
  action?: { label: string; run: () => void };
};

type Kind = "success" | "problem" | "info" | "working";

const KINDS: Record<Kind, { icon: IconName | null; color: string; stays: number }> = {
  success: { icon: "check", color: "bg-mint text-ink", stays: 5_000 },
  problem: { icon: "alert", color: "bg-rose text-ink", stays: 9_000 },
  info: { icon: "info", color: "bg-sky text-ink", stays: 6_000 },
  working: { icon: null, color: "text-smoke", stays: Infinity },
};

export type ToastId = string | number;

function show(kind: Kind, notice: Notice, id?: ToastId): ToastId {
  return toast.custom((id) => <Card kind={kind} {...notice} close={() => toast.dismiss(id)} />, { id, duration: KINDS[kind].stays });
}

/** Tell someone what happened. Passing the id of an earlier toast changes that one. */
export const notify = {
  success: (notice: Notice, id?: ToastId) => show("success", notice, id),
  problem: (notice: Notice, id?: ToastId) => show("problem", notice, id),
  info: (notice: Notice, id?: ToastId) => show("info", notice, id),
  /** Stays until it is changed or dismissed. */
  working: (notice: Notice, id?: ToastId) => show("working", notice, id),
  dismiss: (id: ToastId) => void toast.dismiss(id),

  /** Says what is being done, and then in the same toast how it went. */
  async during({ doing, work, failed, retry = false }: Errand): Promise<boolean> {
    const id = show("working", { title: doing });
    try {
      show("success", await work(), id);
      return true;
    } catch (error) {
      const again = () => void notify.during({ doing, work, failed, retry });
      show("problem", { ...explain(error, failed), action: retry ? { label: "Try again", run: again } : undefined }, id);
      return false;
    }
  },
};

type Errand = {
  doing: string;
  /** Resolves to what there is to say when it is done. */
  work: () => Promise<Notice>;
  /** What to call it if it does not work out. */
  failed?: string;
  /** Offer to do it again when it fails. */
  retry?: boolean;
};

function Card({ kind, title, note, link, action, close }: Notice & { kind: Kind; close: () => void }) {
  const { icon, color } = KINDS[kind];
  return (
    <div className="flex w-full items-start gap-3.5 rounded-[20px] bg-slate p-4 pr-3 font-sans text-paper shadow-[0_18px_50px_rgba(0,0,0,0.6)] ring-1 ring-inset ring-white/[0.1]">
      <span key={kind} className={`grid h-7 w-7 shrink-0 animate-pop place-items-center rounded-pill ${color}`}>
        {icon ? <Icon name={icon} className="h-[18px] w-[18px]" /> : <Spinner className="h-[18px] w-[18px]" />}
      </span>
      <div key={title} className="min-w-0 flex-1 animate-appear pt-0.5">
        <p className="text-[15px] font-semibold leading-6">{title}</p>
        {note ? <p className="mt-0.5 break-words text-[14px] leading-[21px] text-pewter">{note}</p> : null}
        {link ? (
          <a href={link.href} target="_blank" rel="noreferrer" className={LINE}>
            {link.label}
          </a>
        ) : null}
        {action ? (
          <button
            type="button"
            className={LINE}
            onClick={() => {
              close();
              action.run();
            }}
          >
            {action.label}
          </button>
        ) : null}
      </div>
      <button type="button" aria-label="Dismiss" onClick={close} className="grid h-7 w-7 shrink-0 place-items-center rounded-pill text-ash transition hover:bg-white/[0.08] hover:text-paper">
        <Icon name="close" className="h-4 w-4" />
      </button>
    </div>
  );
}

const LINE = "mt-2 inline-block text-[14px] font-semibold text-sky underline-offset-4 hover:underline";

/** Where toasts show up: the corner of a wide screen, and the top of a phone,
 *  clear of the tabs and of the thumb. */
export function Toasts() {
  const seated = useSeated();
  return (
    <Toaster
      position={seated ? "bottom-right" : "top-center"}
      offset={24}
      mobileOffset={12}
      gap={10}
      visibleToasts={3}
      style={{ "--width": "380px" } as React.CSSProperties}
      toastOptions={{ unstyled: true, className: "w-full" }}
    />
  );
}
