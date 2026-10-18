/** Pure table / tie logic — no database access. */

export type MatchLite = {
  homeTeamId: number | null;
  awayTeamId: number | null;
  homeScore: number | null;
  awayScore: number | null;
  status: "scheduled" | "live" | "final";
  gameweek: number;
};

export type TableRow = {
  teamId: number;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  penalty: number;
  points: number;
  form: ("W" | "D" | "L")[];
  live: boolean;
};

/**
 * League table. Ties on points:
 *  - exactly two teams level -> head-to-head points between them, then total fantasy points (GF)
 *  - three or more level      -> total fantasy points (GF)
 */
export function buildTable(
  teamIds: number[],
  matches: MatchLite[],
  opts: { win: number; draw: number; penalties: Map<number, number>; names: Map<number, string> },
): TableRow[] {
  const rows = new Map<number, TableRow>(
    teamIds.map((id) => [
      id,
      { teamId: id, played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, penalty: opts.penalties.get(id) ?? 0, points: 0, form: [], live: false },
    ]),
  );
  const counted = matches
    .filter((m) => m.status !== "scheduled" && m.homeScore !== null && m.awayScore !== null)
    .filter((m) => rows.has(m.homeTeamId!) && rows.has(m.awayTeamId!))
    .sort((a, b) => a.gameweek - b.gameweek);

  for (const m of counted) {
    const h = rows.get(m.homeTeamId!)!;
    const a = rows.get(m.awayTeamId!)!;
    const hs = m.homeScore!;
    const as = m.awayScore!;
    h.played++; a.played++;
    h.gf += hs; h.ga += as; a.gf += as; a.ga += hs;
    if (m.status === "live") h.live = a.live = true;
    if (hs > as) { h.won++; a.lost++; h.form.push("W"); a.form.push("L"); }
    else if (hs < as) { a.won++; h.lost++; a.form.push("W"); h.form.push("L"); }
    else { h.drawn++; a.drawn++; h.form.push("D"); a.form.push("D"); }
  }
  for (const r of rows.values()) {
    r.points = r.won * opts.win + r.drawn * opts.draw - r.penalty;
    r.form = r.form.slice(-5);
  }

  const h2hPoints = (a: number, b: number) => {
    let pa = 0, pb = 0;
    for (const m of counted) {
      const pair = (m.homeTeamId === a && m.awayTeamId === b) || (m.homeTeamId === b && m.awayTeamId === a);
      if (!pair) continue;
      const aScore = m.homeTeamId === a ? m.homeScore! : m.awayScore!;
      const bScore = m.homeTeamId === a ? m.awayScore! : m.homeScore!;
      if (aScore > bScore) pa += opts.win;
      else if (aScore < bScore) pb += opts.win;
      else { pa += opts.draw; pb += opts.draw; }
    }
    return pa - pb;
  };

  const fallback = (x: TableRow, y: TableRow) =>
    y.gf - x.gf || x.ga - y.ga || (opts.names.get(x.teamId) ?? "").localeCompare(opts.names.get(y.teamId) ?? "");

  const byPoints = [...rows.values()].sort((x, y) => y.points - x.points);
  const result: TableRow[] = [];
  for (let i = 0; i < byPoints.length; ) {
    let j = i;
    while (j < byPoints.length && byPoints[j].points === byPoints[i].points) j++;
    const cluster = byPoints.slice(i, j);
    if (cluster.length === 2) {
      const [x, y] = cluster;
      const d = h2hPoints(x.teamId, y.teamId);
      result.push(...(d > 0 ? [x, y] : d < 0 ? [y, x] : cluster.sort(fallback)));
    } else {
      result.push(...cluster.sort(fallback));
    }
    i = j;
  }
  return result;
}

export type TieOutcome = {
  aggA: number;
  aggB: number;
  decided: boolean;
  winnerId: number | null;
  loserId: number | null;
  live: boolean;
};

/** Aggregate a knockout tie over its legs. Level ties need an admin override. */
export function tieOutcome(
  tie: { teamAId: number | null; teamBId: number | null; winnerOverrideTeamId: number | null },
  legs: MatchLite[],
): TieOutcome {
  let aggA = 0, aggB = 0;
  for (const m of legs) {
    if (m.homeScore === null || m.awayScore === null) continue;
    if (m.homeTeamId === tie.teamAId) { aggA += m.homeScore; aggB += m.awayScore; }
    else { aggA += m.awayScore; aggB += m.homeScore; }
  }
  const allFinal = legs.length > 0 && legs.every((m) => m.status === "final");
  const live = legs.some((m) => m.status === "live");
  let winnerId: number | null = null;
  if (tie.winnerOverrideTeamId) winnerId = tie.winnerOverrideTeamId;
  else if (allFinal && aggA !== aggB) winnerId = aggA > aggB ? tie.teamAId : tie.teamBId;
  const loserId = winnerId === null ? null : winnerId === tie.teamAId ? tie.teamBId : tie.teamAId;
  return { aggA, aggB, decided: winnerId !== null && (allFinal || !!tie.winnerOverrideTeamId), winnerId, loserId, live };
}
