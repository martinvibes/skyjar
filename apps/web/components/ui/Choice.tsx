// SPDX-License-Identifier: Apache-2.0

"use client";

import { useId } from "react";

/** One of a few, side by side. The thumb glides to whichever is picked. */
export function Choice<Value extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: ReadonlyArray<{ value: Value; text: string }>;
  value: Value;
  onChange: (value: Value) => void;
}) {
  const name = useId();
  const picked = options.findIndex((option) => option.value === value);
  const column = `${100 / options.length}%`;
  return (
    <div role="radiogroup" aria-label={label} className="rounded-pill bg-white/[0.05] p-1 ring-1 ring-inset ring-white/[0.07]">
      <div className="relative flex">
        <span
          aria-hidden
          className="absolute inset-y-0 left-0 rounded-pill bg-white/[0.14] transition-transform duration-300 ease-glide motion-reduce:transition-none"
          style={{ width: column, transform: `translateX(${picked * 100}%)` }}
        />
        {options.map((option) => (
          <label key={option.value} className="relative cursor-pointer text-center" style={{ width: column }}>
            <input
              type="radio"
              name={name}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
              className="peer absolute inset-0 cursor-pointer appearance-none rounded-pill"
            />
            <span className="pointer-events-none relative block py-2.5 text-[15px] font-medium text-ash transition-colors peer-checked:text-paper">
              {option.text}
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}
