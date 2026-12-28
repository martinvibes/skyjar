// SPDX-License-Identifier: Apache-2.0

declare module "*.png" {
  import type { StaticImageData } from "next/image";

  const src: StaticImageData;
  export default src;
}

/** The file itself as a data address, not a link to it. See `webpack` in next.config.mjs. */
declare module "*?inline" {
  const src: string;
  export default src;
}
