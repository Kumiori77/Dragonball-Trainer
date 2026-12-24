import { C, active, applyItem, cp, keys, low, recoil } from "./battle.js";
import { ITEMS } from "../data/items.js";

export function lineupError(ids, limit = Infinity) {
  if (
    !Array.isArray(ids) ||
    ids.length !== 3 ||
    ids.some((id) => !Number.isInteger(id) || !C(id))
  )
    return "서로 다른 캐릭터 3명을 선택하세요.";
  if (new Set(ids).size !== 3)
    return "동일한 각성 단계의 캐릭터는 중복 출전할 수 없습니다.";
  if (ids.reduce((n, id) => n + C(id).hp, 0) > limit)
    return "팀 HP 제한을 초과했습니다.";
  return "";
}

export function itemError(p, items, k) {
  let c = active(p);
  if (!keys.includes(k)) return "알 수 없는 아이템";
  if (items.includes(k)) return "동일 아이템 중복 사용 불가";
  if (p.used + items.length >= 4 || !p.inv[k])
    return "아이템 사용권 부족";
  if (
    items.length &&
    (["big", "tele"].includes(k) ||
      items.some((x) => ["big", "tele"].includes(x)))
  )
    return "큰 선두와 순간이동은 단독 사용";
  let q = cp(p);
  items.forEach((x) => applyItem(q, x));
  c = active(q);
  if (["kai", "tele", "dbl"].includes(k) && q[k])
    return "이미 효과가 유지 중";
  if (k === "room" && (c.aw || C(c.id).next < 0)) return "각성 불가";
  if (k === "dbl" && !low(c)) return "A티어 이하만 사용 가능";
  return "";
}

export function preview(p, items) {
  let q = cp(p);
  items.forEach((k) => applyItem(q, k));
  return q;
}

export function validate(p, a) {
  if (a.swap != null)
    return !a.items?.length &&
      a.skill == null &&
      a.swap !== p.active &&
      p.team[a.swap]?.hp > 0
      ? ""
      : "교체 불가";
  let it = a.items || [];
  for (let i = 0; i < it.length; i++) {
    let e = itemError(p, it.slice(0, i), it[i]);
    if (e) return e;
  }
  if (a.skill == null)
    return a.timeout || it.some((k) => ["big", "tele"].includes(k))
      ? ""
      : "공격을 선택하세요";
  if (it.some((k) => ["big", "tele"].includes(k))) return "공격 불가";
  let c = active(preview(p, it));
  return Number.isInteger(a.skill) &&
    a.skill >= 0 &&
    a.skill < 3 &&
    c.hp > recoil(c, a.skill)
    ? ""
    : "공격 불가 (반동 HP 부족)";
}

export function actionName(p, a) {
  if (a.swap != null) return C(p.team[a.swap].id).name + " 교체";
  let q = preview(p, a.items || []);
  return [
    ...(a.items || []).map((k) => ITEMS[k]),
    a.skill == null
      ? a.timeout
        ? "시간 초과"
        : "공격 없음"
      : C(active(q).id).skills[a.skill].name,
  ].join(" + ");
}

export function actionsFor(p) {
  let out = [],
    c = active(p);
  p.team.forEach((x, i) => {
    if (i !== p.active && x.hp > 0)
      out.push({ swap: i, items: [], skill: null });
  });
  function walk(items) {
    let q = preview(p, items),
      d = active(q);
    if (items.some((k) => ["big", "tele"].includes(k)))
      out.push({ items, skill: null });
    else
      for (let k = 0; k < 3; k++) {
        if (d.hp > recoil(d, k)) out.push({ items, skill: k });
      }
    for (let k of keys) {
      if (items.length >= Math.min(4 - p.used, 4)) break;
      if (!itemError(p, items, k)) walk([...items, k]);
    }
  }
  walk([]);
  return out;
}

export function pendingItemError(p, items, skill, swap, k) {
  if (items.includes(k)) return "";
  if (swap != null) return "교체와 함께 사용할 수 없습니다.";
  if (skill != null && ["big", "tele"].includes(k))
    return "선택한 공격을 먼저 취소하세요.";
  return itemError(p, items, k);
}

export function cleanItems(p, items) {
  let out = [];
  for (let k of items) if (!itemError(p, out, k)) out.push(k);
  return out;
}

export function nextSelection(p, current, kind, value) {
  let a = {
    items: current.items.slice(),
    skill: current.skill ?? null,
    swap: current.swap ?? null,
    error: "",
  };
  const exclusive = (k) => ["big", "tele"].includes(k);
  const fail = (reason) => ({
    ...current,
    items: current.items.slice(),
    error: reason,
  });
  const canAttack = () => {
    let c = active(preview(p, a.items));
    return c.hp > recoil(c, a.skill);
  };
  if (kind === "skill") {
    if (a.skill === value) {
      a.skill = null;
      return a;
    }
    if (a.items.some(exclusive))
      return fail("선택한 아이템을 먼저 취소하세요.");
    a.swap = null;
    a.skill = value;
    if (
      !Number.isInteger(value) ||
      value < 0 ||
      value > 2 ||
      !canAttack()
    )
      return fail("공격 불가 (반동 HP 부족)");
    return a;
  }
  if (kind === "swap") {
    if (a.swap === value) {
      a.swap = null;
      return a;
    }
    if (a.items.length) return fail("선택한 아이템을 먼저 취소하세요.");
    if (value === p.active || !p.team[value] || p.team[value].hp <= 0)
      return fail("교체 불가");
    return { items: [], skill: null, swap: value, error: "" };
  }
  if (kind !== "item" || !keys.includes(value))
    return fail("알 수 없는 행동");
  if (a.items.includes(value)) {
    a.items = cleanItems(
      p,
      a.items.filter((k) => k !== value),
    );
    // Explicit cancellation can invalidate dependent selections.
    if (a.skill != null && !canAttack()) a.skill = null;
    return a;
  }
  let error = pendingItemError(p, a.items, a.skill, a.swap, value);
  if (error) return fail(error);
  a.items.push(value);
  if (a.skill != null && !canAttack())
    return fail("선택한 공격과 함께 사용할 수 없습니다.");
  return a;
}
