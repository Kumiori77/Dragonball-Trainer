import { C, active, alive, deploy, max, recoil } from "../core/battle.js";
import { deployChoice, mixedSolve, pair, power, pressureCost, publicHabits, sampleWorld, tacticalActions } from "./common.js";
import { preview } from "../core/rules.js";
import { contextualPrior, solveScenarios } from "./model-data.js";

export const duelCache31 = new Map();

export function duel31(g, s) {
  if (g.winner !== null) return g.winner === s ? 150000 : -150000;
  let p = g.p[s],
    q = g.p[1 - s],
    a = active(p),
    b = active(q);
  let key = JSON.stringify([
    g.first === s,
    a.id,
    a.hp,
    b.id,
    b.hp,
    p.kai,
    q.kai,
    p.tele,
    q.tele,
    p.dbl,
    q.dbl,
  ]);
  if (duelCache31.has(key)) return duelCache31.get(key);
  // No healing, switching or remaining item rights: HP strictly falls after
  // the finite stored dodges are spent, so this recursion terminates.
  let own = [0, 1, 2].filter((k) => a.hp > recoil(a, k)),
    opp = [0, 1, 2].filter((k) => b.hp > recoil(b, k));
  let mat = own.map((k) =>
    opp.map((j) =>
      duel31(
        pair(g, s, { items: [], skill: k }, { items: [], skill: j }),
        s,
      ),
    ),
  );
  let value = mixedSolve(mat, 60).value;
  if (duelCache31.size > 35000) duelCache31.clear();
  duelCache31.set(key, value);
  return value;
}

export function positionValue31(g, s, style = "balanced") {
  if (g.winner !== null) return g.winner === s ? 180000 : -180000;
  if (
    g.p.every((p) => p.used === 4 && alive(p) === 1 && active(p).hp > 0)
  )
    return duel31(g, s);
  function score(p) {
    let living = p.team.filter((c) => c.hp > 0),
      hp = Math.max(0, ...living.map(max)),
      pw = Math.max(0, ...living.map(power));
    let v = living.reduce(
      (n, c) =>
        n +
        c.hp +
        2000 +
        power(c) * 0.34 +
        Math.min(c.hp, power(c)) * 0.12 -
        (c.hp <= recoil(c, 2) ? power(c) * 0.18 : 0),
      0,
    );
    let remain = 4 - p.used,
      missing = Math.max(0, ...living.map((c) => max(c) - c.hp));
    v +=
      remain * (3700 + hp * 0.085) +
      Math.min(1, remain) * Math.min(missing, hp * 0.8) * 0.13;
    if (p.tele) v += Math.min(10500, pw * 0.48);
    if (p.kai) v += pw * 0.24;
    if (p.dbl) v += Math.min(pw * 0.7, 7500);
    return v;
  }
  let p = g.p[s],
    q = g.p[1 - s],
    v = score(p) - score(q);
  if (style === "preserve") v += (alive(p) - alive(q)) * 1100;
  let a = active(p),
    b = active(q);
  if (a.hp > 0 && b.hp > 0) {
    let first = g.first === s ? p : q,
      other = first === p ? q : p,
      x = active(first),
      y = active(other);
    let hit = Math.max(
      ...C(x.id).skills.map((k, i) =>
        x.hp > recoil(x, i)
          ? Math.round(k.damage * (first.kai ? 1.3 : 1))
          : 0,
      ),
    );
    if (!other.tele) {
      let margin = hit - y.hp,
        canSmall = other.used < 4 && other.inv.small > 0;
      let threat =
        margin >= 0
          ? canSmall &&
            hit < Math.min(max(y), y.hp + Math.round(max(y) * 0.3))
            ? 2300
            : 4500
          : Math.min(hit, y.hp) * 0.09;
      v += (first === p ? 1 : -1) * threat;
    }
  }
  return v;
}

