import { C, active, alive } from "../core/battle.js";
import { TOURNAMENT } from "../data/tournament.js";
import { responsePrior } from "./common.js";
import { lineupError } from "../core/rules.js";

export const tournamentLabel = (a) =>
  a.swap != null
    ? "swap"
    : a.items.slice().sort().join("+") +
      (a.skill == null ? "" : ":" + a.skill);

export function tournamentFeatures(g, s) {
  let p = g.p[s],
    q = g.p[1 - s],
    a = active(p),
    b = active(q);
  return {
    cid: a.id,
    hp: a.hp,
    enemyCid: b.id,
    enemyHp: b.hp,
    used: p.used,
    enemyUsed: q.used,
    alive: alive(p),
    enemyAlive: alive(q),
    first: g.first === s,
    tele: p.tele,
    enemyTele: q.tele,
    kai: p.kai,
    enemyKai: q.kai,
  };
}

export function featureDistance(a, b) {
  let c = C(a.cid),
    d = C(a.enemyCid),
    e = C(b.cid),
    f = C(b.enemyCid);
  let diff = (x, y) => Math.abs(x - y);
  return (
    3 * diff(a.hp / c.hp, b.hp / e.hp) +
    3 * diff(a.enemyHp / d.hp, b.enemyHp / f.hp) +
    1.8 *
      diff(
        Math.min(2, a.hp / d.skills[2].damage),
        Math.min(2, b.hp / f.skills[2].damage),
      ) +
    1.8 *
      diff(
        Math.min(2, a.enemyHp / c.skills[2].damage),
        Math.min(2, b.enemyHp / e.skills[2].damage),
      ) +
    0.55 * diff(a.used, b.used) +
    0.4 * diff(a.enemyUsed, b.enemyUsed) +
    0.45 * diff(a.alive, b.alive) +
    0.4 * diff(a.enemyAlive, b.enemyAlive) +
    (a.first === b.first ? 0 : 1.1) +
    (a.enemyTele === b.enemyTele ? 0 : 1.3) +
    (a.tele === b.tele ? 0 : 0.6) +
    (a.kai === b.kai ? 0 : 0.5) +
    (Boolean(a.enemyKai) === Boolean(b.enemyKai) ? 0 : 0.65)
  );
}

export function tournamentCounts(
  f,
  records = TOURNAMENT.records,
  elite = false,
) {
  let near = records
      .map((r) => ({ r, d: featureDistance(f, r) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 48),
    counts = {};
  for (let { r, d } of near) {
    let stage =
      { group: 1, quarterfinal: 1.3, semifinal: 1.55, final: 1.75 }[
        r.stage
      ] || 1;
    let w =
      Math.exp(-d / 1.45) *
      stage *
      (r.quality === "prefix" ? 0.75 : 1) *
      (r.win ? 1.25 : 1);
    if (elite) w *= r.win ? 1.35 : 0.75;
    counts[r.label] = (counts[r.label] || 0) + w;
  }
  return counts;
}

export function contextualPrior(g, s, as, habits = {}, elite = false) {
  let counts = tournamentCounts(
      tournamentFeatures(g, s),
      TOURNAMENT.records,
      elite,
    ),
    mult = {};
  for (let a of as) {
    let k = tournamentLabel(a);
    mult[k] = (mult[k] || 0) + 1;
  }
  let empirical = as.map((a) => {
      let k = tournamentLabel(a);
      return ((counts[k] || 0) + 0.12) / mult[k];
    }),
    sum = empirical.reduce((a, b) => a + b, 0),
    habit = responsePrior(as, habits);
  return empirical.map((x, i) => (0.8 * x) / sum + 0.2 * habit[i]);
}

export function observedLineup(limit, rng = Math.random, allowedIds = null) {
  let rows = TOURNAMENT.lineups.filter(
    (r) =>
      r.cap === limit &&
      (!allowedIds || r.ids.every((id) => allowedIds.includes(id))) &&
      r.win &&
      r.lead != null &&
      r.ids.includes(r.lead) &&
      !lineupError(r.ids, limit),
  );
  if (!rows.length) return null;
  let weights = rows.map(
      (r) =>
        ({ group: 1, quarterfinal: 1.5, semifinal: 2, final: 2.2 })[
          r.stage
        ] || 1,
    ),
    z = rng() * weights.reduce((a, b) => a + b, 0);
  let row = rows.find((r, i) => (z -= weights[i]) <= 0) || rows.at(-1);
  return [row.ids.slice(), row.ids.indexOf(row.lead)];
}

export function solveScenarios(M, priors, adapt = 0.15, iterations = 220) {
  let n = M[0].length,
    ra = Array(n).fill(0),
    sa = Array(n).fill(0),
    rb = M.map((m) => Array(m[0].length).fill(0)),
    sb = rb.map((b) => b.slice());
  const norm = (r) => {
    let sum = r.reduce((n, x) => n + x, 0);
    return sum ? r.map((x) => x / sum) : r.map(() => 1 / r.length);
  };
  for (let t = 0; t < iterations; t++) {
    let a = norm(ra),
      vs = Array(n).fill(0);
    for (let w = 0; w < M.length; w++) {
      let m = M[w],
        raw = norm(rb[w]),
        b = raw.map((x, j) => x * (1 - adapt) + priors[w][j] * adapt),
        vb = Array(b.length).fill(0);
      for (let i = 0; i < n; i++)
        for (let j = 0; j < b.length; j++) {
          vs[i] += (m[i][j] * b[j]) / M.length;
          vb[j] += a[i] * m[i][j];
        }
      let v = vb.reduce((z, x, j) => z + x * raw[j], 0);
      for (let j = 0; j < b.length; j++) {
        rb[w][j] = Math.max(0, rb[w][j] + v - vb[j]);
        sb[w][j] += b[j];
      }
    }
    let val = vs.reduce((z, x, i) => z + x * a[i], 0);
    for (let i = 0; i < n; i++) {
      ra[i] = Math.max(0, ra[i] + vs[i] - val);
      sa[i] += a[i];
    }
  }
  return {
    p: sa.map((x) => x / iterations),
    sols: sb.map((b) => ({ b: b.map((x) => x / iterations) })),
  };
}
