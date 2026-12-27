// SPDX-License-Identifier: Apache-2.0

"use client";

import { useEffect, useRef, useState } from "react";

/** Grows and shrinks smoothly to fit what is inside, instead of jumping to it. */
export function Resize({ children }: { children: React.ReactNode }) {
  const inside = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number>();

  useEffect(() => {
    const box = inside.current;
    if (!box) return;
    const observer = new ResizeObserver(() => setHeight(box.offsetHeight));
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  // `clip` and not `hidden`: a focused field must not be able to scroll the box.
  return (
    <div className="overflow-clip transition-[height] duration-[380ms] ease-glide motion-reduce:transition-none" style={{ height }}>
      <div ref={inside} className="flow-root">
        {children}
      </div>
    </div>
  );
}
