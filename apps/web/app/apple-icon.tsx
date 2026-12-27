// SPDX-License-Identifier: Apache-2.0

import { ImageResponse } from "next/og";
import { MARK_IMAGE } from "@/lib/mark";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", alignItems: "center", justifyContent: "center", background: "#000000" }}>
        <img src={MARK_IMAGE} width={132} height={132} alt="" />
      </div>
    ),
    size,
  );
}
