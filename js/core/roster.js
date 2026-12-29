import { C, active, makeGame, max, withFormationStats } from "./battle.js";
import { CHARACTERS, formationCharacter } from "../data/characters.js";
import { observedLineup } from "../ai/model-data.js";
import { mixedSolve, pair, pick } from "../ai/common.js";
import { itemError, validate } from "./rules.js";
import { advance4, maxHit4, position4, rankFast4 } from "../ai/v4.js";

export const REAL_TIER_QUOTAS = Object.freeze({ S: 15, A: 5, B: 5, C: 5 });

export const BOSS_DRAW_CHANCE = 0.05;

export const BOSS_DRAW_MAX = 3;

export const AI_BOSS_CHANCE = Object.freeze({
  easy: BOSS_DRAW_CHANCE,
  normal: BOSS_DRAW_CHANCE,
  hard: BOSS_DRAW_CHANCE,
});

export const REAL_POOL_SIZE = Object.values(REAL_TIER_QUOTAS).reduce(
  (n, count) => n + count,
  0,
);

export const displayTier = (t) => (t === "SS" ? "S" : t);

export const selectionTier = (t) => (t === "BOSS" ? "S" : displayTier(t));

export const groupedRoster = (ids) =>
  Object.keys(REAL_TIER_QUOTAS)
    .map((t) => ({
      tier: t,
      ids: ids
        .filter((id) => selectionTier(C(id).tier) === t)
        .sort(
          (a, b) =>
            Number(C(a).tier === "BOSS") - Number(C(b).tier === "BOSS") ||
            a - b,
        ),
    }))
    .filter((g) => g.ids.length);

export const rosterFor = (mode) =>
  CHARACTERS.filter((c) => mode === "real" || c.tier !== "BOSS").map(
    (c) => c.id,
  );

export const totalHP = (ids) => ids.reduce((n, id) => n + C(id).hp, 0);

export const minimumHP = (ids) =>
  totalHP(
    ids
      .slice()
      .sort((a, b) => C(a).hp - C(b).hp)
      .slice(0, 3),
  );

export function validTrios(ids, cap) {
  let out = [];
  for (let i = 0; i < ids.length - 2; i++)
    for (let j = i + 1; j < ids.length - 1; j++)
      for (let k = j + 1; k < ids.length; k++) {
        let a = [ids[i], ids[j], ids[k]],
          hp = totalHP(a);
        if (hp <= cap)
          out.push({
            ids: a,
            score:
              a.reduce((n, id) => n + formationCharacter(id).hp, 0) * 0.3 +
              a.reduce((n, id) => n + formationCharacter(id).skills[2].damage, 0),
          });
      }
  return out;
}

