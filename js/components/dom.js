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

export function patchHTML(target, html) {
  const template = document.createElement("template");
  template.innerHTML = html;

  patchChildren(target, template.content);
}

function patchChildren(current, next) {
  const oldNodes = [...current.childNodes];
  const newNodes = [...next.childNodes];

  newNodes.forEach((newNode, index) => {
    const oldNode = oldNodes[index];

    // 기존 요소가 없으면 추가
    if (!oldNode) {
      current.appendChild(newNode.cloneNode(true));
      return;
    }

    // 요소의 종류가 변경되었으면 교체
    if (
      oldNode.nodeType !== newNode.nodeType ||
      (oldNode.nodeType === 1 && oldNode.tagName !== newNode.tagName)
    ) {
      oldNode.replaceWith(newNode.cloneNode(true));
      return;
    }

    // 텍스트가 변경되었을 때만 갱신
    if (oldNode.nodeType === 3 || oldNode.nodeType === 8) {
      if (oldNode.nodeValue !== newNode.nodeValue) {
        oldNode.nodeValue = newNode.nodeValue;
      }
      return;
    }

    if (oldNode.nodeType !== 1) return;

    // 불필요해진 속성 제거
    for (const attr of [...oldNode.attributes]) {
      if (!newNode.hasAttribute(attr.name)) {
        // 사용자가 펼쳐 놓은 상세 정보는 유지
        if (oldNode.tagName === "DETAILS" && attr.name === "open") {
          continue;
        }

        oldNode.removeAttribute(attr.name);
      }
    }

    // 변경된 속성만 갱신
    for (const attr of [...newNode.attributes]) {
      if (oldNode.getAttribute(attr.name) !== attr.value) {
        oldNode.setAttribute(attr.name, attr.value);
      }
    }

    // 하위 요소도 동일한 방식으로 갱신
    patchChildren(oldNode, newNode);
  });

  // 불필요해진 요소 제거
  oldNodes.slice(newNodes.length).forEach((node) => {
    node.remove();
  });
}
