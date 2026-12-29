import {
  AI_BOSS_CHANCE,
  REAL_TIER_QUOTAS,
  drawPool,
  groupedRoster,
  minimumHP,
  rosterFor,
  totalHP,
} from "../core/roster.js";
import { state } from "../state.js";
import { $, app, bind, bindAll, esc, fmt } from "../components/dom.js";
import { lineupError } from "../core/rules.js";
import { charInfo, portrait, tier, viewCharacter, hpLabel } from "../components/character.js";
import { C } from "../core/battle.js";
import { closeModal, openModal } from "../components/modal.js";
import { setScreen } from "../router.js";
import { rankedMarkup } from "./ranked.js";
import { practiceMarkup } from "./practice.js";
import { resumePractice, start } from "../core/session.js";

export function selectOpts(opts, val) {
  return opts
    .map(
      ([v, t]) =>
        '<option value="' +
        v +
        '" ' +
        (v === val ? "selected" : "") +
        ">" +
        t +
        "</option>",
    )
    .join("");
}

export const HP_PRESETS = [56000, 60000, 70000, 76000, 80000, 90000];

export const realQuotaLabel = Object.entries(REAL_TIER_QUOTAS)
  .map(([t, n]) => t + " " + n + "명")
  .join(" · ");

export function capField(s, label, locked) {
  let chosen = state.cfg.capPresets[s];
  return (
    '<div class="field"><label for="capPreset' +
    s +
    '">' +
    label +
    '</label><select id="capPreset' +
    s +
    '" ' +
    (locked ? "disabled" : "") +
    ">" +
    selectOpts(
      [...HP_PRESETS.map((n) => [String(n), fmt(n)]), ["custom", "직접 입력"]],
      chosen,
    ) +
    "</select>" +
    (chosen === "custom"
      ? '<input type="number" min="' +
        minimumHP(rosterFor(state.cfg.mode)) +
        '" max="126000" step="1" id="cap' +
        s +
        '" aria-label="' +
        esc(label) +
        ' 직접 입력" value="' +
        state.cfg.caps[s] +
        '" ' +
        (locked ? "disabled" : "") +
        ">"
      : "") +
    "</div>"
  );
}

export function capValid(n) {
  return (
    Number.isInteger(n) &&
    n >= minimumHP(rosterFor(state.cfg.mode)) &&
    n <= 126000
  );
}

export function available(s) {
  return state.cfg.mode === "real"
    ? state.cfg.pools?.[s] || []
    : rosterFor("practice");
}

export function teamError(s) {
  if (!capValid(state.cfg.caps[s])) return "HP 제한을 확인하세요.";
  if (state.cfg.teams[s].some((id) => !available(s).includes(id)))
    return "선택 가능한 후보가 아닙니다.";
  return (
    lineupError(state.cfg.teams[s], state.cfg.caps[s]) ||
    (state.cfg.teams[s].includes(state.cfg.leads[s])
      ? ""
      : "선봉을 지정하세요.")
  );
}

export function teamPanel(s) {
  let a = state.cfg.teams[s],
    error = teamError(s);
  return (
    '<div class="panel stack"><div class="row"><h2>' +
    (s === 0 ? "우리 팀" : "상대 팀") +
    '</h2><span class="tag">' +
    a.length +
    " / 3</span></div>" +
    a
      .map(
        (id) =>
          '<div class="row roster-line">' +
          // charInfo(C(id)) +
          charInfo(viewCharacter(C(id))) +
          (state.cfg.leads[s] === id ? '<span class="tag">선봉</span>' : "") +
          "</div>",
      )
      .join("") +
    (a.length < 3
      ? '<div class="notice">캐릭터 3명과 선봉을 선택하세요.</div>'
      : "") +
    '<div class="row"><small>합계 HP</small><b id="teamHp' +
    s +
    '" class="' +
    (totalHP(a) > state.cfg.caps[s] ? "red" : "green") +
    '">' +
    lineupHPLabel(a, state.cfg.caps[s]) +
    '</b></div><button data-openpick="' +
    s +
    '" ' +
    (state.cfg.mode === "real" && !state.cfg.pools ? "disabled" : "") +
    ">" +
    (a.length ? "편성 변경" : "캐릭터 선택") +
    "</button>" +
    '<small id="teamError' +
    s +
    '" class="red">' +
    (a.length === 3 && error ? esc(error) : "") +
    "</small>" +
    "</div>"
  );
}

