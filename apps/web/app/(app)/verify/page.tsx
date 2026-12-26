// SPDX-License-Identifier: Apache-2.0

import type { Metadata } from "next";
import { VerifyScreen } from "@/components/screens/VerifyScreen";
import { read, type Query } from "@/lib/query";

export const metadata: Metadata = { title: "Check a payment" };

/** `?q=…` looks something up straight away: an invoice, a payment hash or an order number. */
export default function Page({ searchParams }: { searchParams: Query }) {
  const question = read(searchParams, "q");
  return <VerifyScreen key={question} question={question} />;
}
