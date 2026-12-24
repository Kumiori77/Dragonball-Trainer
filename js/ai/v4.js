import { C, active, alive, cp, deploy, low, max, recoil } from "../core/battle.js";
import { mixedSolve, pair, power, pressureCost, publicHabits, sampleWorld, tacticalActions } from "./common.js";
import { contextualPrior, solveScenarios, tournamentLabel } from "./model-data.js";
import { duel31 } from "./v31.js";
import { preview } from "../core/rules.js";

export const AI4_PROFILES = Object.freeze({
  easy: {
    worlds: 1,
    depth: 1,
    rows: 8,
    cols: 7,
    beam: 3,
    budget: 1600,
    adapt: 0.32,
  },
  normal: {
    worlds: 3,
    depth: 2,
    rows: 9,
    cols: 8,
    beam: 4,
    budget: 4800,
    adapt: 0.24,
  },
  hard: {
    worlds: 8,
    depth: 4,
    rows: 12,
    cols: 12,
    beam: 6,
    budget: 32000,
    adapt: 0.16,
  },
});

export function situation4(g, s) {
  let p = g.p[s],
    q = g.p[1 - s],
    a = active(p),
    b = active(q);
  let bin = (c, e) =>
    c.hp <= power(e) ? "danger" : c.hp <= max(c) * 0.55 ? "low" : "high";
  return [g.first === s ? "first" : "second", bin(a, b), bin(b, a)].join(
    "/",
  );
}

export function learnContext4(h, events, before) {
  if (!before) return;
  if (!h.habits4) h.habits4 = [{}, {}];
  for (let s = 0; s < 2; s++) {
    let k = situation4(before, s),
      bucket = h.habits4[s][k] || (h.habits4[s][k] = { total: 0 });
    let own = events.filter((e) => e.s === s),
      sw = own.some((e) => e.type === "switch"),
      hit = own.find((e) => e.type === "attack");
    let selected = own
      .filter((e) => e.type === "item")
      .map((e) => e.item);
    if (!sw && !hit && !selected.length) continue;
    let label = sw
      ? "swap"
      : selected.slice().sort().join("+") + (hit ? ":" + hit.skill : "");
    bucket.total++;
    bucket[label] = (bucket[label] || 0) + 1;
  }
}

export function prior4(g, s, world, as) {
  let base = contextualPrior(world, s, as, publicHabits(g, s)),
    bucket = g.habits4?.[s]?.[situation4(world, s)];
  if (!bucket?.total) return base;
  let counts = as.map((a) => bucket[tournamentLabel(a)] || 0),
    sum = counts.reduce((n, x) => n + x, 0);
  if (!sum) return base;
  let w = Math.min(0.62, bucket.total / (bucket.total + 3));
  return base.map((x, i) => x * (1 - w) + (w * counts[i]) / sum);
}

export function maxHit4(p, c = active(p), boost = p.kai) {
  let best = 0;
  for (let k = 0; k < 3; k++)
    if (c.hp > recoil(c, k))
      best = Math.max(
        best,
        Math.round(C(c.id).skills[k].damage * (boost ? 1.3 : 1)),
      );
  return best;
}

