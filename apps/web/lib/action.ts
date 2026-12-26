// SPDX-License-Identifier: Apache-2.0

/** What an action reports back to the screen that started it. */
export type ActionResult = {
  ok: boolean;
  message: string;
  /** Set when a rule said no, as opposed to something breaking. */
  refused?: boolean;
  /** Where to see the transactions on the public explorer. */
  links?: Array<{ label: string; href: string }>;
};

/** An action that can say what it is doing while it runs. */
export type Action = (say: (message: string) => void) => Promise<ActionResult>;
