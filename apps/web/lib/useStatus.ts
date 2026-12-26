// SPDX-License-Identifier: Apache-2.0

"use client";

import type { Status } from "@skyjar/sdk";
import { visitor } from "@/lib/skyjar";
import { useLive, type Live } from "@/lib/useLive";

const load = () => visitor.status();

/** What the service can do right now: its provider, its limits, its rate. */
export const useStatus = (): Live<Status> => useLive(load, 30_000);
