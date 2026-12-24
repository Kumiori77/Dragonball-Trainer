import { C, active, alive, cp, deploy, max, recoil, resolve } from "../core/battle.js";
import { CHARACTERS } from "../data/characters.js";
import { TOURNAMENT } from "../data/tournament.js";
import { actionsFor, lineupError, preview } from "../core/rules.js";
import { deploy4, learnContext4 } from "./v4.js";

export const power = (c) => Math.max(...C(c.id).skills.map((k) => k.damage));

export const pick = (a, rng) =>
  a[Math.min(a.length - 1, Math.floor(rng() * a.length))];

export function sampleWorld(
  g,
  s,
  rng = Math.random,
  model = g.config?.model || "v31",
) {
  let w = {
    p: [],
    turn: g.turn,
    first: g.first,
    winner: g.winner,
    pending: g.pending,
    events: [],
  };
  w.p[s] = cp(g.p[s]);
  let src = g.p[1 - s],
    q = {
      ...src,
      team: src.team.map((c) => (c.seen ? cp(c) : null)),
      inv: cp(src.inv),
    };
  w.p[1 - s] = q;
  let hidden = q.team
      .map((c, i) => (c === null ? i : -1))
      .filter((i) => i >= 0),
    known = q.team.filter(Boolean),
    ids = new Set(known.map((c) => c.baseId ?? c.id)),
    cap = g.config?.caps?.[1 - s] ?? g.config?.limit ?? 108000,
    eligible =
      g.config?.mode === "real"
        ? CHARACTERS
        : CHARACTERS.filter((c) => c.tier !== "BOSS"),
    budget = cap - known.reduce((n, c) => n + C(c.baseId ?? c.id).hp, 0);
  if (hidden.length) {
    let pool = [];
    for (let a of eligible) {
      if (ids.has(a.id)) continue;
      if (hidden.length === 1) {
        if (a.hp <= budget) pool.push([a]);
      } else
        for (let b of eligible) {
          if (b.id > a.id && !ids.has(b.id) && a.hp + b.hp <= budget)
            pool.push([a, b]);
        }
    }
    if (!pool.length)
      pool = [
        eligible
          .filter((c) => !ids.has(c.id))
          .sort((a, b) => a.hp - b.hp)
          .slice(0, hidden.length),
      ];
    pool.sort(
      (a, b) =>
        b.reduce((n, c) => n + c.hp + c.skills[2].damage, 0) -
        a.reduce((n, c) => n + c.hp + c.skills[2].damage, 0),
    );
    let compatible = TOURNAMENT.lineups.filter(
      (r) =>
        r.cap === cap &&
        !lineupError(r.ids, cap) &&
        r.ids.every((id) => eligible.some((c) => c.id === id)) &&
        [...ids].every((id) => r.ids.includes(id)) &&
        r.ids.filter((id) => !ids.has(id)).length === hidden.length,
    );
    let real =
      model !== "v2" && compatible.length && rng() < 0.65
        ? pick(compatible, rng)
            .ids.filter((id) => !ids.has(id))
            .map(C)
        : null;
    let chosen =
      real ||
      pick(
        pool.slice(0, Math.max(1, Math.ceil(pool.length * 0.35))),
        rng,
      ).slice();
    if (chosen.length === 2 && rng() < 0.5) chosen.reverse();
    hidden.forEach((i, j) => {
      let d = chosen[j];
      q.team[i] = {
        id: d.id,
        baseId: d.id,
        hp: d.hp,
        aw: false,
        seen: false,
      };
    });
  }
  return w;
}

export function tacticalActions(p) {
  let out = [],
    seen = new Set();
  for (let a of actionsFor(p)) {
    if (a.swap != null) {
      out.push(a);
      continue;
    }
    let c = active(p),
      q = preview(p, a.items),
      d = active(q);
    if (a.items.includes("big") && c.hp === max(c)) continue;
    if (
      a.skill === 0 &&
      C(d.id).skills[1].damage >= C(d.id).skills[0].damage
    )
      continue;
    let k = JSON.stringify([
      d.id,
      d.hp,
      q.kai,
      q.tele,
      q.dbl,
      a.items.slice().sort(),
      a.skill,
    ]);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(a);
  }
  return out;
}