export function transition31(g, s, a, b, style) {
  let h = pair(g, s, a, b),
    v = positionValue31(h, s, style);
  if (h.winner !== null) return { h, v };
  let p = g.p[s],
    q = g.p[1 - s];
  // Do not burn items simply for immediate HP. Large heals can still be optimal when they prevent a knockout.
  v -= pressureCost(p, q, a, style, true);
  v += pressureCost(q, p, b, "balanced", true);
  if (style === "pressure") {
    let hit = h.events
      .filter((e) => e.type === "attack" && e.s === s)
      .reduce((n, e) => n + e.hit, 0);
    v += Math.min(hit, 24000) * 0.085;
  }
  // Penalize failed boosted plans and needless use of two resources when the actual outcome is poor.
  const waste = (side, act) => {
    let before = g.p[side],
      after = h.p[side],
      n = 0;
    if (act.items.includes("small")) {
      let healed =
        h.events.find((e) => e.s === side && e.item === "small")?.heal ||
        0;
      if (healed < max(active(before)) * 0.12) n += 1800;
    }
    if (act.items.includes("room") && active(after).hp === 0) n += 1600;
    return n;
  };
  v -= waste(s, a);
  v += waste(1 - s, b);
  return { h, v };
}

export function cut31(g, s, as, bs, style, n = 10) {
  const probes = bs.filter(
    (a) =>
      a.swap != null ||
      a.items.length === 0 ||
      a.items.length === 1 ||
      (a.items.length === 2 &&
        a.items.includes("small") &&
        a.items.includes("kai")),
  );
  let ranked = as
    .map((a) => {
      let vs = probes.map((b) => transition31(g, s, a, b, style).v);
      return {
        a,
        v:
          (0.75 * vs.reduce((n, x) => n + x, 0)) / vs.length +
          0.25 * Math.min(...vs),
      };
    })
    .sort((a, b) => b.v - a.v);
  let out = ranked.slice(0, n).map((x) => x.a);
  // Retain threats that the first-pass ranking might miss: shields, both plain attacks,
  // and all distinct single-item defensive responses.
  for (let a of as)
    if (
      a.swap != null ||
      a.items.length === 0 ||
      (a.items.length === 1 && ["big", "tele"].includes(a.items[0]))
    )
      if (!out.includes(a)) out.push(a);
  return out;
}

export function future31(g, s, style) {
  if (g.winner !== null) return positionValue31(g, s, style);
  if (g.pending)
    for (let t = 0; t < 2; t++)
      if (active(g.p[t]).hp === 0) deploy(g, t, deployChoice(g, t));
  function shortlist(p, q) {
    let es = active(q),
      c = active(p),
      all = tacticalActions(p);
    let rank = all
      .map((a) => {
        if (a.swap != null) {
          let d = p.team[a.swap];
          return { a, v: d.hp * 0.26 + power(d) * 0.2 - 3500 };
        }
        let d = active(preview(p, a.items)),
          v =
            (d.hp - c.hp) * 0.65 -
            a.items.length * 5000 -
            pressureCost(p, q, a, style, true);
        if (a.skill != null) {
          let hit = Math.round(
            C(d.id).skills[a.skill].damage *
              (p.kai || a.items.includes("kai") ? 1.3 : 1),
          );
          v +=
            Math.min(es.hp, hit) +
            (hit >= es.hp ? 4500 : 0) -
            recoil(d, a.skill);
        }
        if (a.items.includes("tele"))
          v += Math.min(power(es), c.hp) * 0.75;
        return { a, v };
      })
      .sort((a, b) => b.v - a.v);
    let top = rank.slice(0, 3).map((o) => o.a);
    for (let a of all)
      if (
        a.swap != null ||
        a.items.length === 0 ||
        (a.items.length === 1 && ["big", "tele"].includes(a.items[0]))
      )
        if (!top.includes(a)) top.push(a);
    return top;
  }
  let as = shortlist(g.p[s], g.p[1 - s]),
    bs = shortlist(g.p[1 - s], g.p[s]);
  return mixedSolve(
    as.map((a) => bs.map((b) => transition31(g, s, a, b, style).v)),
    40,
  ).value;
}

