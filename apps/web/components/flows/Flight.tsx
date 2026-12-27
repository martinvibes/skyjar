// SPDX-License-Identifier: Apache-2.0

"use client";

import { useEffect, useId, useState } from "react";
import type { Incoming, Payment } from "@skyjar/sdk";
import { MarkHalf } from "@/components/Logo";
import { Icon, type IconName } from "@/components/ui/Icon";
import { BOLT, DAWN, MARK_BOX, NIGHT } from "@/lib/mark";
import styles from "./Flight.module.css";

/** How much there is of one half of the kite. `filling` takes its time and
 *  stops short: how long a network needs is not ours to say. */
type Fill = "empty" | "filling" | "full" | "leaving";

export type Pose = {
  /** The dollars, on Stellar. */
  night: Fill;
  /** The bitcoin, over Lightning. */
  dawn: Fill;
  /** Something is crossing from one half to the other. */
  spark?: boolean;
  end?: "done" | "returned" | "failed";
};

const READY: Pose = { night: "empty", dawn: "empty" };

const BADGES: Record<NonNullable<Pose["end"]>, { icon: IconName; color: string }> = {
  done: { icon: "check", color: "bg-mint" },
  returned: { icon: "return", color: "bg-sky" },
  failed: { icon: "alert", color: "bg-rose" },
};

/**
 * A payment as the Skyjar mark: a kite in two halves, one for each network.
 * Each half fills when its side of the payment is done, lightning crosses the
 * gap in between, and a kite that is whole takes off.
 */
export function Flight({ pose, children }: { pose: Pose; children?: React.ReactNode }) {
  const id = useId();
  const drawn = useDrawn();
  // The first frame is always empty, so that there is something to fill.
  const { night, dawn, spark = false, end } = drawn ? pose : READY;
  const badge = end && BADGES[end];
  return (
    <div className={styles.sky} data-end={end}>
      <div className={styles.stars} />
      <div className={styles.sunrise} />
      <div className={styles.ring} />
      <div className={`${styles.ring} ${styles.second}`} />
      <div className={styles.kite}>
        <svg viewBox={MARK_BOX} className={styles.ghost}>
          <path d={NIGHT.path} />
          <path d={DAWN.path} />
        </svg>
        <svg viewBox={MARK_BOX} className={styles.half} data-fill={night}>
          <MarkHalf half={NIGHT} id={`${id}night`} />
        </svg>
        <svg viewBox={MARK_BOX} className={styles.half} data-fill={dawn}>
          <MarkHalf half={DAWN} id={`${id}dawn`} />
        </svg>
        <svg viewBox={MARK_BOX} className={styles.lightning} data-on={spark}>
          <path d={BOLT.line} pathLength={100} />
        </svg>
        <svg viewBox={MARK_BOX} className={styles.flash}>
          <path d={BOLT.path} />
        </svg>
        {badge ? (
          <span className={`${styles.badge} ${badge.color}`}>
            <Icon name={badge.icon} className="h-6 w-6" />
          </span>
        ) : null}
      </div>
      {children}
    </div>
  );
}

function useDrawn(): boolean {
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setDrawn(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  return drawn;
}

/** The kite of someone who pays. */
export function poseOfPayment({ state, kind, drill }: Payment): Pose {
  switch (state) {
    case "signing":
    case "submitted":
      return { night: "filling", dawn: "empty" };
    case "locked":
    case "paying":
      return drill ? { night: "full", dawn: "empty" } : { night: "full", dawn: "filling", spark: true };
    case "paid":
    case "settled":
      return { night: "full", dawn: "full", end: "done" };
    case "cancelling":
    case "refunding":
      return { night: drill ? "full" : "leaving", dawn: "empty" };
    case "refunded":
      return drill ? { night: "full", dawn: "full", end: "done" } : { night: "full", dawn: "empty", end: "returned" };
    case "failed":
      return kind === "usdc" ? { ...READY, end: "failed" } : { night: "leaving", dawn: "empty", end: "failed" };
  }
}

/** The kite of someone who is paid. The bitcoin comes first. */
export function poseOfIncoming({ state }: Incoming): Pose {
  switch (state) {
    case "waiting":
      return READY;
    case "held":
      return { dawn: "full", night: "filling", spark: true };
    case "delivered":
    case "settled":
    case "made_good":
      return { dawn: "full", night: "full", end: "done" };
    case "kept":
      return { dawn: "full", night: "empty", end: "failed" };
    case "returning":
      return { dawn: "leaving", night: "empty" };
    case "returned":
    case "expired":
      return { ...READY, end: "returned" };
  }
}
