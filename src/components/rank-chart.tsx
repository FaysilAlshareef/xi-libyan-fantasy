import { fmtNum, type Locale } from "@/lib/i18n";

/**
 * Global rank after each gameweek, on a log scale with the best rank at the top. Plain SVG, drawn
 * left to right in both languages like the points chart.
 */
export function RankChart({ data, title, locale }: { data: { gw: number; rank: number }[]; title: string; locale: Locale }) {
  const W = 640, H = 200, PX = 44, PY = 18;
  const logs = data.map((d) => Math.log10(d.rank));
  const lo = Math.floor(Math.min(...logs) * 2) / 2, hi = Math.ceil(Math.max(...logs) * 2) / 2 || lo + 0.5;
  const span = Math.max(hi - lo, 0.5);
  const x = (i: number) => PX + (data.length === 1 ? (W - 2 * PX) / 2 : (i * (W - 2 * PX)) / (data.length - 1));
  const y = (r: number) => PY + ((Math.log10(r) - lo) / span) * (H - 2 * PY);
  const ticks: number[] = [];
  // Whole and half decades, rounded to one digit: 1k, 3k, 10k, 30k…
  for (let v = lo; v <= lo + span + 1e-9; v += 0.5) {
    const raw = 10 ** v, mag = 10 ** Math.floor(Math.log10(raw));
    ticks.push(Math.round(raw / mag) * mag);
  }
  const path = data.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d.rank).toFixed(1)}`).join(" ");
  const short = (n: number) => (n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));
  return (
    <figure className="card p-3">
      <figcaption className="mb-2 text-sm font-semibold">{title}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" style={{ direction: "ltr" }} role="img" aria-label={title}>
        {ticks.map((tk) => (
          <g key={tk}>
            <line x1={PX} x2={W - PX / 2} y1={y(tk)} y2={y(tk)} stroke="rgba(56,160,255,0.15)" />
            <text x={PX - 6} y={y(tk) + 4} textAnchor="end" fontSize="11" fill="var(--muted)">{short(tk)}</text>
          </g>
        ))}
        <path d={`${path} L${x(data.length - 1)},${H - PY} L${x(0)},${H - PY} Z`} fill="rgba(41,182,255,0.08)" />
        <path d={path} fill="none" stroke="var(--neon)" strokeWidth="2.5" strokeLinejoin="round" style={{ filter: "drop-shadow(0 0 4px rgba(41,182,255,0.6))" }} />
        {data.map((d, i) => (
          <g key={d.gw}>
            <circle cx={x(i)} cy={y(d.rank)} r="3.5" fill="#061330" stroke="var(--neon)" strokeWidth="2">
              <title>{`${locale === "ar" ? "ج" : "GW"}${d.gw}: ${fmtNum(locale, d.rank)}`}</title>
            </circle>
            <text x={x(i)} y={H - 2} textAnchor="middle" fontSize="10" fill="var(--muted)">{d.gw}</text>
          </g>
        ))}
      </svg>
    </figure>
  );
}
