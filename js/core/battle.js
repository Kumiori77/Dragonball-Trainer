import { ITEMS } from "../data/items.js";
import { CHARACTERS, formationCharacter } from "../data/characters.js";
import { lineupError, validate } from "./rules.js";

export const keys = Object.keys(ITEMS);

let formationDepth = 0;
export const C = (id) => formationDepth ? formationCharacter(id) : CHARACTERS[id];

// Only for synchronous AI lineup simulations; never for actual battles.
export function withFormationStats(fn) {
  formationDepth++;
  try { return fn(); }
  finally { formationDepth--; }
}

export const cp = (x) => JSON.parse(JSON.stringify(x));

export const active = (p) => p.team[p.active];

export const alive = (p) => p.team.filter((c) => c.hp > 0).length;

export const low = (c) => ["A", "B", "C"].includes(C(c.id).tier);

export const max = (c) => C(c.id).hp;

export const recoil = (c, k) => (k === 2 ? C(c.id).recoil : 0);

export function player(ids, lead) {
  let error = lineupError(ids);
  if (error) throw Error(error);
  if (!Number.isInteger(lead) || lead < 0 || lead >= 3)
    throw Error("선봉 선택 오류");
  return {
    team: ids.map((id) => ({
      id,
      baseId: id,
      hp: C(id).hp,
      aw: false,
      seen: false,
    })),
    active: lead,
    used: 0,
    inv: Object.fromEntries(keys.map((k) => [k, 4])),
    kai: false,
    tele: false,
    dbl: false,
    lastSwap: false,
    bigStreak: 0,
  };
}

export function makeGame(a, b, al, bl, tie = true) {
  let p = [player(a, al), player(b, bl)];
  p.forEach((x) => (active(x).seen = true));
  return {
    p,
    turn: 1,
    first:
      max(active(p[0])) === max(active(p[1]))
        ? tie
          ? 0
          : 1
        : max(active(p[0])) < max(active(p[1]))
          ? 0
          : 1,
    winner: null,
    events: [],
    pending: false,
  };
}

export function event(g, s, text, type = "info", extra = {}) {
  g.events.push({ turn: g.turn, s, text, type, ...extra });
}

export function applyItem(p, k) {
  let c = active(p);
  if (k === "big") c.hp = max(c);
  if (k === "small")
    c.hp = Math.min(max(c), c.hp + Math.round(max(c) * 0.3));
  if (k === "kai") p.kai = true;
  if (k === "tele") p.tele = true;
  if (k === "dbl") p.dbl = true;
  if (k === "room") {
    let n = C(c.id).next;
    c.hp += C(n).hp - max(c);
    c.id = n;
    c.aw = true;
  }
  p.inv[k]--;
  p.used++;
}

export function resolve(g, actions, fast = false, onEvent = null) {
  if (g.winner !== null || g.pending) throw Error("현재 행동 처리 불가");
  if (!fast)
    for (let s = 0; s < 2; s++) {
      let e = validate(g.p[s], actions[s]);
      if (e) throw Error(e);
    }
  let h = cp(g);
  h.events = [];
  const emit = (side, text, type, extra = {}) => {
    event(h, side, text, type, extra);
    if (onEvent) onEvent(cp(h.events.at(-1)), cp(h.p));
  };
  let order = [g.first, 1 - g.first];
  for (let s of order) {
    let p = h.p[s],
      a = actions[s];
    p.lastSwap = a.swap != null;
    p.bigStreak = (a.items || []).includes("big")
      ? (p.bigStreak || 0) + 1
      : 0;
    if (a.swap != null) {
      p.active = a.swap;
      const c = active(p), hiddenReveal = C(c.id).hidden && !c.seen;
      c.seen = true;
      emit(s, C(c.id).name + " 교체", "switch", { hiddenReveal: !!hiddenReveal });
    }
  }
  for (let s of order) {
    let p = h.p[s],
      a = actions[s];
    for (let k of a.items || []) {
      let c = active(p),
        before = c.hp,
        name = C(c.id).name;
      applyItem(p, k);
      emit(
        s,
        ITEMS[k] +
          " 사용" +
          (k === "room" ? " · " + name + " → " + C(c.id).name : ""),
        "item",
        { item: k, heal: c.hp - before },
      );
    }
    if (a.timeout) emit(s, "시간 초과", "timeout");
  }
  let small = actions.map((a) => (a.items || []).includes("small"));
  if (small[0] !== small[1]) order = small[0] ? [1, 0] : [0, 1];
  for (let s of order) {
    let p = h.p[s],
      q = h.p[1 - s],
      a = actions[s],
      c = active(p),
      d = active(q);
    if (a.skill == null) continue;
    let k = a.skill,
      skill = C(c.id).skills[k];
    if (c.hp <= 0 || d.hp <= 0) continue;
    if (c.hp <= recoil(c, k)) {
      emit(s, skill.name + " 공격 실패 (반동 HP 부족)", "fail");
      continue;
    }
    let times = p.dbl && low(c) ? 2 : 1;
    if (times === 2) p.dbl = false;
    for (let z = 0; z < times; z++) {
      if (c.hp <= recoil(c, k) || d.hp <= 0) {
        if (d.hp > 0)
          emit(s, "잔상권 추가 공격 실패 (반동 HP 부족)", "fail");
        break;
      }
      let boost = p.kai;
      p.kai = false;
      let damage = Math.round(skill.damage * (boost ? 1.3 : 1)),
        hit = 0,
        dodged = q.tele;
      if (dodged) {
        q.tele = false;
      } else {
        hit = Math.min(d.hp, damage);
        d.hp -= hit;
      }
      let r = recoil(c, k);
      c.hp -= r;
      emit(
        s,
        C(c.id).name +
          " · " +
          skill.name +
          (boost ? " [계왕권]" : "") +
          (z ? " [잔상권]" : "") +
          " → " +
          (dodged ? "회피!" : hit.toLocaleString() + " 피해"),
        "attack",
        {
          damage,
          hit,
          recoil: r,
          dodged,
          skill: k,
          boost,
          additional: z > 0,
        },
      );
      if (d.hp === 0) emit(s, C(d.id).name + " 처치!", "kill");
    }
  }
  if (!alive(h.p[0]) || !alive(h.p[1])) h.winner = !alive(h.p[0]) ? 1 : 0;
  else {
    h.turn++;
    h.first = 1 - g.first;
    h.pending = h.p.some((p) => active(p).hp === 0);
  }
  return h;
}

export function deploy(g, s, i) {
  let p = g.p[s];
  if (active(p).hp !== 0 || !p.team[i] || p.team[i].hp <= 0)
    throw Error("출전 불가");
  p.active = i;
  const c = active(p), hiddenReveal = C(c.id).hidden && !c.seen;
  c.seen = true;
  g.pending = g.p.some((q) => active(q).hp === 0);
  event(g, s, C(active(p).id).name + " 출전", "deploy", { hiddenReveal: !!hiddenReveal });
}
