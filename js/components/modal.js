import { state } from "../state.js";
import { bind, esc, fmt, modalRoot } from "./dom.js";

export function closeModal() {
  state.modal = null;
  modalRoot.innerHTML = "";
  document.body.style.overflow = "";
}

export function openModal(type, title, body, foot = "") {
  state.modal = type;
  document.body.style.overflow = "hidden";
  modalRoot.innerHTML =
    '<div class="modal-backdrop"><section class="modal" role="dialog" aria-modal="true" aria-label="' +
    esc(title) +
    '"><div class="modal-head row"><h2>' +
    esc(title) +
    '</h2><button class="small ghost" id="modalClose" aria-label="닫기">닫기 ✕</button></div><div class="modal-body" id="modalBody">' +
    body +
    "</div>" +
    (foot
      ? '<div class="modal-foot" id="modalFoot">' + foot + "</div>"
      : "") +
    "</section></div>";
  bind("#modalClose", closeModal);
  modalRoot.firstElementChild.onclick = (e) => {
    if (e.target === modalRoot.firstElementChild) closeModal();
  };
}

export function logHTML() {
  return state.logs.length
    ? state.logs
        .slice()
        .reverse()
        .map(
          (e) =>
            '<div class="logline ' +
            e.type +
            '"><span class="num">T' +
            e.turn +
            '</span><span class="who ' +
            (e.s === 0 ? "blue" : "red") +
            '">' +
            (e.s === 0 ? "우리" : "AI") +
            "</span><span>" +
            esc(e.text) +
            (e.type === "attack"
              ? " <small>반동 " + fmt(e.recoil) + "</small>"
              : "") +
            (e.type === "item" && e.heal && e.s === 0
              ? " <small>HP +" + fmt(e.heal) + "</small>"
              : "") +
            "</span></div>",
        )
        .join("")
    : '<div class="empty">아직 대전 기록이 없습니다.</div>';
}

export function showLog() {
  openModal(
    "log",
    "대전 기록",
    logHTML(),
    "<small>" +
      (state.screen === "battle"
        ? "기록을 보는 동안에도 턴 시간이 진행됩니다."
        : "최근 기록부터 표시합니다.") +
      "</small>",
  );
}

export function bindModalKeyboard() {
  document.addEventListener("keydown", e => { if (e.key === "Escape" && state.modal) closeModal(); });
}