export function position4(g, s, style = "balanced") {
  if (g.winner !== null) return g.winner === s ? 160000 : -160000;
  if (
    g.p.every((p) => p.used === 4 && alive(p) === 1 && active(p).hp > 0)
  )
    return duel31(g, s);
  function score(p) {
    let live = p.team.filter((c) => c.hp > 0),
      top = Math.max(0, ...live.map(max)),
      hit = Math.max(0, ...live.map((c) => maxHit4(p, c, false)));
    let n = 0,
      remaining = 4 - p.used;
    for (let c of live) {
      let d = C(c.id),
        ratio = c.hp / d.hp,
        mid = Math.max(d.skills[0].damage, d.skills[1].damage),
        strong = c.hp > recoil(c, 2) ? d.skills[2].damage : mid;
      n +=
        c.hp +
        1400 +
        (mid * 0.28 + strong * 0.3) * (0.3 + 0.7 * Math.sqrt(ratio));
      if (remaining && !c.aw && d.next >= 0)
        n += Math.min(
          4300,
          (C(d.next).hp - d.hp) * 0.28 +
            Math.max(0, C(d.next).skills[2].damage - d.skills[2].damage) *
              0.55,
        );
    }
    // An item right is worth more when a strong fighter can still exploit it;
    // the marginal fourth right is less valuable than one decisive rescue.
    n +=
      remaining * (3300 + top * 0.115) +
      Math.min(1, remaining) *
        Math.min(
          top * 0.65,
          Math.max(0, ...live.map((c) => max(c) - c.hp)),
        ) *
        0.1;
    if (p.tele) n += Math.min(12500, hit * 0.66 + top * 0.08);
    if (p.kai) n += hit * 0.28;
    if (p.dbl && live.some(low))
      n +=
        Math.max(...live.filter(low).map((c) => maxHit4(p, c, false))) *
        0.65;
    return n;
  }
  let p = g.p[s],
    q = g.p[1 - s],
    v = score(p) - score(q),
    f = g.p[g.first],
    o = g.p[1 - g.first],
    x = active(f),
    y = active(o);
  if (x.hp > 0 && y.hp > 0) {
    let hit = maxHit4(f),
      margin = hit - y.hp;
    let threat = o.tele
      ? 0
      : margin >= 0
        ? 4800 + Math.min(y.hp, 18000) * 0.12
        : Math.min(hit, y.hp) * 0.12;
    if (
      o.used < 4 &&
      margin >= 0 &&
      hit < Math.min(max(y), y.hp + Math.round(max(y) * 0.3))
    )
      threat *= 0.7;
    v += (g.first === s ? 1 : -1) * threat;
  }
  if (style === "preserve") v += (alive(p) - alive(q)) * 650;
  if (style === "pressure")
    v +=
      0.035 *
      (p.team.reduce((z, c) => z + c.hp, 0) -
        q.team.reduce((z, c) => z + c.hp, 0));
  return v;
}

export function rankFast4(g, s, all) {
  let p = g.p[s],
    q = g.p[1 - s],
    c = active(p),
    e = active(q),
    incoming = maxHit4(q),
    baseFirst = g.first === s;
  return all
    .map((a) => {
      let it = a.items || [];
      if (a.swap != null) {
        let t = p.team[a.swap],
          lost = Math.min(t.hp, incoming);
        let save = c.hp <= incoming ? maxHit4(p, c, false) * 0.4 : 0;
        let shield =
          t.hp <= incoming &&
          maxHit4(p, t, false) < maxHit4(p, c, false) * 0.65
            ? maxHit4(p, c, false) * 0.23
            : 0;
        return {
          a,
          v:
            save +
            shield -
            lost * 0.5 +
            (g.first !== s ? maxHit4(p, t, false) * 0.42 : 0) -
            1000,
        };
      }
      let after = preview(p, it),
        d = active(after),
        first = baseFirst && !it.includes("small"),
        heal = d.hp - c.hp;
      let costs =
        it.length *
        (4000 +
          Math.max(...p.team.filter((c) => c.hp > 0).map(max)) * 0.07);
      if (a.skill == null) {
        let dodge = it.includes("tele") ? incoming : 0;
        let healUseful = Math.min(heal, Math.max(0, max(c) - c.hp));
        return {
          a,
          v:
            healUseful * 0.9 +
            dodge * 0.8 -
            costs +
            (d.hp > incoming && c.hp <= incoming ? 4800 : 0) -
            Math.max(0, Math.min(d.hp, incoming) - dodge) * 0.3,
        };
      }
      let raw = C(d.id).skills[a.skill].damage,
        boost = after.kai ? Math.round(raw * 1.3) : raw,
        double = after.dbl && low(d) && d.hp > 2 * recoil(d, a.skill);
      let hit = q.tele ? (double ? raw : 0) : boost + (double ? raw : 0),
        kill = hit >= e.hp;
      let selfRisk =
        !first && !after.tele && incoming >= d.hp - recoil(d, a.skill);
      let survival =
        (first && kill) ||
        after.tele ||
        d.hp > incoming + recoil(d, a.skill);
      let v =
        Math.min(e.hp, hit) * (selfRisk ? 0.25 : 1) +
        heal * 0.76 -
        costs -
        recoil(d, a.skill) * (double ? 2 : 1) * 0.9;
      if (kill && !selfRisk) v += 5500 + maxHit4(q, e, false) * 0.2;
      if (survival && c.hp <= incoming) v += 4500;
      if (first && kill) v += Math.min(incoming, d.hp) * 0.48;
      if (selfRisk) v -= 5000;
      if (it.includes("room"))
        v +=
          Math.max(0, maxHit4(after, d, false) - maxHit4(p, c, false)) *
          0.4;
      if (q.tele && double) v += 3500;
      return { a, v };
    })
    .sort((a, b) => b.v - a.v);
}

