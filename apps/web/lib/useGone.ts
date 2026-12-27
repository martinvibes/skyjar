// SPDX-License-Identifier: Apache-2.0

"use client";

import { useEffect, useRef } from "react";

/** Turns true once the component has left the screen, for work that outlives it. */
export function useGone(): React.MutableRefObject<boolean> {
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);
  return gone;
}