export function positionValue(g, s, style = "balanced") {
  if (g.winner !== null) return g.winner === s ? 180000 : -180000;
  const score = (p) => {
    let n = 0;
    for (let c of p.team) {
      if (c.hp <= 0) continue;
      n +=
        c.hp +
        power(c) * 0.27 +
        2400 +
        Math.min(c.hp, power(c) * 0.8) * 0.12;
      if (c.hp <= recoil(c, 2)) n -= power(c) * 0.13;
    }
    let living = p.team.filter((c) => c.hp > 0),
      hp = Math.max(0, ...living.map(max)),
      heal = Math.max(0, ...living.map((c) => max(c) - c.hp));
    n +=
      (4 - p.used) * (3500 + hp * 0.065) +
      Math.min(1, 4 - p.used) * Math.min(heal, hp * 0.8) * 0.16;
    n += p.tele ? Math.min(9000, hp * 0.3) : 0;
    n += p.kai ? Math.max(0, ...living.map(power)) * 0.23 : 0;
    n += p.dbl ? 4000 : 0;
    return n;
  };
  let p = g.p[s],
    q = g.p[1 - s],
    v = score(p) - score(q);
  if (style === "pressure")
    v +=
      0.08 *
      (p.team.reduce((n, c) => n + c.hp, 0) -
        q.team.reduce((n, c) => n + c.hp, 0));
  if (style === "preserve") v += (alive(p) - alive(q)) * 1400;
  let a = active(p),
    b = active(q);
  if (a.hp > 0 && b.hp > 0) {
    const threat = (x, y, pp, qq) => {
      if (qq.tele) return 0;
      let d = 0;
      for (let i = 0; i < 3; i++)
        if (x.hp > recoil(x, i))
          d = Math.max(
            d,
            Math.round(C(x.id).skills[i].damage * (pp.kai ? 1.3 : 1)),
          );
      return d >= y.hp
        ? Math.min(y.hp, 8500) * 0.55 + 1200
        : Math.min(d, y.hp) * 0.13;
    };
    v += g.first === s ? threat(a, b, p, q) : -threat(b, a, q, p);
  }
  return v;
}

export function pair(g, s, a, b) {
  let z = [];
  z[s] = a;
  z[1 - s] = b;
  return resolve(g, z, true);
}

export function pressureCost(p, q, a, style = "balanced", v31 = false) {
  if (!a.items.includes("big")) return 0;
  let c = active(p),
    e = active(q),
    heal = max(c) - c.hp,
    threat = power(e) * (q.kai ? 1.3 : 1);
  let repeat = p.bigStreak || 0,
    base =
      style === "pressure" ? 5000 : style === "preserve" ? 200 : 1000;
  // A small refill forfeits an attack. Repeated healing under fire merely burns limited items.
  let cost =
    base +
    repeat *
      (style === "pressure" ? 7000 : style === "preserve" ? 2500 : 4200) +
    Math.max(0, max(c) * 0.42 - heal) * 0.65;
  if (c.hp <= threat && heal >= max(c) * 0.45)
    cost -= style === "pressure" ? 1800 : 1400;
  return Math.max(0, cost);
}

export function value2Pair(g, s, a, b, style) {
  let v = positionValue(pair(g, s, a, b), s, style);
  if (style === "pressure" && Math.abs(v) < 180000)
    v -=
      pressureCost(g.p[s], g.p[1 - s], a, style) -
      pressureCost(g.p[1 - s], g.p[s], b, style);
  return v;
}

export function rankActions(g, s, as, bs, n, style) {
  let probes = bs.filter(
    (a) =>
      a.swap != null ||
      a.items.length === 0 ||
      a.items.length === 1 ||
      (a.items.length === 2 &&
        a.items.includes("small") &&
        a.items.includes("kai")),
  );
  let rank = as
      .map((a) => {
        let vs = probes.map((b) => value2Pair(g, s, a, b, style));
        return {
          a,
          v:
            (vs.reduce((n, x) => n + x, 0) / vs.length) * 0.72 +
            Math.min(...vs) * 0.28,
        };
      })
      .sort((a, b) => b.v - a.v),
    out = rank.slice(0, n).map((x) => x.a);
  for (let a of as)
    if (
      a.swap != null ||
      a.items.length === 0 ||
      (a.items.length === 1 && ["big", "tele"].includes(a.items[0]))
    )
      if (!out.includes(a)) out.push(a);
  return out;
}

