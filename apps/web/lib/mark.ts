// SPDX-License-Identifier: Apache-2.0

// The Skyjar mark, in a 64×64 box: a kite, the way Franklin fetched lightning
// out of the sky. The bolt is the gap between its two halves. One half is
// night, the other is dawn: two networks, and what passes between them.
// Shared by the logo, the generated images and the picture of a payment.

export const MARK_BOX = "0 0 64 64";

export const NIGHT = {
  path: "M38.76 4.49Q40.21 3.81 40.89 5.26L41.61 6.82Q41.82 7.27 41.5 7.65L24.38 27.35Q24.06 27.73 24.53 27.9L31.67 30.5Q32.14 30.67 31.87 31.09L18.18 52.49Q17.92 52.91 17.8 52.42L9.83 19.71Q9.45 18.15 10.9 17.48Z",
  from: "#8A7BFF",
  to: "#3D34D6",
};

export const DAWN = {
  path: "M44.14 13.25Q44.42 12.84 44.64 13.3L53.88 33.12Q54.55 34.57 53.27 35.52L20.98 59.24Q19.69 60.19 19.32 58.67L19.07 57.63Q18.95 57.14 19.27 56.76L42.7 28.63Q43.02 28.24 42.55 28.07L35.98 25.68Q35.51 25.51 35.79 25.1Z",
  from: "#FFD071",
  to: "#FF7A5C",
};

/** The gap between the halves, and the line lightning takes through it. */
export const BOLT = {
  path: "M41.82 7.27L44.42 12.84L35.51 25.51L43.02 28.24L18.95 57.14L17.92 52.91L32.14 30.67L24.06 27.73Z",
  line: "M43.12 10.06L29.27 26.86L38 29.18L18.43 55.02",
};

const gradient = ({ from, to }: typeof NIGHT, id: string) =>
  `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="32" y1="4" x2="32" y2="60"><stop stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient>`;

/** The mark as a picture, for the generated images, which can't draw components. */
export const MARK_IMAGE = `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="${MARK_BOX}"><defs>${gradient(NIGHT, "night")}${gradient(DAWN, "dawn")}</defs><path d="${NIGHT.path}" fill="url(#night)"/><path d="${DAWN.path}" fill="url(#dawn)"/></svg>`,
)}`;
