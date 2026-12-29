import { CHARACTERS } from "../data/characters.js";
import { $, fmt, esc } from "../components/dom.js";

function renderDex() {
  const search = $("#dexSearch").value.replace(/\s/g, "").toLowerCase();

  const sort = $("#dexSort").value;

  const roster = CHARACTERS.filter(
    (c) =>
      !c.hidden && c.name.replace(/\s/g, "").toLowerCase().includes(search),
  ).sort((a, b) => {
    if (sort === "name") {
      return a.name.localeCompare(b.name, "ko");
    }

    if (sort === "hp") {
      return b.hp - a.hp || a.id - b.id;
    }

    return a.id - b.id;
  });

  $("#dexCount").textContent = `${roster.length}명`;

  $("#dexGrid").innerHTML = `
        <table class="dex-table">
            <thead>
                <tr>
                    <th>이미지</th>
                    <th>이름</th>
                    <th>티어</th>
                    <th>최대 HP</th>
                    <th>기술 1</th>
                    <th>기술 2</th>
                    <th>기술 3</th>
                    <th>반동</th>
                    <th>다음 각성</th>
                </tr>
            </thead>
            <tbody>
                ${roster
                  .map(
                    (c) => `
                    <tr data-dex-row="${c.id}">
                        <td>
                            <img class="portrait dex-portrait"
                                 src="img/character/${encodeURIComponent(c.image)}"
                                 alt="${esc(c.name)}">
                        </td>

                        <th scope="row" class="dex-name">
                            ${esc(c.name)}
                        </th>

                        <td>
                            <span class="tag tier-${c.tier}">
                                ${c.tier === "SS" ? "S" : c.tier}
                            </span>
                        </td>

                        <td class="dex-num">
                            ${fmt(c.hp)}
                        </td>

                        ${c.skills
                          .map(
                            (skill) => `
                            <td class="dex-skill">
                                <span>${esc(skill.name)}</span>
                                <b>${fmt(skill.damage)}</b>
                                ${
                                  skill.estimated
                                    ? '<small class="est">추정</small>'
                                    : ""
                                }
                            </td>
                        `,
                          )
                          .join("")}

                        <td class="dex-num">
                            ${fmt(c.recoil)}
                            ${
                              c.recoilEstimated
                                ? '<small class="est">추정</small>'
                                : ""
                            }
                        </td>

                        <td class="dex-next">
                            ${esc(
                              CHARACTERS.find((x) => x.id === c.next)?.name ??
                                "없음",
                            )}
                        </td>
                    </tr>
                `,
                  )
                  .join("")}
            </tbody>
        </table>

        ${
          roster.length === 0
            ? '<div class="empty">검색 결과가 없습니다.</div>'
            : ""
        }
    `;
}

$("#dexTotal").textContent =
  `총 ${CHARACTERS.filter((c) => !c.hidden).length}명`;

$("#dexSearch").addEventListener("input", renderDex);
$("#dexSort").addEventListener("change", renderDex);

renderDex();
