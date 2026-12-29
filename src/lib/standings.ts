/** Pure table / tie logic — no database access. */

export type MatchLite = {
  homeTeamId: number | null;
  awayTeamId: number | null;
  homeScore: number | null;
  awayScore: number | null;
  status: "scheduled" | "live" | "final";
  gameweek: number;
  forfeit: Forfeit;
};

/** Side that loses by rule whatever the score. */
export type Forfeit = "home" | "away" | "both" | null;
type Scored = Pick<MatchLite, "homeTeamId" | "awayTeamId" | "homeScore" | "awayScore" | "forfeit">;

/** A team's result, or null while there is no score. A side that broke the rules loses whatever the score. */
export function matchResult(m: Scored, teamId: number): "W" | "D" | "L" | null {
  if (m.homeScore === null || m.awayScore === null) return null;
  const home = m.homeTeamId === teamId;
  if (m.forfeit) return m.forfeit === "both" || m.forfeit === (home ? "home" : "away") ? "L" : "W";
  const diff = home ? m.homeScore - m.awayScore : m.awayScore - m.homeScore;
  return diff > 0 ? "W" : diff < 0 ? "L" : "D";
}

/** The winner's id, null for a draw (or both losing by rule), undefined while there is no score. */
export function matchWinner(m: Scored): number | null | undefined {
  if (m.homeScore === null || m.awayScore === null) return undefined;
  if (matchResult(m, m.homeTeamId!) === "W") return m.homeTeamId;
  return matchResult(m, m.awayTeamId!) === "W" ? m.awayTeamId : null;
}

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
 * Teams in `last` (removed during the season) keep their results but rank below everyone.
 */
export function buildTable(
  teamIds: number[],
  matches: MatchLite[],
  opts: { win: number; draw: number; penalties: Map<number, number>; names: Map<number, string>; last?: Set<number> },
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
    for (const r of [h, a]) {
      const res = matchResult(m, r.teamId)!;
      if (res === "W") r.won++; else if (res === "L") r.lost++; else r.drawn++;
      r.form.push(res);
    }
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
      const worth = { W: opts.win, D: opts.draw, L: 0 };
      pa += worth[matchResult(m, a)!];
      pb += worth[matchResult(m, b)!];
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
  const last = opts.last;
  return last?.size ? [...result.filter((r) => !last.has(r.teamId)), ...result.filter((r) => last.has(r.teamId))] : result;
}

export type TieOutcome = {
  aggA: number;
  aggB: number;
  decided: boolean;
  winnerId: number | null;
  loserId: number | null;
  live: boolean;
};

/**
 * Aggregate a knockout tie over its legs. Level ties need an admin override, and so does a tie both
 * sides lose by rule. If one side does, the other goes through at once, without waiting for a second leg.
 */
export function tieOutcome(
  tie: { teamAId: number | null; teamBId: number | null; winnerOverrideTeamId: number | null },
  legs: MatchLite[],
): TieOutcome {
  let aggA = 0, aggB = 0;
  let ruleA = false, ruleB = false;
  for (const m of legs) {
    const homeIsA = m.homeTeamId === tie.teamAId;
    if (m.forfeit === "both" || m.forfeit === (homeIsA ? "home" : "away")) ruleA = true;
    if (m.forfeit === "both" || m.forfeit === (homeIsA ? "away" : "home")) ruleB = true;
    if (m.homeScore === null || m.awayScore === null) continue;
    if (homeIsA) { aggA += m.homeScore; aggB += m.awayScore; }
    else { aggA += m.awayScore; aggB += m.homeScore; }
  }
  const allFinal = legs.length > 0 && legs.every((m) => m.status === "final");
  const live = legs.some((m) => m.status === "live");
  let winnerId: number | null = null;
  if (tie.winnerOverrideTeamId) winnerId = tie.winnerOverrideTeamId;
  else if (ruleA || ruleB) winnerId = ruleA && ruleB ? null : ruleA ? tie.teamBId : tie.teamAId;
  else if (allFinal && aggA !== aggB) winnerId = aggA > aggB ? tie.teamAId : tie.teamBId;
  const loserId = winnerId === null ? null : winnerId === tie.teamAId ? tie.teamBId : tie.teamAId;
  return { aggA, aggB, decided: winnerId !== null, winnerId, loserId, live };
}
