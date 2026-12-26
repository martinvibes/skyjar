// SPDX-License-Identifier: Apache-2.0

import { clamp, smoothstep } from "@/lib/conductor";

/** The page's chart, expressed as numbers.
 *
 *  The landing page is one payment, start to finish, and this is what that run
 *  looks like: a body travels the orbit from the wallet on the left to the paid
 *  mark on the right. A quarter of the way along it becomes two. The dollars
 *  (white) stay on the route, locked, and settle onto the mark. The Lightning
 *  payment (amber) goes out to the seller and is spent. At settlement the amber
 *  is out and only the outline of where it was remains.
 *
 *  Everything here is unitless so it can be tested without a canvas: angles in
 *  radians, radii in units of the orbit, sizes in units of the base body. */

/** The split. Chapter 1, the band that shows where the money goes, sits at tau
 *  0.25, so the fission is centred on it. */
export const SPLIT_FROM = 0.2;
export const SPLIT_TO = 0.38;

/** Where the Lightning payment starts visibly spending itself, and where the
 *  dollars start converging back onto the mark they settle at. */
export const DECAY_FROM = 0.55;
export const CONVERGE_FROM = 0.7;

export type OrreryModel = {
  /** 0 while the payment is one body, 1 once the two are fully apart. */
  separation: number;
  /** Angle along the orbit. pi at the start (far left), 0 at settlement (the
   *  paid mark, far right), so the run reads left to right over the top. */
  theta: number;
  /** Distance from the orbit centre, in units of the orbit radius. */
  dollarsRadius: number;
  lightningRadius: number;
  /** Body size, in units of the base body radius. */
  dollarsSize: number;
  lightningSize: number;
  /** Ink of the amber body: 1 while the invoice is unpaid, exactly 0 once the
   *  receipt is in. The accent has one job on this page, and this is it going
   *  out. */
  lightningLife: number;
  /** Ink of the mark the dollars are converging on. */
  paidMark: number;
};

export function orreryModel(tau: number, out?: OrreryModel): OrreryModel {
  const t = clamp(tau, 0, 1);
  const separation = smoothstep(SPLIT_FROM, SPLIT_TO, t);
  const converge = smoothstep(CONVERGE_FROM, 1, t);

  // `out` lets a render loop reuse one object instead of allocating a model
  // every frame. Callers that do not care keep the plain pure form.
  const model = out ?? ({} as OrreryModel);
  model.separation = separation;
  model.theta = Math.PI * (1 - t);
  // The dollars ride a little inside the orbit while the two are apart, then
  // come back onto it exactly at settlement: they have to land on the mark,
  // not near it.
  model.dollarsRadius = 1 - 0.07 * separation * (1 - converge);
  // The Lightning payment drifts outward, away from the money that stays.
  model.lightningRadius = 1 + 0.24 * separation;
  // One body becomes two, so the first gives up some of its size.
  model.dollarsSize = 1 - 0.2 * separation;
  model.lightningSize = 0.66 * separation;
  model.lightningLife = 1 - smoothstep(DECAY_FROM, 1, t);
  model.paidMark = smoothstep(0.6, 1, t);
  return model;
}