export function shortlist4(g, s, n = 5) {
  let p = g.p[s],
    q = g.p[1 - s],
    c = active(p),
    e = active(q);
  let ranked = rankFast4(g, s, tacticalActions(p)),
    out = [];
  let add = (a) => {
    if (a && !out.includes(a) && out.length < n) out.push(a);
  };
  let take = (f) => add(ranked.find((x) => f(x.a))?.a);
  // Keep qualitatively different plans, not six variants of a single attack.
  add(ranked[0]?.a);
  take((a) => a.swap == null && !a.items.length);
  if (c.hp <= maxHit4(q) * 1.3 && !p.tele)
    take((a) => a.items.includes("small"));
  if (c.hp < max(c) * 0.64) take((a) => a.items.includes("big"));
  if (!p.tele && c.hp <= maxHit4(q) * 1.3)
    take((a) => a.items.includes("tele"));
  if (c.hp <= maxHit4(q) * 1.3) take((a) => a.swap != null);
  for (let { a } of ranked) add(a);
  return out;
}

export function deploy4(g, s) {
  let p = g.p[s],
    q = g.p[1 - s],
    e = active(q),
    incoming = e.hp > 0 ? maxHit4(q) : 0;
  let choices = p.team
    .map((c, i) => ({ c, i }))
    .filter((x) => x.c.hp > 0);
  let score = ({ c }) => {
    let hit = maxHit4(p, c),
      danger = g.first !== s && !p.tele && incoming >= c.hp;
    return (
      c.hp * 0.38 +
      hit * 0.75 +
      (g.first === s && e.hp > 0 && !q.tele && hit >= e.hp ? 11000 : 0) -
      (danger ? 14000 : 0) +
      (p.tele ? hit * 0.16 : 0)
    );
  };
  return choices.sort((a, b) => score(b) - score(a))[0].i;
}

export function advance4(g) {
  if (g.pending && g.winner === null)
    for (let s = 0; s < 2; s++)
      if (active(g.p[s]).hp === 0) deploy(g, s, deploy4(g, s));
  return g;
}

export function transitionValue4(g, h, s, a, b, style) {
  let v = position4(h, s, style);
  if (h.winner !== null) return v;
  return (
    v -
    pressureCost(g.p[s], g.p[1 - s], a, style, true) +
    pressureCost(g.p[1 - s], g.p[s], b, "balanced", true)
  );
}

export function budgetPair4(g, s, a, b, ctx) {
  ctx.nodes++;
  return pair(g, s, a, b);
}

