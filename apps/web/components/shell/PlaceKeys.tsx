// SPDX-License-Identifier: Apache-2.0

"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { useFlows } from "@/components/flows/FlowsProvider";
import { PLACES } from "@/lib/places";

/** Number keys switch screens: 1 to 9 down the list, and 0 for your own
 *  account. Typing in a form, a chord with a modifier, or an open sheet is left alone. */
export function PlaceKeys() {
  const pathname = usePathname();
  const router = useRouter();
  const { isOpen } = useFlows();

  useEffect(() => {
    if (isOpen) return;
    function onKey(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      const href = PLACES.find((place) => place.key === event.key)?.href;
      if (href && href !== pathname) router.push(href);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, pathname, router]);

  return null;
}