export function setup() {
  closeModal();
  setScreen("setup");
  let real = state.cfg.mode === "real",
    locked = real && !!state.cfg.pools;
  app.innerHTML = real ? rankedMarkup(locked) : practiceMarkup(locked);
  [0, 1].forEach((s) => {
    let select = $("#capPreset" + s),
      input = $("#cap" + s);
    if (select)
      select.onchange = () => {
        state.cfg.capPresets[s] = select.value;
        if (state.cfg.mode === "real") state.cfg.capPresets[1] = select.value;
        if (select.value !== "custom") setCap(s, Number(select.value));
        else setup();
      };
    if (input)
      input.oninput = input.onchange = () => {
        state.cfg.caps[s] = Number(input.value);
        if (real) state.cfg.caps[1] = state.cfg.caps[s];
        updateSetupValidity();
      };
  });
  ["level", "model", "style"].forEach((k) => {
    if ($("#" + k))
      $("#" + k).onchange = (e) => {
        state.cfg[k] = e.target.value;
        setup();
      };
  });
  if ($("#timePreset"))
    $("#timePreset").onchange = (e) => {
      state.cfg.timePreset = e.target.value;
      if (state.cfg.timePreset !== "custom")
        state.cfg.seconds = +state.cfg.timePreset;
      setup();
    };
  if ($("#seconds"))
    $("#seconds").oninput = $("#seconds").onchange = (e) => {
      state.cfg.seconds = Number(e.target.value);
      updateSetupValidity();
    };
  bind("#manual", () => {
    state.cfg.manual = !state.cfg.manual;
    setup();
  });
  bind("#draw", () => {
    if (state.cfg.pools) return;
    try {
      let eligible = rosterFor("real");
      state.cfg.pools = [
        drawPool(eligible, state.cfg.caps[0]),
        drawPool(
          eligible,
          state.cfg.caps[1],
          Math.random,
          AI_BOSS_CHANCE[state.cfg.level],
        ),
      ];
      setup();
      pickTeam(0);
    } catch (e) {
      alert(e.message);
    }
  });
  bindAll("[data-openpick]", (b) => pickTeam(+b.dataset.openpick));
  bind("#start", start);
  bind("#resume", resumePractice);
}

export function updateSetupValidity() {
  let draw = $("#draw"),
    start = $("#start");
  if (draw) draw.disabled = !capValid(state.cfg.caps[0]);
  if (start)
    start.disabled = !!(
      teamError(0) ||
      !capValid(state.cfg.caps[1]) ||
      (state.cfg.manual && teamError(1)) ||
      !Number.isInteger(state.cfg.seconds) ||
      state.cfg.seconds < 1 ||
      state.cfg.seconds > 3600
    );
  for (let s of [0, 1]) {
    let h = $("#teamHp" + s),
      e = $("#teamError" + s),
      sum = totalHP(state.cfg.teams[s]);
    if (h) {
      h.textContent = lineupHPLabel(state.cfg.teams[s], state.cfg.caps[s]);
      h.classList.toggle("red", sum > state.cfg.caps[s]);
      h.classList.toggle("green", sum <= state.cfg.caps[s]);
    }
    if (e) e.textContent = state.cfg.teams[s].length === 3 ? teamError(s) : "";
  }
}

