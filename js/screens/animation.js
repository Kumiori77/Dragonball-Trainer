import { state } from "../state.js";
import { stopTimer } from "../core/session.js";
import { closeModal } from "../components/modal.js";
import { renderTemplate, setScreen } from "../router.js";
import { $, app, bind, esc, fmt, patchHTML } from "../components/dom.js";
import { C, active, alive, cp, deploy } from "../core/battle.js";
import { portrait, slots, tier, viewCharacter, unrevealedHidden } from "../components/character.js";
import { itemImg } from "../components/item.js";
import { ITEMS, desc } from "../data/items.js";

export const EVENT_INTERVAL = 1000;
export const HIDDEN_REVEAL_INTERVAL = 2500;

// The engine has already confirmed the initial leads. Reveal only after start.
export function playInitialReveal(next) {
  const final = cp(state.game);
  const before = cp(final.p);
  const sides = [final.first, 1 - final.first].filter(s => C(active(before[s]).id).hidden);
  if (!sides.length) { next(); return; }
  for (const s of sides) active(before[s]).seen = false;
  const current = cp(before), frames = [];
  for (const s of sides) {
    const c = active(current[s]);
    c.seen = true;
    const event = { turn: final.turn, s, type: "deploy", hiddenReveal: true,
      text: C(c.id).name + " 출전" };
    frames.push({ event, state: cp(current) });
  }
  playEffects(frames, before, final, final.turn, next);
}

export function playEffects(frames, before, final, turn, next) {
  if (state.playback) throw Error("전투 효과 재생 중");
  if (!frames.length) {
    state.game = final;
    next();
    return;
  }
  stopTimer();
  closeModal();
  state.playback = { frames, before, final, turn, next, index: 0 };
  setScreen("effects");
  app.innerHTML = renderTemplate("animation", {
    turn: turn,
  });
  bind("#skipEffects", finishEffects);
  if (typeof window !== "undefined") window.scrollTo(0, 0);
  showEffect();
}

export function replayFighter(p, prev, s, e) {
  if (unrevealedHidden(active(p))) {
    return '<div class="fighter replay-fighter stack ' + (s ? "enemy" : "") +
      '"><span class="tag">' + (s ? "AI 상대" : "우리 팀") +
      '</span><div class="fighter-header">' +
      portrait(viewCharacter(C(active(p).id)), "large") +
      '<div><h2>히든 캐릭터</h2><small>HP 비공개</small></div></div>' +
      slots(p, s === 1) + '</div>';
  }
  let c = active(p),
    prior = active(prev),
    d = C(c.id),
    same = c.id === prior.id && p.active === prev.active,
    pct = (c.hp / d.hp) * 100,
    from = same ? (prior.hp / d.hp) * 100 : pct,
    delta = same ? c.hp - prior.hp : 0,
    related = e.s === s || (e.type === "attack" && e.s !== s);
  let cls =
    e.type === "attack" && e.s !== s
      ? e.dodged
        ? "evade-pulse"
        : "hit-pulse"
      : delta > 0
        ? "heal-pulse"
        : "";
  return (
    '<div class="fighter replay-fighter stack ' +
    (s ? "enemy" : "") +
    " " +
    (related ? cls : "") +
    '"><div class="row"><span class="tag">' +
    (s ? "AI 상대" : "우리 팀") +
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
    '</small></div></div></div><div class="hp-track replay-hp"><i class="' +
    (pct < 20 ? "low" : pct < 50 ? "mid" : "") +
    '" style="--hp-from:' +
    from +
    "%;--hp-to:" +
    pct +
    "%;width:" +
    pct +
    '%"></i></div><div class="hp-change ' +
    (delta < 0 ? "red" : delta > 0 ? "green" : "muted") +
    '">' +
    (delta ? (delta > 0 ? "+" : "−") + fmt(Math.abs(delta)) + " HP" : " ") +
    '</div><div class="effect-list">' +
    (["kai", "tele", "dbl"]
      .filter((k) => p[k])
      .map(
        (k) => '<span class="effect">' + itemImg(k) + esc(ITEMS[k]) + "</span>",
      )
      .join("") || "<small>유지 중 효과 없음</small>") +
    "</div>" +
    slots(p, s === 1) +
    "</div>"
  );
}

