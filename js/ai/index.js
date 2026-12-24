import { chooseAI4 } from "./v4.js";
import { chooseLegacyAI, observedGame } from "./legacy.js";
import { active, recoil } from "../core/battle.js";
import { actionsFor } from "../core/rules.js";
import { pick, value2Pair } from "./common.js";
import { chooseAI2 } from "./v2.js";
import { chooseAI31 } from "./v31.js";

export function chooseAI(g, s, level = "hard", options = {}) {
  if ((options.model || g.config?.model) === "v4")
    return chooseAI4(g, s, level, options);
  if (level === "easy") {
    let style = options.style || g.aiStyle || "balanced";
    if (style !== "pressure") return chooseLegacyAI(g, s, "easy");
    let w = observedGame(g, s),
      p = w.p[s],
      q = w.p[1 - s],
      target = {
        items: [],
        skill: active(q).hp > recoil(active(q), 2) ? 2 : 1,
      },
      rng = options.rng || Math.random;
    let choices = actionsFor(p)
      .filter((a) => a.swap == null && a.items.length <= 1)
      .map((a) => ({ a, v: value2Pair(w, s, a, target, "pressure") }))
      .sort((a, b) => b.v - a.v);
    let shortlist = choices.slice(0, 3);
    if (
      (p.bigStreak || 0) >= 2 &&
      choices.some(
        (x) => !x.a.items.includes("big") && x.v >= choices[0].v - 12000,
      )
    )
      shortlist = choices
        .filter((x) => !x.a.items.includes("big"))
        .slice(0, 3);
    return pick(shortlist, rng).a;
  }
  let model = options.model || g.config?.model || "v31";
  return model === "v2"
    ? chooseAI2(g, s, level, options)
    : chooseAI31(g, s, level, options);
}
