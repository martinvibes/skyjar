// SPDX-License-Identifier: Apache-2.0

import { ImageResponse } from "next/og";
import { MARK_IMAGE } from "@/lib/mark";

export const alt = "Skyjar: pay anyone on Lightning, get paid in dollars";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          display: "flex",
          width: "100%",
          height: "100%",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 64px 0 88px",
          background: "#000000",
          color: "#FFFFFF",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
          <span style={{ fontSize: 124, fontWeight: 600, letterSpacing: -5 }}>skyjar</span>
          <span style={{ display: "flex", flexDirection: "column", fontSize: 46, lineHeight: 1.3, letterSpacing: -1, color: "#C4C4CA" }}>
            <span>Pay anyone on Lightning.</span>
            <span>Get paid in dollars.</span>
          </span>
        </div>
        <img src={MARK_IMAGE} width={500} height={500} alt="" />
      </div>
    ),
    size,
  );
}
