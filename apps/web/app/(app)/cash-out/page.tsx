// SPDX-License-Identifier: Apache-2.0

import type { Metadata } from "next";
import { CashOutScreen } from "@/components/screens/CashOutScreen";

export const metadata: Metadata = { title: "Cash out" };

export default function Page() {
  return <CashOutScreen />;
}
