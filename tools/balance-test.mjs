#!/usr/bin/env node
/**
 * Balance testing for the local trainer. No browser, no network, no changes to
 * the production engine or character data file. Experimental characters exist
 * only in this Node process.
 */
import { writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, resolve as pathResolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { performance } from "node:perf_hooks";

// Edit these trial values to test new candidates: hp, weak, medium, strong, recoil.
const VARIANTS = {
  A: [50000, 12000, 19000, 29000, 4000],
  B: [50000, 12000, 19500, 31000, 4500],
  C: [50000, 12000, 20000, 32000, 4500],
  D: [50000, 11000, 18000, 33000, 5000],
  E: [45000, 10000, 18000, 28000, 4000],
  F: [46000, 12500, 21000, 32000, 4500],
  G: [44000, 13000, 22000, 33000, 5500],
  H: [40000, 14000, 23000, 35000, 6500],
  I: [28000, 12500, 21000, 33000, 2500],
};
const help = `밸런스 자동 대전 v1.0
node tools/balance-test.mjs [옵션]
  --mode fixed|cap|draw|all   기본 cap
  --variants A,B,C,D,E       기본 E,D (draw/all은 정확히 두 개)
  --games 10                 각 조건당 경기 수 (양쪽 위치를 교대하므로 짝수)
  --caps 70000,80000,90000    기본 90000
  --opponents 베지트 블루,오지터 블루,비루스   기본 이 세 명
  --opponents hidden:D      다른 실험용 후보와 직접 비교 (fixed/cap)
  --model v4|v31|v2          기본 v4 (실전과 동일)
  --level easy|normal|hard   기본 hard
  --seed 20261228            재현 가능한 난수 시드
  --style random|balanced|pressure|preserve   기본 random
  --max-turns 100            무승부가 아니라 미종료로 집계
  --csv balance-results.csv  집계 CSV 저장 (지정 시에만)
  --root /path/to/project    프로젝트 루트 (기본 tools/의 상위 경로)
  --help
fixed: 동일 지원 캐릭터, 주력 비교; cap: 같은 HP 상한, 각 팀 독립 편성.
draw: S15/A5/B5/C5·BOSS 5% 실제 후보 추첨, 히든 정보 차단 편성.
all: 세 방식 모두 실행. 실제 대전 판단은 기존 chooseAI/resolve 사용.
`;

// 명령어 이거 복붙해서 하면 됨 세부 항목은 위에 내용 참고
// node tools/balance-test.mjs \
//   --mode cap \
//   --variants E,I \
//   --caps 70000,80000,90000 \
//   --games 10 \
//   --csv hidden-balance2.csv

function parse(argv) {
  const o = {
    mode: "cap",
    variants: "E,D",
    games: "10",
    caps: "90000",
    opponents: "베지트 블루,오지터 블루,비루스",
    model: "v4",
    level: "hard",
    seed: "20261228",
    style: "random",
    "max-turns": "100",
    csv: null,
    root: fileURLToPath(new URL("../", import.meta.url)),
  };
  if (argv.includes("--help") || argv.includes("-h")) return null;
  for (let i = 0; i < argv.length; i += 2) {
    const k = argv[i].slice(2);
    if (
      !argv[i].startsWith("--") ||
      !Object.hasOwn(o, k) ||
      argv[i + 1] === undefined ||
      argv[i + 1].startsWith("--")
    )
      throw Error("잘못된 옵션: " + argv[i]);
    o[k] = argv[i + 1];
  }
  for (const [k, min, max] of [
    ["games", 2, 1000000],
    ["seed", 0, 4294967295],
    ["max-turns", 1, 10000],
  ]) {
    o[k] = Number(o[k]);
    if (!Number.isSafeInteger(o[k]) || o[k] < min || o[k] > max)
      throw Error(k + " 범위: " + min + "~" + max);
  }
  if (o.games % 2) throw Error("--games는 짝수여야 합니다.");
  for (const [k, values] of Object.entries({
    mode: ["fixed", "cap", "draw", "all"],
    model: ["v4", "v31", "v2"],
    level: ["easy", "normal", "hard"],
    style: ["random", "balanced", "pressure", "preserve"],
  }))
    if (!values.includes(o[k]))
      throw Error(k + " 허용값: " + values.join(", "));
  const list = (s) => [...new Set(s.split(",").map((v) => v.trim()))];
  o.variants = list(o.variants);
  if (o.variants.some((v) => !Object.hasOwn(VARIANTS, v)))
    throw Error("지원하는 후보: " + Object.keys(VARIANTS).join(","));
  if (["draw", "all"].includes(o.mode) && o.variants.length !== 2)
    throw Error("draw/all은 서로 다른 후보 2개를 지정하세요.");
  o.caps = list(o.caps).map(Number);
  if (o.caps.some((v) => !Number.isSafeInteger(v) || v <= 0))
    throw Error("HP 제한은 양의 정수여야 합니다.");
  o.opponents = list(o.opponents);
  if (o.csv && existsSync(pathResolve(o.csv)))
    throw Error("CSV 파일이 이미 있습니다. 새 파일명을 지정하세요.");
  return o;
}
const rngFrom = (initial) => {
  let s = initial >>> 0;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
};
function seedFor(...parts) {
  let h = 2166136261;
  for (const ch of parts.join("|"))
    h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}
const pick = (arr, rng) => arr[Math.floor(rng() * arr.length)];
const sum = (a) => a.reduce((n, v) => n + v, 0);
const round = (n, d = 2) => (Number.isFinite(n) ? Number(n.toFixed(d)) : null);
const csvCell = (v) => '"' + String(v ?? "").replaceAll('"', '""') + '"';
const itemKeys = ["big", "small", "kai", "tele", "room", "dbl"];
const styles = ["balanced", "pressure", "preserve"];

async function main(o) {
  const imp = (rel) => import(pathToFileURL(pathResolve(o.root, rel)).href);
  const { CHARACTERS } = await imp("js/data/characters.js");
  const { C, active, makeGame, resolve, deploy } =
    await imp("js/core/battle.js");
  const { lineupError, validate } = await imp("js/core/rules.js");
  const { chooseAI } = await imp("js/ai/index.js");
  const { deployChoice, learnPublic } = await imp("js/ai/common.js");
  const { drawPool, BOSS_DRAW_CHANCE, teamScore4 } =
    await imp("js/core/roster.js");
  if (!Array.isArray(CHARACTERS) || CHARACTERS.some((c, i) => c.id !== i))
    throw Error(
      "이 도구는 v0.6.0처럼 id와 배열 인덱스가 일치하는 데이터 형식이 필요합니다.",
    );
  const original = CHARACTERS.slice();
  if (original.some((c) => c.hidden === true))
    throw Error(
      "기존에 hidden:true 캐릭터가 있습니다. 실험용 후보만 비교하려면 히든 추가 전 프로젝트에서 실행하세요.",
    );
  const bosses = original.filter((c) => c.tier === "BOSS");
  if (!bosses.length) throw Error("기존 BOSS 데이터가 필요합니다.");
  const normal = original.filter((c) => c.tier !== "BOSS").map((c) => c.id);
  const minSupport = sum(
    normal
      .map((id) => C(id).hp)
      .sort((a, b) => a - b)
      .slice(0, 2),
  );
  const opps =
    o.mode === "draw"
      ? []
      : o.opponents.map((name) => {
          if (name.startsWith("hidden:")) {
            const v = name.slice(7);
            if (!Object.hasOwn(VARIANTS, v))
              throw Error("존재하지 않는 후보: " + v);
            return { name: "히든 " + v, variant: v };
          }
          const c = bosses.find((c) => c.name === name);
          if (!c) throw Error("기존 BOSS 이름을 찾지 못했습니다: " + name);
          return c;
        });
  // Shared formation view: same HP and stats for every experimental hidden ID.
  // Actual hidden HP is used only by lineupError / HP cap checks.
  const mean = (fn) => Math.round(sum(bosses.map(fn)) / bosses.length);
  const proxy = {
    hp: mean((c) => c.hp),
    recoil: mean((c) => c.recoil),
    next: -1,
    skills: [0, 1, 2].map((i) => ({ damage: mean((c) => c.skills[i].damage) })),
  };
  const trialIds = {};
  const makeTrial = (v, id) => {
    const [hp, weak, medium, strong, recoil] = VARIANTS[v];
    if (
      !Number.isSafeInteger(hp) ||
      hp <= 0 ||
      [weak, medium, strong, recoil].some(
        (x) => !Number.isSafeInteger(x) || x < 0,
      )
    )
      throw Error("후보 수치 오류: " + v);
    return {
      id,
      name: "히든 " + v,
      tier: "BOSS",
      hp,
      next: -1,
      recoil,
      recoilEstimated: false,
      hidden: true,
      image: "hidden.png",
      source: "밸런스 테스트 임시 데이터",
      skills: [weak, medium, strong].map((damage, i) => ({
        name: ["약공격", "중공격", "강공격"][i],
        damage,
        estimated: true,
        source: "테스트",
      })),
    };
  };
  // Fixed/cap tests evaluate one candidate at a time: other experimental characters
  // must not enter the opponent inference pool and influence its decisions.
  function installTrials(vs) {
    CHARACTERS.splice(original.length);
    for (const k of Object.keys(trialIds)) delete trialIds[k];
    for (const v of vs) {
      const id = CHARACTERS.length;
      trialIds[v] = id;
      CHARACTERS.push(makeTrial(v, id));
    }
  }
  const isTrial = (id) => id >= original.length;
  const publicCard = (id) => (isTrial(id) ? proxy : C(id));
  const attackScore = (d) =>
    d.skills[2].damage -
    d.recoil * 0.65 +
    Math.max(d.skills[0].damage, d.skills[1].damage) * 0.28;
  // Formation heuristic only, deliberately no oracle access to actual hidden power or HP.
  function blindScore(ids) {
    if (!ids.some(isTrial)) return teamScore4(ids);
    const ds = ids.map(publicCard),
      hp = ds.map((c) => c.hp),
      atk = ds.map(attackScore);
    const room = Math.max(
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
    return (
      sum(hp) * 0.58 +
      sum(atk) * 0.52 +
      Math.max(...atk) * 0.68 +
      Math.max(...hp) * 0.22 +
      room +
      (Math.max(...hp) - Math.min(...hp)) * 0.11
    );
  }
  function trios(pool, cap, required = null) {
    let rows = [];
    if (required !== null) {
      const others = pool.filter((id) => id !== required);
      for (let i = 0; i < others.length; i++)
        for (let j = i + 1; j < others.length; j++) {
          const ids = [required, others[i], others[j]];
          if (!lineupError(ids, cap))
            rows.push({ ids, score: blindScore(ids) });
        }
    } else {
      for (let i = 0; i < pool.length; i++)
        for (let j = i + 1; j < pool.length; j++)
          for (let k = j + 1; k < pool.length; k++) {
            const ids = [pool[i], pool[j], pool[k]];
            if (!lineupError(ids, cap))
              rows.push({ ids, score: blindScore(ids) });
          }
    }
    return rows.sort((a, b) => b.score - a.score);
  }
  function fromRows(rows, rng, forceLead = false) {
    if (!rows.length) return null;
    const n = { easy: 400, normal: 20, hard: 5 }[o.level];
    const team = pick(rows.slice(0, n), rng).ids.slice();
    // Only the surrogate is used when comparing an unexposed hidden lead.
    const lead = forceLead
      ? 0
      : o.level === "easy"
        ? Math.floor(rng() * 3)
        : team
            .map((id, i) => ({
              i,
              score: publicCard(id).hp + attackScore(publicCard(id)) * 0.65,
            }))
            .sort((a, b) => b.score - a.score)[0].i;
    return { team, lead };
  }
  const freshStats = () => ({
    damage: 0,
    recoil: 0,
    kills: 0,
    swaps: 0,
    dodged: 0,
    healBig: 0,
    healSmall: 0,
    hiddenDamage: 0,
    hiddenKills: 0,
    items: Object.fromEntries(itemKeys.map((k) => [k, 0])),
  });
  const totalHp = (p) => sum(p.team.map((c) => c.hp));
  const initialHp = (team) => sum(team.map((id) => C(id).hp));
  function fight(a, b, cap, seed, reverse) {
    const teams = reverse ? [b, a] : [a, b],
      meta = rngFrom(seedFor(seed, "meta"));
    let g = makeGame(
      teams[0].team,
      teams[1].team,
      teams[0].lead,
      teams[1].lead,
      meta() < 0.5,
    );
    g.config = {
      mode: "real",
      caps: [cap, cap],
      model: o.model,
      level: o.level,
      style: o.style,
      enemyInfo: "full",
      tie: "random",
    };
    g.aiStyle = o.style === "random" ? pick(styles, meta) : o.style;
    g.habits = [{}, {}];
    g.habits4 = [{}, {}];
    const opening = g.first,
      stats = [freshStats(), freshStats()];
    const rand = [0, 1].map((s) =>
      rngFrom(seedFor(seed, "battle", reverse ? 1 - s : s)),
    );
    let turns = 0;
    while (g.winner === null && turns < o["max-turns"]) {
      // Mirror deployment order so neither labelled team enjoys a fixed side advantage.
      for (const s of [1, 0]) {
        if (active(g.p[s]).hp === 0) deploy(g, s, deployChoice(g, s));
      }
      // Both actions are selected from precisely the same pre-turn state.
      const a2 = [0, 1].map((s) => {
        const save = Math.random;
        Math.random = rand[s];
        try {
          return chooseAI(g, s, o.level, { rng: rand[s] });
        } finally {
          Math.random = save;
        }
      });
      for (let s = 0; s < 2; s++) {
        const e = validate(g.p[s], a2[s]);
        if (e)
          throw Error(
            "AI 행동 오류: seed=" +
              seed +
              " turn=" +
              g.turn +
              " side=" +
              s +
              " " +
              e,
          );
      }
      const before = g;
      g = resolve(g, a2);
      learnPublic(g, g.events, before);
      turns++;
      for (const e of g.events) {
        if (e.s !== 0 && e.s !== 1) continue;
        const t = stats[e.s],
          hidden = isTrial(active(g.p[e.s]).baseId);
        if (e.type === "attack") {
          t.damage += e.hit || 0;
          t.recoil += e.recoil || 0;
          t.dodged += Number(Boolean(e.dodged));
          if (hidden) t.hiddenDamage += e.hit || 0;
        }
        if (e.type === "kill") {
          t.kills++;
          if (hidden) t.hiddenKills++;
        }
        if (e.type === "switch") t.swaps++;
        if (e.type === "item") {
          t.items[e.item]++;
          if (e.item === "big") t.healBig += e.heal || 0;
          if (e.item === "small") t.healSmall += e.heal || 0;
        }
      }
      for (const p of g.p) {
        if (p.used > 4 || p.team.some((c) => c.hp < 0 || c.hp > C(c.id).hp))
          throw Error("전투 상태 검증 실패: " + seed);
      }
    }
    const sides = g.p.map((p, s) => ({
      initial: initialHp(teams[s].team),
      hp: totalHp(p),
      alive: p.team.filter((c) => c.hp > 0).length,
      first: opening === s,
      win: g.winner === null ? null : g.winner === s,
      hidden: teams[s].team.filter(isTrial),
      seen: p.team
        .filter((c) => isTrial(c.baseId) && c.seen)
        .map((c) => c.baseId),
      ...stats[s],
    }));
    return { turns, sides: reverse ? sides.reverse() : sides };
  }
  function accumulator(mode, variant, opponent, cap) {
    return {
      mode,
      variant,
      opponent,
      cap,
      games: 0,
      wins: 0,
      losses: 0,
      unfinished: 0,
      firstGames: 0,
      firstWins: 0,
      secondGames: 0,
      secondWins: 0,
      turns: 0,
      ownHp: 0,
      enemyHp: 0,
      winHp: 0,
      winAlive: 0,
      damage: 0,
      enemyDamage: 0,
      recoil: 0,
      kills: 0,
      swaps: 0,
      dodged: 0,
      healBig: 0,
      healSmall: 0,
      hiddenDamage: 0,
      hiddenKills: 0,
      shown: 0,
      selected: 0,
      deployed: 0,
      scanned: 0,
      items: Object.fromEntries(itemKeys.map((k) => [k, 0])),
    };
  }
  function record(r, result, side = 0, track = null) {
    const a = result.sides[side],
      b = result.sides[1 - side];
    r.games++;
    r.turns += result.turns;
    if (a.win === null) r.unfinished++;
    else {
      r[a.win ? "wins" : "losses"]++;
      if (a.first) {
        r.firstGames++;
        r.firstWins += Number(a.win);
      } else {
        r.secondGames++;
        r.secondWins += Number(a.win);
      }
      if (a.win) {
        r.winHp += a.hp;
        r.winAlive += a.alive;
      }
    }
    r.ownHp += a.initial;
    r.enemyHp += b.initial;
    r.enemyDamage += b.damage;
    for (const k of [
      "damage",
      "recoil",
      "kills",
      "swaps",
      "dodged",
      "healBig",
      "healSmall",
      "hiddenDamage",
      "hiddenKills",
    ])
      r[k] += a[k];
    for (const k of itemKeys) r.items[k] += a.items[k];
    if (track !== null) {
      r.selected += Number(a.hidden.includes(track));
      r.deployed += Number(a.seen.includes(track));
    }
  }
  const pct = (n, d) => (d ? round((n / d) * 100) : null),
    avg = (n, d) => (d ? round(n / d) : null);
  function report(r) {
    return {
      mode: r.mode,
      variant: r.variant,
      opponent: r.opponent,
      cap: r.cap,
      games: r.games,
      wins: r.wins,
      losses: r.losses,
      unfinished: r.unfinished,
      winPct: pct(r.wins, r.wins + r.losses),
      firstWinPct: pct(r.firstWins, r.firstGames),
      firstGames: r.firstGames,
      secondWinPct: pct(r.secondWins, r.secondGames),
      secondGames: r.secondGames,
      avgTurns: avg(r.turns, r.games),
      avgInitialHP: avg(r.ownHp, r.games),
      avgEnemyInitialHP: avg(r.enemyHp, r.games),
      avgWinnerHP: avg(r.winHp, r.wins),
      avgWinnerAlive: avg(r.winAlive, r.wins),
      avgDamage: avg(r.damage, r.games),
      avgEnemyDamage: avg(r.enemyDamage, r.games),
      avgRecoil: avg(r.recoil, r.games),
      avgKills: avg(r.kills, r.games),
      avgSwaps: avg(r.swaps, r.games),
      avgDodgedAttacks: avg(r.dodged, r.games),
      avgBigHeal: avg(r.healBig, r.games),
      avgSmallHeal: avg(r.healSmall, r.games),
      avgHiddenDamage: avg(r.hiddenDamage, r.games),
      avgHiddenKills: avg(r.hiddenKills, r.games),
      drawSides: r.scanned,
      appearancePct: pct(r.shown, r.scanned),
      selectionPct: pct(r.selected, r.scanned),
      selectionGivenAppearancePct: pct(r.selected, r.shown),
      deploymentGivenSelectionPct: pct(r.deployed, r.selected),
      ...Object.fromEntries(
        itemKeys.map((k) => ["avgItem_" + k, avg(r.items[k], r.games)]),
      ),
    };
  }
  const started = performance.now(),
    reports = [];
  function progress(r, i) {
    process.stderr.write(
      "\r" +
        r.mode +
        " " +
        r.variant +
        " vs " +
        r.opponent +
        " / " +
        r.cap +
        ": " +
        i +
        "/" +
        o.games +
        " (" +
        round((performance.now() - started) / 1000, 1) +
        "초)   ",
    );
  }
  function done(r) {
    process.stderr.write("\n");
    reports.push(report(r));
  }
  for (const mode of o.mode === "all" ? ["fixed", "cap", "draw"] : [o.mode]) {
    if (mode === "draw") {
      installTrials(o.variants);
      for (const cap of o.caps) {
        const r = accumulator(mode, "팀 A 참고", "무작위", cap);
        const variants = o.variants.map((v) =>
          accumulator(mode, v, "히든 미편성 상대만", cap),
        );
        const eligible = CHARACTERS.map((c) => c.id);
        for (let i = 0; i < o.games; i += 2) {
          const seed = seedFor(o.seed, mode, cap, i / 2),
            rng = rngFrom(seed);
          const pools = [
            drawPool(eligible, cap, rng, BOSS_DRAW_CHANCE),
            drawPool(eligible, cap, rng, BOSS_DRAW_CHANCE),
          ];
          const teams = pools.map((pool) => fromRows(trios(pool, cap), rng));
          if (teams.some((t) => !t))
            throw Error("추첨 후보에 편성 가능한 팀 없음.");
          for (let flip = 0; flip < 2; flip++) {
            const result = fight(teams[0], teams[1], cap, seed, Boolean(flip));
            record(r, result);
            for (let side = 0; side < 2; side++)
              for (const vr of variants) {
                const id = trialIds[vr.variant],
                  me = result.sides[side],
                  other = result.sides[1 - side];
                vr.scanned++;
                vr.shown += Number(pools[side].includes(id));
                vr.selected += Number(me.hidden.includes(id));
                vr.deployed += Number(me.seen.includes(id));
                // Conditional win rate avoids mirrored hidden-vs-hidden games inflating the denominator.
                if (me.hidden.includes(id) && other.hidden.length === 0)
                  record(vr, result, side);
              }
            progress(r, i + flip + 1);
          }
        }
        done(r);
        for (const vr of variants) reports.push(report(vr));
      }
      continue;
    }
    for (const v of o.variants) {
      for (const cap of o.caps)
        for (const opponent of opps) {
          installTrials(
            opponent.variant && opponent.variant !== v
              ? [v, opponent.variant]
              : [v],
          );
          const id = trialIds[v],
            opp = opponent.variant
              ? { ...opponent, id: trialIds[opponent.variant] }
              : opponent;
          const r = accumulator(mode, v, opp.name, cap);
          const candidateRows = trios(normal, cap, id);
          const opponentRows =
            mode === "cap" ? trios(normal, cap, opp.id) : null;
          const rows =
            mode === "fixed"
              ? candidateRows.filter(
                  (x) => !lineupError([opp.id, ...x.ids.slice(1)], cap),
                )
              : candidateRows;
          if (!rows.length || (mode === "cap" && !opponentRows.length)) {
            console.log(
              "건너뜀:",
              mode,
              v,
              opp.name,
              cap,
              "편성 불가 (최소 지원 HP " + minSupport + ")",
            );
            reports.push(report(r));
            continue;
          }
          for (let i = 0; i < o.games; i += 2) {
            // Same scenario seed across variants enables matched comparison when they share HP.
            const seed = seedFor(o.seed, mode, cap, opp.name, i / 2),
              rng = rngFrom(seed);
            const a = fromRows(rows, rng, mode === "fixed");
            const b =
              mode === "fixed"
                ? { team: [opp.id, ...a.team.slice(1)], lead: 0 }
                : fromRows(opponentRows, rng);
            for (let flip = 0; flip < 2; flip++) {
              const result = fight(a, b, cap, seed, Boolean(flip));
              record(r, result, 0, id);
              progress(r, i + flip + 1);
            }
          }
          done(r);
        }
    }
  }
  console.log("\n=== 집계 (승률: 종료 경기 기준, 미종료 별도) ===");
  console.table(
    reports.map((r) => ({
      mode: r.mode,
      후보: r.variant,
      상대: r.opponent,
      HP: r.cap,
      경기: r.games,
      승: r.wins,
      패: r.losses,
      미종료: r.unfinished,
      "승률%": r.winPct,
      평균턴: r.avgTurns,
      "평균 승리HP": r.avgWinnerHP,
      "평균 큰선두 회복": r.avgBigHeal,
      "등장률%": r.appearancePct,
      "선택률%": r.selectionPct,
    })),
  );
  // More detailed aggregate columns are kept in CSV, never per-turn logs.
  if (o.csv) {
    const target = pathResolve(o.csv);
    mkdirSync(dirname(target), { recursive: true });
    const fields = Object.keys(reports[0]);
    writeFileSync(
      target,
      "\ufeff" +
        [
          fields.map(csvCell).join(","),
          ...reports.map((r) => fields.map((k) => csvCell(r[k])).join(",")),
        ].join("\r\n") +
        "\r\n",
      { flag: "wx" },
    );
    console.log("CSV 저장:", target);
  }
  console.log(
    "총 소요:",
    round((performance.now() - started) / 1000, 1),
    "초 / seed:",
    o.seed,
  );
}
try {
  const options = parse(process.argv.slice(2));
  if (options) await main(options);
  else console.log(help);
} catch (e) {
  console.error("\n오류:", e.message);
  process.exitCode = 1;
}
