// SPDX-License-Identifier: Apache-2.0

"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ComponentProps } from "react";

/** A link whose page is fetched when someone is about to press it. A list of
 *  ten that fetches all ten at once is more than a small host will answer. */
export function ReadyLink({ href, ...rest }: Omit<ComponentProps<typeof Link>, "href" | "prefetch"> & { href: string }) {
  const router = useRouter();
  const getReady = () => router.prefetch(href);
  return <Link {...rest} href={href} prefetch={false} onPointerEnter={getReady} onFocus={getReady} />;
}