export function rollout4(g, s, depth, style, ctx, beam) {
  if (g.winner !== null || depth <= 0 || ctx.nodes >= ctx.limit)
    return position4(g, s, style);
  advance4(g);
  let as = shortlist4(g, s, beam),
    bs = shortlist4(g, 1 - s, beam);
  let states = as.map((a) => bs.map((b) => budgetPair4(g, s, a, b, ctx)));
  let M = states.map((row, i) =>
    row.map((h, j) => transitionValue4(g, h, s, as[i], bs[j], style)),
  );
  let sol = mixedSolve(M, 28);
  if (depth === 1) return sol.value;
  let i = sol.a.indexOf(Math.max(...sol.a)),
    j = sol.b.indexOf(Math.max(...sol.b));
  let next = states[i][j];
  if (next.winner !== null)
    return 0.6 * sol.value + 0.4 * position4(next, s, style);
  return (
    0.3 * sol.value + 0.7 * rollout4(next, s, depth - 1, style, ctx, beam)
  );
}

export function root4(g, s, n, style, ctx) {
  let available = tacticalActions(g.p[s]),
    opp = tacticalActions(g.p[1 - s]),
    fast = rankFast4(g, 1 - s, opp);
  let cheap = rankFast4(g, s, available),
    all = cheap.slice(0, n + 6).map((x) => x.a);
  for (let a of available)
    if (
      a.swap != null ||
      !a.items.length ||
      (a.items.length === 1 && ["big", "tele"].includes(a.items[0]))
    )
      if (!all.includes(a)) all.push(a);
  for (let k of ["small", "kai", "room", "dbl"]) {
    let a = cheap.find((x) => x.a.items.includes(k))?.a;
    if (a && !all.includes(a)) all.push(a);
  }
  let probes = fast.slice(0, 5).map((x) => x.a);
  for (let a of opp)
    if (
      a.swap != null ||
      !a.items.length ||
      (a.items.length === 1 && ["big", "tele"].includes(a.items[0]))
    )
      if (!probes.includes(a)) probes.push(a);
  let ranked = all
    .map((a) => {
      let vs = probes.map((b) =>
        transitionValue4(g, budgetPair4(g, s, a, b, ctx), s, a, b, style),
      );
      return {
        a,
        v:
          (0.75 * vs.reduce((z, x) => z + x, 0)) / vs.length +
          0.25 * Math.min(...vs),
      };
    })
    .sort((a, b) => b.v - a.v);
  let out = ranked.slice(0, n).map((x) => x.a);
  // Keep alternatives for unknown-roster switches and defensive tactical responses.
  for (let a of all)
    if (
      a.swap != null ||
      !a.items.length ||
      (a.items.length === 1 && ["big", "tele"].includes(a.items[0]))
    )
      if (!out.includes(a)) out.push(a);
  for (let k of ["small", "kai", "room", "dbl"]) {
    let a = ranked.find((x) => x.a.items.includes(k))?.a;
    if (a && !out.includes(a)) out.push(a);
  }
  return out;
}

