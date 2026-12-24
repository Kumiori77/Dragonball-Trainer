import { sampleWorld } from "./common.js";
import { C, active, cp, recoil, resolve } from "../core/battle.js";
import { actionsFor } from "../core/rules.js";

export function observedGame(g, s) {
  if (g.config?.mode) return sampleWorld(g, s, Math.random, "v2");
  let q = cp(g),
    enemy = q.p[1 - s],
    p = g.p[s];
  enemy.team = enemy.team.map((x, i) =>
    x.seen
      ? cp(x)
      : {
          id: i % 2 === 0 ? 47 : 14,
          hp: i % 2 === 0 ? 6000 : 32000,
          aw: false,
          seen: false,
        },
  );
  return q;
}

export function value(g, s) {
  let p = g.p[s],
    q = g.p[1 - s];
  if (g.winner !== null) return g.winner === s ? 100000 : -100000;
  let score = (x) =>
    x.team.reduce(
      (v, c) =>
        v +
        c.hp +
        (c.hp > 0
          ? 3500 + Math.max(...C(c.id).skills.map((k) => k.damage)) * 0.14
          : 0),
      0,
    ) +
    (4 - x.used) * 4200 +
    (x.tele ? 6500 : 0) +
    (x.kai ? 2500 : 0) +
    (x.dbl ? 3500 : 0);
  let v = score(p) - score(q);
  if (active(p).hp > 0 && active(q).hp > 0) {
    let a = active(p),
      b = active(q);
    if (
      g.first === s &&
      C(a.id).skills.some(
        (k, i) =>
          k.damage * (p.kai ? 1.3 : 1) >= b.hp && a.hp > recoil(a, i),
      ) &&
      !q.tele
    )
      v += 3000;
    if (
      g.first !== s &&
      C(b.id).skills.some(
        (k, i) =>
          k.damage * (q.kai ? 1.3 : 1) >= a.hp && b.hp > recoil(b, i),
      ) &&
      !p.tele
    )
      v -= 3000;
  }
  return v;
}

export function chooseLegacyAI(g, s, level = "hard") {
  let view = observedGame(g, s),
    p = view.p[s],
    q = view.p[1 - s],
    mine = actionsFor(p),
    opp = actionsFor(q);
  let evalPair = (a, b) => {
    let z = [];
    z[s] = a;
    z[1 - s] = b;
    return value(resolve(view, z), s);
  };
  let baseline = {
    items: [],
    skill: active(p).hp > recoil(active(p), 2) ? 2 : 1,
  };
  let enemyBase = {
    items: [],
    skill: active(q).hp > recoil(active(q), 2) ? 2 : 1,
  };
  if (level === "easy") {
    let options = mine.filter(
      (a) => a.items.length <= 1 && a.swap == null,
    );
    return options.sort(
      (a, b) => evalPair(b, enemyBase) - evalPair(a, enemyBase),
    )[Math.floor(Math.random() * Math.min(3, options.length))];
  }
  // Sample plausible opponent responses by their self-interest against baseline, retaining plain attacks and defenses.
  let candidates = opp
    .map((a) => ({ a, v: evalPair(baseline, a) }))
    .sort((a, b) => a.v - b.v)
    .slice(0, level === "hard" ? 10 : 5)
    .map((x) => x.a);
  let seen = new Set(candidates.map(JSON.stringify));
  for (let a of opp.filter(
    (a) =>
      a.items.length === 0 ||
      (a.items.length === 1 &&
        ["big", "tele", "small"].includes(a.items[0])),
  )) {
    let k = JSON.stringify(a);
    if (!seen.has(k)) {
      candidates.push(a);
      seen.add(k);
    }
  }
  let best = -Infinity,
    out = mine[0];
  for (let a of mine) {
    let vals = candidates.map((b) => evalPair(a, b)),
      avg = vals.reduce((x, y) => x + y, 0) / vals.length,
      worst = Math.min(...vals),
      v =
        avg * (level === "hard" ? 0.65 : 0.9) +
        worst * (level === "hard" ? 0.35 : 0.1);
    if (a.swap != null) v -= p.lastSwap ? 5000 : 900;
    if (v > best) {
      best = v;
      out = a;
    }
  }
  return out;
}
