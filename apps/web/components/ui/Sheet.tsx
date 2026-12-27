// SPDX-License-Identifier: Apache-2.0

"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/ui/Icon";
import { Resize } from "@/components/ui/Resize";
import styles from "./Sheet.module.css";

/** The id of what lies under a sheet. While one is open, it is out of reach. */
export const PAGE_ID = "page";

const TITLE_ID = "sheet-title";
/** How far down a sheet has to be dragged to let go of it. */
const LET_GO_PX = 100;

/**
 * A window over the page: a card in the middle of a wide screen, a drawer at
 * the bottom of a phone. Not a native <dialog>, because that would cover the
 * toasts, and Privy's own window.
 */
export function Sheet({
  open,
  onClose,
  onClosed,
  children,
}: {
  open: boolean;
  onClose: () => void;
  /** When it has left the screen, so that its content can stay until then. */
  onClosed: () => void;
  children: React.ReactNode;
}) {
  const [there, setThere] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const grip = useGrip(panel, onClose);
  if (open && !there) setThere(true);
  useCovering(open, panel, onClose);

  if (!there) return null;

  function onAnimationEnd(event: React.AnimationEvent) {
    if (open || event.target !== panel.current) return;
    setThere(false);
    onClosed();
  }

  return createPortal(
    <div className={styles.cover} data-open={open} onAnimationEnd={onAnimationEnd}>
      <div className={styles.veil} onClick={onClose} />
      <div ref={panel} role="dialog" aria-modal="true" aria-labelledby={TITLE_ID} tabIndex={-1} className={styles.panel}>
        <div className={styles.grip} {...grip} />
        <button type="button" aria-label="Close" onClick={onClose} className={`${styles.corner} right-4`}>
          <Icon name="close" className="h-[18px] w-[18px]" />
        </button>
        <div className={styles.inside}>
          <Resize>{children}</Resize>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** Keeps the keyboard and the scroll wheel inside, and puts both back after. */
function useCovering(open: boolean, panel: React.RefObject<HTMLDivElement>, onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (!open) return;
    const page = document.getElementById(PAGE_ID);
    const before = document.activeElement;
    // React 18 does not know `inert`.
    page?.setAttribute("inert", "");
    document.documentElement.style.overflow = "hidden";
    if (!panel.current?.contains(document.activeElement)) panel.current?.focus({ preventScroll: true });

    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Pressed in a window on top of this one, such as Privy's, it is meant for that one.
      const { target } = event;
      if (target === document.body || panel.current?.contains(target as Node)) close.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      page?.removeAttribute("inert");
      document.documentElement.style.overflow = "";
      if (before instanceof HTMLElement) before.focus({ preventScroll: true });
    };
  }, [open, panel]);
}

/** Pulls the drawer down with a finger. Far enough, and it closes. */
function useGrip(panel: React.RefObject<HTMLDivElement>, onClose: () => void) {
  const from = useRef<number | null>(null);

  function move(down: number, transition: string) {
    if (!panel.current) return;
    panel.current.style.transition = transition;
    panel.current.style.transform = down > 0 ? `translateY(${down}px)` : "";
  }

  function letGo(event: React.PointerEvent) {
    if (from.current === null) return;
    const down = event.clientY - from.current;
    from.current = null;
    if (down > LET_GO_PX) onClose();
    else move(0, "transform 320ms cubic-bezier(0.22, 1, 0.36, 1)");
  }

  return {
    onPointerDown: (event: React.PointerEvent) => {
      from.current = event.clientY;
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove: (event: React.PointerEvent) => {
      if (from.current !== null) move(event.clientY - from.current, "none");
    },
    onPointerUp: letGo,
    onPointerCancel: letGo,
  };
}

/** The top line of a sheet: what it is, and the way back if there is one. */
export function SheetHead({ title, onBack }: { title: string; onBack?: () => void }) {
  return (
    <header className="grid h-[68px] place-items-center px-16">
      {onBack ? (
        <button type="button" aria-label="Back" onClick={onBack} className={`${styles.corner} left-4`}>
          <Icon name="back" className="h-[18px] w-[18px]" />
        </button>
      ) : null}
      <SheetTitle className="max-w-full truncate text-[17px]">{title}</SheetTitle>
    </header>
  );
}

export function SheetTitle({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <h2 id={TITLE_ID} className={`font-semibold tracking-tight text-paper ${className}`}>
      {children}
    </h2>
  );
}

export function SheetBody({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`px-5 pb-5 sm:px-7 sm:pb-7 ${className}`}>{children}</div>;
}
