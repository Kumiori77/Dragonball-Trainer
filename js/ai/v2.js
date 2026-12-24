import { chooseLegacyAI } from "./legacy.js";
import { futureValue, pair, publicHabits, rankActions, responsePrior, sampleWorld, tacticalActions, value2Pair } from "./common.js";
import { contextualPrior, solveScenarios } from "./model-data.js";

export function chooseAI2(g, s, level = "hard", options = {}) {
  if (level === "easy") return chooseLegacyAI(g, s, "easy");
  let model = "v2",
    isV3 = false,
    rng = options.rng || Math.random,
    style = options.style || g.aiStyle || "balanced",
    worlds = Array.from({ length: level === "hard" ? 3 : 1 }, () =>
      sampleWorld(g, s, rng, isV3 ? "v3" : "v2"),
    ),
    w = worlds[0],
    own = tacticalActions(w.p[s]),
    opp = worlds.map((x) => tacticalActions(x.p[1 - s]));
  let as = rankActions(
      w,
      s,
      own,
      opp[0],
      level === "hard" ? 14 : 8,
      style,
    ),
    responses = worlds.map((x, i) =>
      rankActions(
        x,
        1 - s,
        opp[i],
        own,
        level === "hard" ? 12 : 7,
        style,
      ),
    );
  let M = worlds.map((w, i) =>
    as.map((a) => responses[i].map((b) => value2Pair(w, s, a, b, style))),
  );
  let habits = publicHabits(g, 1 - s),
    priors = responses.map((a, i) =>
      isV3
        ? contextualPrior(worlds[i], 1 - s, a, habits)
        : responsePrior(a, habits),
    ),
    solve = () =>
      solveScenarios(
        M,
        priors,
        isV3
          ? level === "hard"
            ? 0.22
            : 0.32
          : level === "hard"
            ? 0.12
            : 0.25,
      );
  let initial = solve();
  if (level === "hard") {
    let rows = as
      .map((_, i) => i)
      .sort((i, j) => initial.p[j] - initial.p[i])
      .slice(0, 5);
    for (let wi = 0; wi < worlds.length; wi++) {
      let probs = initial.sols[wi].b,
        js = probs
          .map((_, j) => j)
          .sort((a, b) => probs[b] - probs[a])
          .slice(0, 3);
      for (let i of rows)
        for (let j of js) {
          let z = pair(worlds[wi], s, as[i], responses[wi][j]);
          if (z.winner === null)
            M[wi][i][j] =
              M[wi][i][j] * 0.58 + futureValue(z, s, style) * 0.42;
        }
    }
  }
  let { p, sols } = solve(),
    ownPrior = isV3 ? contextualPrior(w, s, as, {}, true) : null,
    vals = as.map((_, i) =>
      sols.reduce(
        (n, sol, wi) =>
          n +
          sol.b.reduce((z, b, j) => z + b * M[wi][i][j], 0) /
            worlds.length,
        0,
      ),
    ),
    best = Math.max(...vals),
    weights = p.map((v, i) =>
      vals[i] >= best - (level === "hard" ? 2300 : 3700)
        ? v +
          (isV3 ? 0.12 * ownPrior[i] : 0.08) *
            Math.exp((vals[i] - best) / 1400)
        : 0,
    );
  if (style === "pressure" && (g.p[s].bigStreak || 0) >= 2) {
    let alternative = as
      .map((a, i) => ({ a, v: vals[i] }))
      .filter((x) => !x.a.items.includes("big") && x.v > -140000)
      .sort((a, b) => b.v - a.v)[0];
    if (alternative && alternative.v >= best - 12000)
      return alternative.a;
  }
  if (!weights.some((x) => x > 0)) return as[vals.indexOf(best)];
  let x = rng() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < weights.length; i++) {
    x -= weights[i];
    if (x <= 0 && weights[i] > 0) return as[i];
  }
  return as[vals.indexOf(best)];
}
