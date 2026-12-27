// SPDX-License-Identifier: Apache-2.0

import type { Metadata } from "next";
import { VerifyScreen } from "@/components/screens/VerifyScreen";

export const metadata: Metadata = { title: "Check a payment" };

export default function Page() {
  return <VerifyScreen />;
}
