// SPDX-License-Identifier: Apache-2.0

import type { Metadata } from "next";
import { AirtimeScreen } from "@/components/screens/AirtimeScreen";

export const metadata: Metadata = { title: "Airtime" };

export default function Page() {
  return <AirtimeScreen />;
}
