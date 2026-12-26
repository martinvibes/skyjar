// SPDX-License-Identifier: Apache-2.0

import type { Metadata } from "next";
import { ReceiveScreen } from "@/components/screens/ReceiveScreen";

export const metadata: Metadata = { title: "Receive" };

export default function Page() {
  return <ReceiveScreen />;
}