export function effectCard(e, state, prior) {
  let actor = C(active(state[e.s]).id),
    target = C(active(state[1 - e.s]).id),
    label = e.s ? "AI 상대" : "우리 팀",
    tone = e.s ? "red" : "blue",
    title = e.text,
    value = "",
    details = "",
    visual = portrait(actor, "event-icon");
  if (e.type === "item") {
    visual = '<div class="event-item-icon">' + itemImg(e.item) + "</div>";
    title = ITEMS[e.item] + " 사용";
    if (e.item === "room") {
      value = esc(actor.name) + " 각성";
      details =
        esc(C(active(prior[e.s]).id).name) +
        " → " +
        esc(actor.name) +
        " · HP +" +
        fmt(e.heal);
    } else if (e.item === "big" || e.item === "small") {
      value = '<span class="green">+' + fmt(e.heal) + " HP</span>";
      details = e.heal ? "체력 회복" : "이미 최대 HP";
    } else {
      value =
        {
          kai: "공격력 1.3배",
          tele: "순간이동 준비",
          dbl: "추가 공격 준비",
        }[e.item] || "";
      details = desc[e.item];
    }
  } else if (e.type === "attack") {
    title = actor.skills[e.skill].name;
    value = e.dodged
      ? '<span class="orange">회피!</span> <span class="damage">0 피해</span>'
      : '<span class="damage">−' + fmt(e.hit) + " 피해</span>";
    details =
      esc(target.name) +
      (e.dodged ? " · 순간이동으로 회피" : " · 실제 HP 감소") +
      (e.recoil ? " · 공격자 반동 −" + fmt(e.recoil) + " HP" : "") +
      (e.boost ? " · 계왕권 1.3배" : "") +
      (e.additional ? " · 잔상권 추가 공격" : "");
  } else if (e.type === "kill") {
    title = "처치!";
    visual = portrait(target, "event-icon dead");
    value = esc(target.name) + " 쓰러짐";
  } else if (e.type === "switch" || e.type === "deploy") {
    title = e.hiddenReveal ? "히든 캐릭터 등장!" : e.type === "switch" ? "캐릭터 교체" : "캐릭터 출전";
    value = esc(actor.name);
    details = fmt(active(state[e.s]).hp) + " HP";
  } else if (e.type === "timeout") {
    title = "시간 초과";
    details = "공격 및 교체 없이 선택된 아이템만 적용";
  } else if (e.type === "fail") {
    title = "공격 실패";
    details = e.text;
  }
  return (
    '<div class="event-card event-kind-' +
    e.type + (e.hiddenReveal ? " hidden-reveal" : "") +
    '"><div class="event-side ' +
    tone +
    '">' +
    label +
    '</div><div class="event-main">' +
    visual +
    '<div class="event-copy"><h2>' +
    esc(title) +
    "</h2>" +
    (value ? '<div class="event-value">' + value + "</div>" : "") +
    (details
      ? '<p class="event-details">' +
        ((e.type === "item" && e.item === "room") || e.type === "attack"
          ? details
          : esc(details)) +
        "</p>"
      : "") +
    "</div></div></div>"
  );
}

export function showEffect() {
  let run = state.playback;
  if (!run) return;
  let frame = run.frames[run.index],
    prior = run.index ? run.frames[run.index - 1].state : run.before,
    e = frame.event;
  state.logs.push(e);
  $("#effectCount").textContent = run.index + 1 + " / " + run.frames.length;

  // $("#effectFighters").innerHTML = frame.state
  //   .map((p, s) => replayFighter(p, prior[s], s, e))
  //   .join("");
  // $("#eventDisplay").innerHTML = effectCard(e, frame.state, prior);

  const fighters = $("#effectFighters");

  // 이전 이벤트의 애니메이션 클래스 초기화
  fighters.querySelectorAll(".replay-fighter").forEach((el) => {
    el.classList.remove("hit-pulse", "heal-pulse", "evade-pulse");
  });

  fighters.querySelectorAll(".replay-hp").forEach((el) => {
    el.classList.remove("replay-hp");
  });

  // 기존 애니메이션이 초기화되도록 처리
  void fighters.offsetWidth;

  // 캐릭터의 변경된 정보만 갱신
  patchHTML(
    fighters,
    frame.state.map((p, s) => replayFighter(p, prior[s], s, e)).join(""),
  );

  // 이벤트 카드의 변경된 정보만 갱신
  patchHTML($("#eventDisplay"), effectCard(e, frame.state, prior));

  $("#effectSteps").innerHTML = run.frames
    .slice(0, run.index + 1)
    .map(
      (f, i) =>
        '<li class="' +
        (i === run.index ? "current" : "") +
        '"><span class="' +
        (f.event.s ? "red" : "blue") +
        '">' +
        (f.event.s ? "AI" : "우리") +
        "</span><span>" +
        esc(f.event.text) +
        "</span></li>",
    )
    .join("");
  state.playbackTimer = setTimeout(() => {
    if (state.playback !== run) return;
    if (++run.index < run.frames.length) showEffect();
    else finishEffects();
  }, e.hiddenReveal ? HIDDEN_REVEAL_INTERVAL : EVENT_INTERVAL);
}

export function finishEffects() {
  let run = state.playback;
  if (!run) return;
  clearTimeout(state.playbackTimer);
  state.playbackTimer = null;
  state.playback = null;
  // On skip, append only events not yet displayed. A completed timeline has none left.
  for (let i = run.index + 1; i < run.frames.length; i++)
    state.logs.push(run.frames[i].event);
  state.game = run.final;
  run.next();
}

export function playDeployment(s, i, next) {
  let before = cp(state.game.p),
    final = cp(state.game);
  deploy(final, s, i);
  playEffects(
    [{ event: cp(final.events.at(-1)), state: cp(final.p) }],
    before,
    final,
    state.game.turn,
    next,
  );
}
