// SPDX-License-Identifier: Apache-2.0

import type { Metadata } from "next";
import { AirtimeScreen } from "@/components/screens/AirtimeScreen";
import { read, type Query } from "@/lib/query";

export const metadata: Metadata = { title: "Airtime" };

/** `?phone=…` fills the form in. */
export default function Page({ searchParams }: { searchParams: Query }) {
  return <AirtimeScreen phone={read(searchParams, "phone")} />;
}
