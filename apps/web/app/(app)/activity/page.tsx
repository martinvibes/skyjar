// SPDX-License-Identifier: Apache-2.0

import type { Metadata } from "next";
import { ActivityScreen } from "@/components/screens/ActivityScreen";

export const metadata: Metadata = { title: "Activity" };

export default function Page() {
  return <ActivityScreen />;
}