export function chooseAI31(g, s, level = "hard", options = {}) {
  let rng = options.rng || Math.random,
    style = options.style || g.aiStyle || "balanced",
    worlds = [],
    worldKeys = new Set();
  for (let i = 0; i < (level === "hard" ? 3 : 1); i++) {
    let w = sampleWorld(g, s, rng, "v31"),
      key = JSON.stringify(w.p[1 - s].team);
    if (!worldKeys.has(key)) {
      worlds.push(w);
      worldKeys.add(key);
    }
  }
  let w = worlds[0],
    own = tacticalActions(w.p[s]),
    opp = worlds.map((x) => tacticalActions(x.p[1 - s]));
  let as = cut31(w, s, own, opp[0], style, level === "hard" ? 12 : 8),
    responses = worlds.map((x, i) =>
      cut31(x, 1 - s, opp[i], own, "balanced", level === "hard" ? 10 : 7),
    );
  let habits = publicHabits(g, 1 - s),
    priors = responses.map((bs, i) =>
      contextualPrior(worlds[i], 1 - s, bs, habits),
    ),
    adapt = level === "hard" ? 0.16 : 0.3;
  let M = worlds.map((x, i) =>
    as.map((a) =>
      responses[i].map((b) => transition31(x, s, a, b, style).v),
    ),
  );
  let initial = solveScenarios(M, priors, adapt);
  if (level === "hard") {
    // Every retained action/response pair receives the same horizon, unlike selective refinement.
    let expected = as.map((a, i) =>
      initial.sols.reduce(
        (n, sol, k) =>
          n +
          sol.b.reduce((z, b, j) => z + b * M[k][i][j], 0) /
            worlds.length,
        0,
      ),
    );
    let rows = [
      ...new Set([
        ...as
          .map((_, i) => i)
          .sort((i, j) => initial.p[j] - initial.p[i])
          .slice(0, 4),
        ...as
          .map((_, i) => i)
          .sort((i, j) => expected[j] - expected[i])
          .slice(0, 5),
      ]),
    ].slice(0, 8);
    let columns = responses.map((bs, k) => {
      let sol = initial.sols[k].b;
      let inds = bs.map((_, j) => j),
        worst = (j) =>
          rows.reduce((n, i) => n + M[k][i][j] / rows.length, 0);
      return [
        ...new Set([
          ...inds
            .slice()
            .sort((a, b) => sol[b] - sol[a])
            .slice(0, 4),
          ...inds
            .slice()
            .sort((a, b) => worst(a) - worst(b))
            .slice(0, 4),
        ]),
      ].slice(0, 7);
    });
    as = rows.map((i) => as[i]);
    responses = responses.map((bs, k) => columns[k].map((j) => bs[j]));
    priors = responses.map((bs, i) =>
      contextualPrior(worlds[i], 1 - s, bs, habits),
    );
    M = worlds.map((x, k) =>
      as.map((a) =>
        responses[k].map((b) => {
          let { h, v } = transition31(x, s, a, b, style);
          if (h.winner !== null) return v;
          return 0.32 * v + 0.68 * future31(h, s, style);
        }),
      ),
    );
  }
  let { p, sols } = solveScenarios(M, priors, adapt, 300),
    prior = contextualPrior(w, s, as, {}, true);
  let vals = as.map((_, i) =>
    sols.reduce(
      (n, sol, k) =>
        n +
        sol.b.reduce((z, b, j) => z + b * M[k][i][j], 0) / worlds.length,
      0,
    ),
  );
  let best = Math.max(...vals),
    weights = p.map((v, i) =>
      vals[i] >= best - (level === "hard" ? 1700 : 3000)
        ? v + 0.07 * prior[i] * Math.exp((vals[i] - best) / 1000)
        : 0,
    );
  // Pressure must not spend all four items in a repetitive heal loop. When a
  // credible non-heal action exists after two consecutive large heals, choose it.
  if (style === "pressure" && (g.p[s].bigStreak || 0) >= 2) {
    let alternatives = as
      .map((a, i) => ({ a, i, v: vals[i] }))
      .filter((x) => !x.a.items.includes("big") && x.v > -140000)
      .sort((a, b) => b.v - a.v);
    if (alternatives.length && alternatives[0].v >= best - 12000)
      return alternatives[0].a;
  }
  let sum = weights.reduce((a, b) => a + b, 0);
  if (!sum) return as[vals.indexOf(best)];
  let x = rng() * sum;
  for (let i = 0; i < weights.length; i++) {
    x -= weights[i];
    if (weights[i] > 0 && x <= 0) return as[i];
  }
  return as[vals.indexOf(best)];
}
