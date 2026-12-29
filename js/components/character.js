import { esc, fmt } from "./dom.js";
import { displayTier } from "../core/roster.js";
import { C, active, alive } from "../core/battle.js";
import { state } from "../state.js";
import { itemImg } from "./item.js";
import { ITEMS } from "../data/items.js";

export const path = (dir, file) =>
  "img/" + dir + "/" + encodeURIComponent(file);

export const portrait = (c, cls = "") =>
  c
    ? '<img class="portrait ' +
      cls +
      '" src="' +
      path("character", c.image) +
      '" alt="' +
      esc(c.name) +
      '" draggable="false">'
    : '<div class="portrait unknown ' + cls + '" aria-label="미출전">?</div>';

export const tier = (c) =>
  '<span class="tag tier-' + c.tier + '">' + displayTier(c.tier) + "</span>";

export function viewCharacter(c, revealed = false) {
  if (c.hidden && !revealed) {
    return {
      id: c.id,
      tier: c.tier,
      name: "히든 캐릭터",
      image: "hidden.png",
      hp: null,
      hidden: true,
    };
  }

  return c;
}

export const hpLabel = (hp) => (hp == null ? "HP 비공개" : fmt(hp) + " HP");

export const unrevealedHidden = (c) => !!C(c.id).hidden && !c.seen;

export const hasUnrevealedHidden = (p) => p.team.some(unrevealedHidden);

export function charInfo(c, cls = "") {
  return (
    '<div class="character ' +
    cls +
    '">' +
    portrait(c) +
    "<div>" +
    tier(c) +
    "<b>" +
    esc(c.name) +
    "</b><small>" +
    hpLabel(c.hp) +
    "</small></div></div>"
  );
}

export function seenTeamHP(p) {
  return p.team.filter((c) => c.seen).reduce((n, c) => n + c.hp, 0);
}

export function allSeen(p) {
  return p.team.every((c) => c.seen);
}

export function enemySkills(c, kai = false) {
  let d = C(c.id);
  return (
    '<div class="skills-mini">' +
    d.skills
      .map(
        (k, i) =>
          '<div class="minirow"><span>' +
          esc(k.name) +
          (k.estimated ? ' <span class="est">추정</span>' : "") +
          (i === 2 ? " <small>반동 " + fmt(d.recoil) + "</small>" : "") +
          "</span><b>" +
          fmt(k.damage) +
          (kai
            ? ' <small class="orange">→ ' +
              fmt(Math.round(k.damage * 1.3)) +
              "</small>"
            : "") +
          "</b></div>",
      )
      .join("") +
    "</div>"
  );
}

export function slots(p, enemy, choice = null) {
  if (choice && !enemy)
    return (
      '<div class="slots">' +
      p.team
        .map((x, i) => {
          const error = choice("swap", i).error;
          const d = viewCharacter(C(x.id), x.seen);
          return (
            '<button data-swap="' +
            i +
            '" class="slot swap-card ' +
            (i === p.active ? "on " : "") +
            (x.hp <= 0 ? "dead " : "") +
            (state.swap === i ? "selected" : "") +
            '" aria-pressed="' +
            (state.swap === i) +
            '" ' +
            (error ? 'disabled title="' + esc(error) + '"' : "") +
            " >" +
            portrait(d) +
            "<span>" +
            esc(d.name) +
            "</span><small>" +
            hpLabel(unrevealedHidden(x) ? null : x.hp) +
            '</small><small class="slot-status ' +
            (state.swap === i ? "orange" : i === p.active ? "blue" : "muted") +
            '">' +
            (x.hp <= 0
              ? "사망"
              : i === p.active
                ? "현재 출전"
                : state.swap === i
                  ? "✓ 교체 선택"
                  : "교체") +
            "</small></button>"
          );
        })
        .join("") +
      "</div>"
    );
  return (
    '<div class="slots">' +
    p.team
      .map((x, i) =>
        enemy && !x.seen
          ? '<div class="slot">' +
            portrait(null) +
            "<span>미출전</span><small>HP 비공개</small></div>"
          : '<div class="slot ' +
            (x.hp <= 0 ? "dead" : "") +
            " " +
            (i === p.active ? "on" : "") +
            '">' +
            portrait(viewCharacter(C(x.id), x.seen)) +
            "<span>" +
            esc(viewCharacter(C(x.id), x.seen).name) +
            "</span><small>" +
            hpLabel(unrevealedHidden(x) ? null : x.hp) +
            (x.hp <= 0 ? " · 사망" : i === p.active ? " · 출전" : "") +
            "</small></div>",
      )
      .join("") +
    "</div>"
  );
}

export function fighter(p, enemy, choice = null) {
  let c = active(p),
    d = C(c.id),
    pct = (c.hp / d.hp) * 100;
  return (
    '<div class="fighter stack ' +
    (enemy ? "enemy" : "") +
    '"><div class="row"><span class="tag">' +
    (enemy ? "AI 상대" : "우리 팀") +
    "</span><small>" +
    alive(p) +
    ' / 3 생존</small></div><div class="fighter-header">' +
    portrait(d, "large " + (c.hp <= 0 ? "dead" : "")) +
    "<div>" +
    tier(d) +
    "<h2>" +
    esc(d.name) +
    '</h2><div class="hp">' +
    fmt(c.hp) +
    " <small>/ " +
    fmt(d.hp) +
    '</small></div></div></div><div class="hp-track"><i class="' +
    (pct < 20 ? "low" : pct < 50 ? "mid" : "") +
    '" style="width:' +
    pct +
    '%"></i></div><div class="effect-list">' +
    (["kai", "tele", "dbl"]
      .filter((k) => p[k])
      .map(
        (k) => '<span class="effect">' + itemImg(k) + esc(ITEMS[k]) + "</span>",
      )
      .join("") || "<small>유지 중 효과 없음</small>") +
    "</div>" +
    (choice && !enemy ? "<h2>교체</h2>" : "") +
    slots(p, enemy, choice) +
    (enemy
      ? "<small>" +
        (allSeen(p) ? "팀 잔여 HP" : "출전 확인 잔여 HP") +
        " <b>" +
        fmt(seenTeamHP(p)) +
        "</b>" +
        (allSeen(p)
          ? ""
          : " · 미출전 " + p.team.filter((c) => !c.seen).length + "명 비공개") +
        "</small>" +
        enemySkills(c, p.kai) +
        (p.team.some((x, i) => i !== p.active && x.seen)
          ? '<details><summary class="muted">출전 확인 대기 선수 기술</summary>' +
            p.team
              .filter((x, i) => i !== p.active && x.seen)
              .map(
                (x) =>
                  '<div class="section"><b>' +
                  esc(C(x.id).name) +
                  "</b>" +
                  enemySkills(x) +
                  "</div>",
              )
              .join("") +
            "</details>"
          : "")
      : "<small>팀 잔여 HP <b>" +
        (hasUnrevealedHidden(p)
          ? "비공개"
          : fmt(p.team.reduce((n, x) => n + x.hp, 0))) +
        "</b></small>") +
    "</div>"
  );
}
