

export const $ = (s) => document.querySelector(s);

export const $$ = (s) => [...document.querySelectorAll(s)];

export const app = $("#app");

export const modalRoot = $("#modalRoot");

export const fmt = (n) => Number(n).toLocaleString("ko-KR");

export const esc = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (x) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[x],
    );

export function bind(sel, handler) {
  let el = $(sel);
  if (el) el.onclick = handler;
}

export function bindAll(sel, handler) {
  $$(sel).forEach((el) => (el.onclick = () => handler(el)));
}