export function setCap(s, n) {
  state.cfg.caps[s] = n;
  if (state.cfg.mode === "real") state.cfg.caps[1] = n;
  setup();
}
function lineupHPLabel(ids, cap) {
  const value = ids.some((id) => C(id).hidden) ? "비공개" : fmt(totalHP(ids));

  return value + " / " + fmt(cap);
}
export function pickTeam(s) {
  let chosen = state.cfg.teams[s].slice(),
    lead = state.cfg.leads[s],
    search = "";
  function content() {
    return (
      '<div class="row" style="margin-bottom:10px"><small>후보 ' +
      available(s).length +
      "명 · " +
      (state.cfg.mode === "real" ? "이번 대전 고정 후보" : "BOSS 제외") +
      '</small><b class="' +
      (totalHP(chosen) > state.cfg.caps[s] ? "red" : "green") +
      '">' +
      chosen.length +
      " / 3 · " +
      lineupHPLabel(chosen, state.cfg.caps[s]) +
      " HP</b></div>" +
      '<input id="pickSearch" placeholder="캐릭터 이름 검색" value="' +
      esc(search) +
      '"><div id="pickGrid" class="pick-groups section"></div>'
    );
  }
  function foot() {
    return (
      '<small>선택한 3명 중 선봉을 지정하세요. 후보를 다시 누르면 선택 취소됩니다.</small><div class="selection-list">' +
      Array.from({ length: 3 }, (_, i) =>
        chosen[i] == null
          ? '<div class="empty-slot">빈 슬롯</div>'
          : '<button data-lead="' +
            chosen[i] +
            '" class="' +
            (lead === chosen[i] ? "selected" : "") +
            '" aria-pressed="' +
            (lead === chosen[i]) +
            '">' +
            // esc(C(chosen[i]).name) +
            esc(viewCharacter(C(chosen[i])).name) +
            "<br>" +
            (lead === chosen[i] ? "선봉 ✓" : "선봉 지정") +
            "</button>",
      ).join("") +
      '</div><div class="row pick-confirm-row"><b class="' +
      (totalHP(chosen) > state.cfg.caps[s] ? "red" : "green") +
      '">' +
      lineupHPLabel(chosen, state.cfg.caps[s]) +
      ' HP</b><button id="pickConfirm" class="primary" ' +
      (lineupError(chosen, state.cfg.caps[s]) || !chosen.includes(lead)
        ? "disabled"
        : "") +
      ">편성 확정</button></div>"
    );
  }
  function renderGrid() {
    let el = $("#pickGrid");
    if (!el) return;
    let ids = available(s).filter((id) =>
      // C(id).name.replace(/\s/g, "").includes(search.trim().replace(/\s/g, "")),
      viewCharacter(C(id))
        .name.replace(/\s/g, "")
        .includes(search.trim().replace(/\s/g, "")),
    );
    function card(id) {
      let c = viewCharacter(C(id)),
        yes = chosen.includes(id),
        disabled =
          !yes &&
          (chosen.length >= 3 || totalHP(chosen) + C(id).hp > state.cfg.caps[s]);
      return (
        '<button data-pick="' +
        c.id +
        '" class="pick-card ' +
        (yes ? "selected" : "") +
        '" aria-pressed="' +
        yes +
        '" ' +
        (disabled ? "disabled" : "") +
        ">" +
        portrait(c) +
        "<span>" +
        tier(c) +
        "<br><strong>" +
        esc(c.name) +
        "</strong><small>" +
        hpLabel(c.hp) +
        (yes ? " · 선택 ✓" : "") +
        "</small></span></button>"
      );
    }
    el.innerHTML =
      groupedRoster(ids)
        .map(
          (g) =>
            '<section class="pick-group" data-pick-tier="' +
            g.tier +
            '"><h3 class="pick-group-heading"><span class="tag tier-' +
            g.tier +
            '">' +
            g.tier +
            '</span><span class="pick-group-count">' +
            g.ids.length +
            '명</span></h3><div class="pick-grid">' +
            g.ids.map(card).join("") +
            "</div></section>",
        )
        .join("") || '<p class="muted">검색 결과 없음</p>';
    bindAll("[data-pick]", (b) => {
      let id = +b.dataset.pick;
      if (chosen.includes(id)) {
        chosen = chosen.filter((x) => x !== id);
        if (lead === id) lead = null;
      } else if (
        chosen.length < 3 &&
        totalHP(chosen) + C(id).hp <= state.cfg.caps[s]
      )
        chosen.push(id);
      refresh();
    });
  }
  function renderFoot() {
    $("#modalFoot").innerHTML = foot();
    bindAll("[data-lead]", (b) => {
      lead = +b.dataset.lead;
      renderFoot();
    });
    bind("#pickConfirm", () => {
      state.cfg.teams[s] = chosen.slice();
      state.cfg.leads[s] = lead;
      setup();
    });
  }
  function refresh() {
    let scroll = $("#modalBody").scrollTop;
    $("#modalBody").innerHTML = content();
    $("#pickSearch").oninput = (e) => {
      search = e.target.value;
      renderGrid();
    };
    renderGrid();
    renderFoot();
    $("#modalBody").scrollTop = scroll;
  }
  openModal(
    "pick",
    (s === 0 ? "우리 팀" : "상대 팀") + " 캐릭터 선택",
    content(),
    foot(),
  );
  refresh();
}
