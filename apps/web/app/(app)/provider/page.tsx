// SPDX-License-Identifier: Apache-2.0

import type { Metadata } from "next";
import { ProviderScreen } from "@/components/screens/ProviderScreen";

export const metadata: Metadata = { title: "Provider" };

export default function Page() {
  return <ProviderScreen />;
}
