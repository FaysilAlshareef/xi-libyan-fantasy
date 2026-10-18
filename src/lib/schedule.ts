/** Circle-method round robin. Returns rounds of [home, away] pairs. */
export function roundRobin(teamIds: number[], legs: number): [number, number][][] {
  const list: (number | null)[] = [...teamIds];
  if (list.length % 2) list.push(null);
  const n = list.length;
  const first: [number, number][][] = [];
  for (let r = 0; r < n - 1; r++) {
    const pairs: [number, number][] = [];
    for (let i = 0; i < n / 2; i++) {
      const a = list[i], b = list[n - 1 - i];
      if (a === null || b === null) continue;
      // alternate home/away so teams don't stay home every week
      pairs.push((r + i) % 2 === 0 ? [a, b] : [b, a]);
    }
    first.push(pairs);
    list.splice(1, 0, list.pop()!);
  }
  const out = [...first];
  for (let l = 1; l < legs; l++) out.push(...first.map((p) => p.map(([h, a]) => (l % 2 ? [a, h] : [h, a]) as [number, number])));
  return out;
}
