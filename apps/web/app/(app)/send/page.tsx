// SPDX-License-Identifier: Apache-2.0

import type { Metadata } from "next";
import { SendScreen } from "@/components/screens/SendScreen";
import { read, type Query } from "@/lib/query";

export const metadata: Metadata = { title: "Send" };

/** `?to=…&amount=…` fills the form in. `drill=1` has the provider do nothing. */
export default function Page({ searchParams }: { searchParams: Query }) {
  return <SendScreen draft={{ to: read(searchParams, "to"), amount: read(searchParams, "amount"), drill: read(searchParams, "drill") === "1" }} />;
}
