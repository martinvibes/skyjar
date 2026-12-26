// SPDX-License-Identifier: Apache-2.0

import type { Metadata } from "next";
import { PayScreen } from "@/components/screens/PayScreen";

export const metadata: Metadata = { title: "Pay on Skyjar", robots: { index: false } };

export default function Page({ params }: { params: { id: string } }) {
  return <PayScreen id={params.id} />;
}
