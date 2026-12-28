// SPDX-License-Identifier: Apache-2.0

import Image from "next/image";

type PictureProps = {
  /** From an import that ends in `?inline`, so the picture is there as soon as the words next to it. */
  src: string;
  /** Only when what it shows is not written next to it. */
  alt?: string;
  className: string;
};

/** A small logo, flag or coin. */
export function Picture({ src, alt = "", className }: PictureProps) {
  return <Image src={src} alt={alt} title={alt || undefined} width={96} height={96} className={`shrink-0 ${className}`} />;
}
