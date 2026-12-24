import { loadTemplates } from "./router.js";
import { home } from "./screens/home.js";
import { bindModalKeyboard } from "./components/modal.js";
import { app } from "./components/dom.js";

export async function init() {
  await loadTemplates();
  bindModalKeyboard();
  home();
}

export const ready = init().catch(error => {
  app.textContent = "실행 실패: " + error.message + " — HTTP 서버에서 실행해 주세요.";
  console.error(error);
  throw error;
});
