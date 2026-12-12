import { ImageResponse } from "next/og";

/** The app icon: the X and the neon arch of the brand mark on our navy, centred so it survives a round mask. */
export function appIcon(size: number) {
  const s = (n: number) => Math.round(n * size);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "linear-gradient(160deg, #0c2b4d, #040a18)" }}>
        <div style={{ display: "flex", alignItems: "flex-end", gap: s(0.03) }}>
          <div style={{ display: "flex", fontSize: s(0.46), fontWeight: 800, color: "#eef2f7", lineHeight: 1 }}>X</div>
          <div style={{ display: "flex", width: s(0.2), height: s(0.38), marginBottom: s(0.04), border: `${s(0.028)}px solid #29b6ff`, borderBottom: "none", borderRadius: `${s(0.1)}px ${s(0.1)}px 0 0`, background: "rgba(41,182,255,0.18)" }} />
        </div>
      </div>
    ),
    { width: size, height: size },
  );
}
