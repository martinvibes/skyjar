// SPDX-License-Identifier: Apache-2.0

import type { Metadata } from "next";
import { YouScreen } from "@/components/screens/YouScreen";

export const metadata: Metadata = { title: "You" };

export default function Page() {
  return <YouScreen />;
}
