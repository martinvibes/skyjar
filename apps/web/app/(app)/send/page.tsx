// SPDX-License-Identifier: Apache-2.0

import type { Metadata } from "next";
import { SendScreen } from "@/components/screens/SendScreen";

export const metadata: Metadata = { title: "Send" };

export default function Page() {
  return <SendScreen />;
}