export function mixedSolve(M, iterations = 160) {
  let n = M.length,
    m = M[0].length,
    ra = Array(n).fill(0),
    rb = Array(m).fill(0),
    sa = Array(n).fill(0),
    sb = Array(m).fill(0);
  const norm = (r) => {
    let v = r.map((x) => Math.max(0, x)),
      sum = v.reduce((a, b) => a + b, 0);
    return sum ? v.map((x) => x / sum) : v.map(() => 1 / v.length);
  };
  for (let t = 0; t < iterations; t++) {
    let a = norm(ra),
      b = norm(rb),
      va = M.map((row) => row.reduce((n, x, j) => n + x * b[j], 0)),
      vb = Array(m).fill(0);
    for (let i = 0; i < n; i++)
      for (let j = 0; j < m; j++) vb[j] += a[i] * M[i][j];
    let val = va.reduce((n, x, i) => n + x * a[i], 0);
    for (let i = 0; i < n; i++) {
      ra[i] = Math.max(0, ra[i] + va[i] - val);
      sa[i] += a[i];
    }
    for (let j = 0; j < m; j++) {
      rb[j] = Math.max(0, rb[j] + val - vb[j]);
      sb[j] += b[j];
    }
  }
  let a = sa.map((x) => x / iterations),
    b = sb.map((x) => x / iterations);
  return {
    a,
    b,
    value: M.reduce(
      (n, row, i) => n + a[i] * row.reduce((v, x, j) => v + x * b[j], 0),
      0,
    ),
  };
}

export function deployChoice(g, s) {
  if (g.config?.model === "v4") return deploy4(g, s);
  let p = g.p[s],
    e = active(g.p[1 - s]),
    options = p.team.map((c, i) => ({ c, i })).filter((x) => x.c.hp > 0);
  return options.sort((a, b) => {
    let score = (x) =>
      x.c.hp +
      power(x.c) * 0.65 +
      (g.first === s && e.hp > 0 && power(x.c) >= e.hp ? 6000 : 0);
    return score(b) - score(a);
  })[0].i;
}

export function futureValue(g, s, style) {
  if (g.winner !== null) return positionValue(g, s, style);
  if (g.pending)
    for (let t = 0; t < 2; t++)
      if (active(g.p[t]).hp === 0) deploy(g, t, deployChoice(g, t));
  let cut = (p, q) => {
    let e = active(q),
      as = tacticalActions(p);
    let ranked = as
      .map((a) => {
        if (a.swap != null) {
          let c = p.team[a.swap];
          return { a, v: c.hp * 0.28 + power(c) * 0.15 - 3500 };
        }
        let c = active(p),
          d = active(preview(p, a.items)),
          v = (d.hp - c.hp) * 0.65 - a.items.length * 4300;
        if (a.skill != null) {
          let dmg =
            C(d.id).skills[a.skill].damage *
            (p.kai || a.items.includes("kai") ? 1.3 : 1) *
            (p.dbl || a.items.includes("dbl") ? 1.7 : 1);
          v +=
            Math.min(e.hp, dmg) +
            (dmg >= e.hp ? 3500 : 0) -
            recoil(d, a.skill);
        }
        if (a.items.includes("tele")) v += Math.min(power(e), c.hp) * 0.7;
        return { a, v };
      })
      .sort((a, b) => b.v - a.v);
    let top = ranked.slice(0, 3).map((x) => x.a);
    for (let a of as)
      if (
        a.swap != null ||
        a.items.length === 0 ||
        (a.items.length === 1 && ["big", "tele"].includes(a.items[0]))
      )
        if (!top.includes(a)) top.push(a);
    return top;
  };
  let as = cut(g.p[s], g.p[1 - s]),
    bs = cut(g.p[1 - s], g.p[s]);
  return mixedSolve(
    as.map((a) => bs.map((b) => value2Pair(g, s, a, b, style))),
    30,
  ).value;
}

export function publicHabits(g, s) {
  return (
    g.habits?.[s] || {
      swap: 0,
      small: 0,
      big: 0,
      tele: 0,
      kai: 0,
      room: 0,
      dbl: 0,
      strong: 0,
      medium: 0,
      weak: 0,
    }
  );
}

export function learnPublic(g, events, before = null) {
  learnContext4(g, events, before);
  if (!g.habits) g.habits = [{}, {}];
  for (let s = 0; s < 2; s++) {
    let h = g.habits[s];
    for (let k of Object.keys(h)) h[k] *= 0.86;
    let es = events.filter((e) => e.s === s);
    let record = (k) => (h[k] = (h[k] || 0) + 1);
    for (let e of es) {
      if (e.type === "switch") record("swap");
      if (e.type === "item") record(e.item);
    }
    let hit = es.find((e) => e.type === "attack");
    if (hit) record(["weak", "medium", "strong"][hit.skill]);
  }
}

export function responsePrior(actions, h) {
  let weight = actions.map((a) => {
    let v = 1;
    if (a.swap != null) return 1 + (h.swap || 0) * 1.1;
    for (let k of a.items) v += 0.6 * (h[k] || 0);
    if (a.skill != null)
      v += 1.1 * (h[["weak", "medium", "strong"][a.skill]] || 0);
    return v;
  });
  let sum = weight.reduce((n, x) => n + x, 0);
  return weight.map((x) => x / sum);
}
