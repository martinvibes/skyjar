// SPDX-License-Identifier: Apache-2.0

"use client";

import { useEffect, useRef, useState } from "react";

/**
 * A form whose button always works. Pressing it with something missing says
 * what, under the field, and puts the cursor there. `problems` has what is
 * wrong with each field right now, or null.
 */
export function useForm<Name extends string>(problems: Record<Name, string | null>) {
  const form = useRef<HTMLFormElement>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (attempt > 0) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [attempt]);

  return {
    form,
    /** Goes up with every try that did not pass. Fields shake on it. */
    attempt,
    /** What is wrong with a field, for whoever has tried to send the form. */
    problem: (name: Name) => (attempt > 0 ? problems[name] : null),
    /** What to do when nothing is wrong. */
    submit: (send: () => void) => (event: React.FormEvent) => {
      event.preventDefault();
      if (Object.values(problems).every((problem) => problem === null)) send();
      else setAttempt((count) => count + 1);
    },
  };
}