export function shuffled(ids, rng = Math.random) {
  let a = ids.slice();
  for (let i = a.length - 1; i > 0; i--) {
    let j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function quotaDraw(
  ids,
  rng = Math.random,
  seed = [],
  bossChance = BOSS_DRAW_CHANCE,
) {
  let eligible = [...new Set(ids)],
    selected = seed.slice();
  if (
    new Set(seed).size !== seed.length ||
    seed.some((id) => !eligible.includes(id))
  )
    throw Error("유효하지 않은 후보입니다.");
  for (let [tier, n] of Object.entries(REAL_TIER_QUOTAS)) {
    let group = eligible.filter(
      (id) => selectionTier(C(id).tier) === tier,
    );
    let existing = seed.filter(
      (id) => selectionTier(C(id).tier) === tier,
    );
    if (group.length < n || existing.length > n)
      throw Error(tier + " 티어 후보 수가 부족하거나 초과되었습니다.");
    if (tier !== "S") {
      selected.push(
        ...shuffled(
          group.filter((id) => !seed.includes(id)),
          rng,
        ).slice(0, n - existing.length),
      );
      continue;
    }
    let regular = group.filter((id) => C(id).tier !== "BOSS"),
      boss = group.filter((id) => C(id).tier === "BOSS");
    let seedBoss = existing.filter((id) => C(id).tier === "BOSS").length,
      seedRegular = existing.length - seedBoss;
    let minBoss = Math.max(seedBoss, n - regular.length),
      maxBoss = Math.min(BOSS_DRAW_MAX, boss.length, n - seedRegular);
    if (minBoss > maxBoss)
      throw Error(
        "S 티어 후보 수가 부족하거나 BOSS 제한을 초과했습니다.",
      );
    let bossCount = seedBoss;
    for (let i = existing.length; i < n; i++)
      if (rng() < bossChance && bossCount < maxBoss) bossCount++;
    bossCount = Math.max(minBoss, bossCount);
    selected.push(
      ...shuffled(
        regular.filter((id) => !seed.includes(id)),
        rng,
      ).slice(0, n - bossCount - seedRegular),
    );
    selected.push(
      ...shuffled(
        boss.filter((id) => !seed.includes(id)),
        rng,
      ).slice(0, bossCount - seedBoss),
    );
  }
  if (selected.length !== REAL_POOL_SIZE)
    throw Error("후보 구성에 실패했습니다.");
  return shuffled(selected, rng);
}

export function drawPool(
  ids,
  cap,
  rng = Math.random,
  bossChance = BOSS_DRAW_CHANCE,
) {
  if (cap < minimumHP(ids))
    throw Error("HP 제한으로 편성할 수 없습니다.");
  for (let i = 0; i < 200; i++) {
    let a = quotaDraw(ids, rng, [], bossChance);
    if (minimumHP(a) <= cap) return a;
  }
  // Every quota and the BOSS cap is at least three; an affordable trio fits the quotas.
  const triples = validTrios([...new Set(ids)], cap);
  if (!triples.length) throw Error("HP 제한으로 편성할 수 없습니다.");
  const seed = triples[Math.floor(rng() * triples.length)].ids;
  return quotaDraw(ids, rng, seed, bossChance);
}

export function autoTeam(
  ids,
  cap,
  model,
  level,
  rng = Math.random,
  options = {},
) {
  if (model === "v4") return autoTeam4(ids, cap, level, rng, options);
  let observed =
    model === "v31" && level !== "easy" && rng() < 0.7
      ? observedLineup(cap, rng, ids)
      : null;
  if (observed) return observed;
  let pool = validTrios(ids, cap).sort((a, b) => b.score - a.score);
  if (!pool.length) throw Error("편성 가능한 팀이 없습니다.");
  let range =
      level === "easy"
        ? pool.length
        : Math.min(pool.length, level === "hard" ? 100 : 500),
    team = pool[Math.floor(rng() * range)].ids;
  let order = [0, 1, 2].sort((a, b) => formationCharacter(team[b]).hp - formationCharacter(team[a]).hp);
  return [team, rng() < 0.8 ? order[0] : order[Math.floor(rng() * 3)]];
}

export const isBossId = (id) => C(id).tier === "BOSS";

export function teamScore4(ids) {
  let ds = ids.map(formationCharacter),
    maxHP = Math.max(...ds.map((d) => d.hp));
  let attack = (d) =>
    d.skills[2].damage -
    d.recoil * 0.65 +
    Math.max(d.skills[0].damage, d.skills[1].damage) * 0.28;
  let main = ds.slice().sort((a, b) => attack(b) - attack(a))[0];
  let room = Math.max(
    0,
    ...ds.map((d) =>
      d.next >= 0
        ? Math.min(
            8000,
            (C(d.next).hp - d.hp) * 0.55 +
              (C(d.next).skills[2].damage - d.skills[2].damage) * 0.65,
          )
        : 0,
    ),
  );
  let shield = Math.min(...ds.map((d) => d.hp));
  return (
    ds.reduce((n, d) => n + d.hp, 0) * 0.58 +
    ds.reduce((n, d) => n + attack(d) * 0.52, 0) +
    attack(main) * 0.68 +
    maxHP * 0.22 +
    room +
    Math.max(0, maxHP - shield) * 0.11
  );
}

export function formationOpponents4(cap, mode, rng, count) {
  let all = rosterFor(mode),
    pool = validTrios(all, cap)
      .map((r) => ({ ...r, score: teamScore4(r.ids) }))
      .sort((a, b) => b.score - a.score);
  if (!pool.length) return [];
  let out = [],
    used = new Set();
  let boss = pool.filter((r) => r.ids.some(isBossId)),
    normal = pool.filter((r) => !r.ids.some(isBossId));
  for (let i = 0; i < count; i++) {
    let source =
      i % 3 === 1 && boss.length
        ? boss
        : i % 3 === 2 && normal.length
          ? normal
          : pool;
    let near = source.slice(
        0,
        Math.min(
          source.length,
          Math.max(8, Math.ceil(source.length * 0.025)),
        ),
      ),
      r = pick(near, rng);
    if (used.has(r.ids.join(",")))
      r = near.find((x) => !used.has(x.ids.join(","))) || r;
    used.add(r.ids.join(","));
    let strongest = r.ids
      .map((id, j) => ({ j, hp: formationCharacter(id).hp }))
      .sort((a, b) => b.hp - a.hp)[0].j;
    out.push({
      ids: r.ids,
      lead: i % 3 === 2 ? (strongest + 1) % 3 : strongest,
    });
  }
  return out;
}

export function formationActions4(g, s) {
  let p = g.p[s],
    q = g.p[1 - s],
    c = active(p),
    e = active(q),
    out = [];
  let add = (items, skill) => {
    let a = { items, skill };
    if (!validate(p, a)) out.push(a);
  };
  let basic =
    Math.max(C(c.id).skills[0].damage, C(c.id).skills[1].damage) ===
    C(c.id).skills[1].damage
      ? 1
      : 0;
  add([], basic);
  add([], 2);
  if (p.used < 4) {
    if (c.hp < max(c) * 0.72) add(["big"], null);
    if (maxHit4(q) >= c.hp * 0.52) add(["tele"], null);
    for (let k of ["small", "kai", "room", "dbl"]) {
      if (k === "small" && c.hp > max(c) * 0.88) continue;
      if (!itemError(p, [], k)) {
        add([k], basic);
        add([k], 2);
      }
    }
    for (let it of [
      ["small", "kai"],
      ["room", "kai"],
      ["kai", "dbl"],
    ])
      if (!itemError(p, [], it[0]) && !itemError(p, [it[0]], it[1]))
        add(it, 2);
  }
  // Ordinary switches are considered when the current combatant is threatened.
  if (c.hp <= maxHit4(q) || p.lastSwap === false)
    for (let i = 0; i < p.team.length; i++)
      if (i !== p.active && p.team[i].hp > 0)
        out.push({ swap: i, items: [], skill: null });
  return rankFast4(g, s, out)
    .slice(0, 3)
    .map((x) => x.a);
}

export function formationTrial4(team, lead, enemy, index, depth) {
  return withFormationStats(() => {
    let g = makeGame(team, enemy.ids, lead, enemy.lead, index % 2 === 0);
    for (let t = 0; t < depth && g.winner === null; t++) {
      advance4(g);
      let a = formationActions4(g, 0),
        b = formationActions4(g, 1);
      let states = a.map((x) => b.map((y) => pair(g, 0, x, y))),
        M = states.map((row) => row.map((h) => position4(h, 0)));
      let sol = mixedSolve(M, 16);
      let i = sol.a.indexOf(Math.max(...sol.a)),
        j = sol.b.indexOf(Math.max(...sol.b));
      g = states[i][j];
    }
    return position4(g, 0);
  });
}

export function autoTeam4(ids, cap, level, rng = Math.random, options = {}) {
  let ranked = validTrios(ids, cap)
    .map((r) => ({ ...r, score: teamScore4(r.ids) }))
    .sort((a, b) => b.score - a.score);
  if (!ranked.length) throw Error("편성 가능한 팀이 없습니다.");
  if (level === "easy") {
    let team = pick(
      ranked.slice(0, Math.min(400, ranked.length)),
      rng,
    ).ids;
    return [team, pick([0, 1, 2], rng)];
  }
  let boss = ranked.filter((r) => r.ids.some(isBossId)),
    plain = ranked.filter((r) => !r.ids.some(isBossId)),
    candidates = [],
    used = new Set();
  let add = (r) => {
    if (r && !used.has(r.ids.join(","))) {
      used.add(r.ids.join(","));
      candidates.push(r);
    }
  };
  for (let r of ranked.slice(0, level === "hard" ? 4 : 3)) add(r);
  for (let r of boss.slice(0, level === "hard" ? 4 : 2)) add(r);
  for (let r of plain.slice(0, 2)) add(r);
  // Add varied main fighters rather than many near-identical top combinations.
  for (let r of ranked.slice(0, 80)) {
    if (candidates.length >= (level === "hard" ? 10 : 6)) break;
    let lead = r.ids.reduce((a, b) =>
      formationCharacter(a).skills[2].damage >= formationCharacter(b).skills[2].damage ? a : b,
    );
    if (!candidates.some((x) => x.ids.includes(lead))) add(r);
  }
  let mode = options.mode || (ids.some(isBossId) ? "real" : "practice"),
    enemyCap = options.enemyCap ?? cap;
  let worlds = formationOpponents4(
    enemyCap,
    mode,
    rng,
    level === "hard" ? 3 : 2,
  );
  let scored = [];
  for (let r of candidates) {
    for (let lead = 0; lead < 3; lead++) {
      let values = worlds.map((e, i) =>
        formationTrial4(r.ids, lead, e, i, level === "hard" ? 5 : 4),
      );
      let value = values.length
        ? values.reduce((z, x) => z + x, 0) / values.length
        : 0;
      let floor = values.length ? Math.min(...values) : 0;
      // Limit the influence of an approximate rollout's terminal result.
      let metric =
        0.65 * Math.tanh(value / 45000) +
        0.15 * Math.tanh(floor / 45000) +
        0.2 * (r.score / ranked[0].score);
      scored.push({
        ids: r.ids,
        lead,
        value: metric,
        proxy: value,
        score: r.score,
        boss: r.ids.some(isBossId),
      });
    }
  }
  scored.sort((a, b) => b.value - a.value);
  let best = scored[0],
    competitive = scored.filter(
      (x) =>
        x.boss &&
        x.score >= ranked[0].score * 0.9 &&
        x.value >= best.value - 0.18,
    );
  // In the hard mode prefer a competitive BOSS lineup 85% of the time.
  // When no such lineup exists, don't sacrifice the team's performance.
  let wantBoss =
    competitive.length && rng() < (level === "hard" ? 0.85 : 0.6);
  let choices = wantBoss ? competitive : scored;
  let top = choices
    .filter(
      (x) =>
        x.value >= choices[0].value - (level === "hard" ? 0.025 : 0.065),
    )
    .slice(0, level === "hard" ? 3 : 5);
  let row = pick(top, rng);
  if (options.diagnostics)
    Object.assign(options.diagnostics, {
      competitiveBoss: competitive.length > 0,
      preferBoss: !!wantBoss,
      selectedBoss: row.boss,
      teams: candidates.length,
      worlds: worlds.length,
      proxy: row.proxy,
    });
  return [row.ids, row.lead];
}
