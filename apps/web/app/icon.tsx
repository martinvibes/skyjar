// SPDX-License-Identifier: Apache-2.0

import { ImageResponse } from "next/og";
import { MARK_IMAGE } from "@/lib/mark";

export const size = { width: 64, height: 64 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%" }}>
        <img src={MARK_IMAGE} width={64} height={64} alt="" />
      </div>
    ),
    size,
  );
}
