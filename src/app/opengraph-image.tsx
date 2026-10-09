import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const alt = "Syncopals — compare schedules with multiple friends";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default async function Image() {
  const icon = await readFile(join(process.cwd(), "public/icons/icon-512.png"));
  const iconSrc = `data:image/png;base64,${icon.toString("base64")}`;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "72px 80px",
          background: "linear-gradient(145deg, #071f1c 0%, #0d3330 55%, #13403c 100%)",
          color: "#f3f7f6",
          fontFamily: "system-ui, sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 36,
          }}
        >
          <img
            src={iconSrc}
            width={168}
            height={168}
            alt=""
            style={{
              borderRadius: 36,
              border: "1px solid rgba(243, 247, 246, 0.12)",
            }}
          />          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div
              style={{
                fontSize: 84,
                fontWeight: 700,
                letterSpacing: "-0.03em",
                lineHeight: 1,
                color: "#f3f7f6",
              }}
            >
              Syncopals
            </div>
            <div
              style={{
                fontSize: 34,
                fontWeight: 500,
                color: "#9db5b1",
                lineHeight: 1.35,
                maxWidth: 760,
              }}
            >
              Compare schedules with multiple friends at once — find free days
              together and stay in sync with your unit.
            </div>
          </div>
        </div>
        <div
          style={{
            display: "flex",
            marginTop: 56,
            gap: 16,
            alignItems: "center",
          }}
        >
          <div
            style={{
              width: 14,
              height: 14,
              borderRadius: 999,
              background: "#2ec4b6",
            }}
          />
          <div style={{ fontSize: 24, color: "#ffd166", fontWeight: 600 }}>
            Mobile multi-friend schedule compare for hospital teams
          </div>
        </div>
      </div>
    ),
    { ...size },
  );
}