export function chooseAI4(g, s, level = "hard", options = {}) {
  let profile = AI4_PROFILES[level] || AI4_PROFILES.hard,
    rng = options.rng || Math.random,
    style = options.style || g.aiStyle || "balanced";
  let ctx = { nodes: 0, limit: options.nodeBudget || profile.budget },
    worlds = [],
    seen = new Set();
  for (
    let i = 0;
    i < profile.worlds * 3 && worlds.length < profile.worlds;
    i++
  ) {
    // Mix plausible high-HP rosters and historical priors rather than assuming past teams recur.
    let w = sampleWorld(g, s, rng, i % 3 === 0 ? "v31" : "v2"),
      key = JSON.stringify(w.p[1 - s].team);
    if (!seen.has(key)) {
      seen.add(key);
      worlds.push(w);
    }
    if (w.p[1 - s].team.every((c) => c.seen)) break;
  }
  let w = worlds[0],
    as = root4(w, s, profile.rows, style, ctx);
  let bs = worlds.map((x) =>
    root4(x, 1 - s, profile.cols, "balanced", ctx),
  );
  let priors = bs.map((b, i) => prior4(g, 1 - s, worlds[i], b));
  let M = worlds.map((x, k) =>
    as.map((a) =>
      bs[k].map((b) =>
        transitionValue4(x, budgetPair4(x, s, a, b, ctx), s, a, b, style),
      ),
    ),
  );
  let initial = solveScenarios(M, priors, profile.adapt, 160),
    actualDepth = 1,
    actualBeam = 0;
  if (profile.depth > 1) {
    let values = as.map((a, i) =>
      initial.sols.reduce(
        (sum, sol, k) =>
          sum +
          sol.b.reduce((z, x, j) => z + x * M[k][i][j], 0) /
            worlds.length,
        0,
      ),
    );
    let rows = [
      ...new Set([
        ...as
          .map((_, i) => i)
          .sort((a, b) => initial.p[b] - initial.p[a])
          .slice(0, 4),
        ...as
          .map((_, i) => i)
          .sort((a, b) => values[b] - values[a])
          .slice(0, 5),
      ]),
    ].slice(0, 8);
    let cols = bs.map((b, k) => {
      let inds = b.map((_, i) => i),
        worst = (j) =>
          rows.reduce((sum, i) => sum + M[k][i][j], 0) / rows.length;
      return [
        ...new Set([
          ...inds
            .slice()
            .sort((i, j) => initial.sols[k].b[j] - initial.sols[k].b[i])
            .slice(0, 4),
          ...inds
            .slice()
            .sort((i, j) => worst(i) - worst(j))
            .slice(0, 4),
        ]),
      ].slice(0, 6);
    });
    // Equal horizon across every retained pair. Reduce depth or beam width globally
    // when the deterministic node budget would otherwise be exceeded.
    let pairs = rows.length * cols.reduce((n, x) => n + x.length, 0),
      depth = profile.depth - 1,
      beam = profile.beam;
    while (
      beam > 2 &&
      ctx.nodes + pairs * (1 + depth * beam * beam) > ctx.limit
    )
      beam--;
    while (
      depth > 1 &&
      ctx.nodes + pairs * (1 + depth * beam * beam) > ctx.limit
    )
      depth--;
    if (ctx.nodes + pairs * (1 + depth * beam * beam) <= ctx.limit) {
      actualDepth = depth + 1;
      actualBeam = beam;
      let oldA = as,
        oldB = bs;
      as = rows.map((i) => oldA[i]);
      bs = cols.map((js, k) => js.map((j) => oldB[k][j]));
      priors = bs.map((b, i) => prior4(g, 1 - s, worlds[i], b));
      M = worlds.map((x, k) =>
        as.map((a) =>
          bs[k].map((b) => {
            let h = budgetPair4(x, s, a, b, ctx),
              v = transitionValue4(x, h, s, a, b, style);
            return h.winner !== null
              ? v
              : 0.2 * v + 0.8 * rollout4(h, s, depth, style, ctx, beam);
          }),
        ),
      );
    }
  }
  let sol = solveScenarios(M, priors, profile.adapt, 240),
    vals = as.map((a, i) =>
      sol.sols.reduce(
        (sum, b, k) =>
          sum +
          b.b.reduce((z, x, j) => z + x * M[k][i][j], 0) / worlds.length,
        0,
      ),
    );
  let best = Math.max(...vals),
    tol = level === "hard" ? 1000 : level === "normal" ? 2400 : 4500;
  let weights = sol.p.map((p, i) => (vals[i] >= best - tol ? p : 0)),
    sum = weights.reduce((z, x) => z + x, 0);
  if (options.diagnostics)
    Object.assign(options.diagnostics, {
      worlds: worlds.length,
      nodes: ctx.nodes,
      depth: actualDepth,
      beam: actualBeam,
      values: vals.slice(),
      actions: cp(as),
    });
  if (!sum) return as[vals.indexOf(best)];
  let r = rng() * sum;
  for (let i = 0; i < as.length; i++) {
    r -= weights[i];
    if (r <= 0 && weights[i] > 0) return as[i];
  }
  return as[vals.indexOf(best)];
}
