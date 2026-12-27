// SPDX-License-Identifier: Apache-2.0

/**
 * Next puts the server in `.next/standalone` but leaves the scripts, styles and pictures
 * out, expecting a CDN to serve them. Here the same server does.
 */
import { cpSync } from "node:fs";

cpSync(".next/static", ".next/standalone/apps/web/.next/static", { recursive: true });
cpSync("public", ".next/standalone/apps/web/public", { recursive: true });
