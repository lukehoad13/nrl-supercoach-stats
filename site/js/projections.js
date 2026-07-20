let allPlayers = [];
let minutesOverride = new Map(); // player_id -> minutes
let sortKey = "avg_ppm";
let sortDir = "desc";

const fromRoundSelect = document.getElementById("from-round");
const toRoundSelect = document.getElementById("to-round");
const positionFilter = document.getElementById("position-filter");
const searchInput = document.getElementById("search");
const statusLine = document.getElementById("status-line");
const modelLine = document.getElementById("model-line");
const body = document.getElementById("proj-body");
const theadRow = document.querySelector("#proj-table thead tr");

init();

async function init() {
  try {
    const res = await fetch("data/projections.json");
    if (!res.ok) throw new Error(`Failed to load projections (${res.status})`);
    const data = await res.json();
    allPlayers = data.players;

    data.rounds_available.forEach((r) => {
      fromRoundSelect.appendChild(new Option(`R${r}`, r));
      toRoundSelect.appendChild(new Option(`R${r}`, r));
    });
    fromRoundSelect.value = data.rounds_available[0];
    toRoundSelect.value = data.rounds_available[data.rounds_available.length - 1];

    populatePositionFilter();

    const m = data.model;
    statusLine.textContent = `${allPlayers.length} players with projections — rounds ${data.rounds_available[0]} to ${data.rounds_available[data.rounds_available.length - 1]}`;
    modelLine.textContent = `Model: PPM = ${m.intercept.toFixed(3)} + ${m.own_ppm.toFixed(3)}×own_PPM + ${m.avg5.toFixed(4)}×avg5 + ${m.opp_conceded.toFixed(3)}×opponent_PPM_conceded (R²=${m.r_squared.toFixed(3)}, trained on ${m.n_train} player-rounds)`;

    render();
  } catch (err) {
    statusLine.textContent = `Error loading data: ${err.message}`;
  }
}

function populatePositionFilter() {
  uniquePositions(allPlayers).forEach((pos) => {
    positionFilter.appendChild(new Option(pos, pos));
  });
}

function fixturesInRange(player) {
  const from = Number(fromRoundSelect.value);
  const to = Number(toRoundSelect.value);
  return player.fixtures.filter((f) => f.round >= from && f.round <= to);
}

function computeRow(player) {
  const fixtures = fixturesInRange(player);
  const playable = fixtures.filter((f) => !f.bye && f.predicted_ppm != null);
  const minutes = minutesOverride.get(player.player_id) ?? player.avg_minutes_default;

  const avgPpm = playable.length
    ? playable.reduce((sum, f) => sum + f.predicted_ppm, 0) / playable.length
    : null;
  const totalPoints = playable.reduce((sum, f) => sum + f.predicted_ppm * minutes, 0);
  const avgPoints = playable.length ? totalPoints / playable.length : null;

  const playableOpp = fixtures.filter((f) => !f.bye && f.opp_conceded_ppm != null);
  const avgPpmOpp = playableOpp.length
    ? playableOpp.reduce((sum, f) => sum + f.opp_conceded_ppm, 0) / playableOpp.length
    : null;
  const totalPointsOpp = playableOpp.reduce((sum, f) => sum + f.opp_conceded_ppm * minutes, 0);
  const avgPointsOpp = playableOpp.length ? totalPointsOpp / playableOpp.length : null;

  return {
    fixtures, playable, minutes, avgPpm, avgPoints, totalPoints, games: playable.length,
    avgPpmOpp, avgPointsOpp, totalPointsOpp,
  };
}

function getFiltered() {
  const q = searchInput.value.trim().toLowerCase();
  const pos = positionFilter.value;
  return allPlayers.filter((p) => {
    if (pos && !positions(p).includes(pos)) return false;
    if (!q) return true;
    return fullName(p).toLowerCase().includes(q) || (p.team || "").toLowerCase().includes(q);
  });
}

function sortRows(rows) {
  const dir = sortDir === "asc" ? 1 : -1;
  return rows
    .map((p) => ({ p, computed: computeRow(p) }))
    .sort((a, b) => {
      let av, bv;
      if (sortKey === "name") { av = fullName(a.p).toLowerCase(); bv = fullName(b.p).toLowerCase(); }
      else if (sortKey === "team") { av = a.p.team || ""; bv = b.p.team || ""; }
      else if (sortKey === "pos") { av = positions(a.p).join(","); bv = positions(b.p).join(","); }
      else if (sortKey === "games") { av = a.computed.games; bv = b.computed.games; }
      else if (sortKey === "avg_ppm") { av = a.computed.avgPpm ?? -1; bv = b.computed.avgPpm ?? -1; }
      else if (sortKey === "avg_points") { av = a.computed.avgPoints ?? -1; bv = b.computed.avgPoints ?? -1; }
      else if (sortKey === "total_points") { av = a.computed.totalPoints; bv = b.computed.totalPoints; }
      else if (sortKey === "avg_ppm_opp") { av = a.computed.avgPpmOpp ?? -1; bv = b.computed.avgPpmOpp ?? -1; }
      else if (sortKey === "avg_points_opp") { av = a.computed.avgPointsOpp ?? -1; bv = b.computed.avgPointsOpp ?? -1; }
      else if (sortKey === "total_points_opp") { av = a.computed.totalPointsOpp; bv = b.computed.totalPointsOpp; }
      if (typeof av === "string") return av.localeCompare(bv) * dir;
      return (av - bv) * dir;
    });
}

function render() {
  const rows = sortRows(getFiltered());

  body.innerHTML = rows
    .map(({ p, computed }) => {
      const oppTags = computed.fixtures
        .map((f) => f.bye
          ? `<span class="pos-tag">R${f.round} BYE</span>`
          : `<span class="pos-tag" title="R${f.round} PPM conceded matchup">R${f.round} ${f.opponent}</span>`)
        .join("");
      return `
      <tr>
        <td class="player-link">${fullName(p)}</td>
        <td>${p.team ?? "-"}</td>
        <td>${positions(p).map((pos) => `<span class="pos-tag">${pos}</span>`).join("")}</td>
        <td>${oppTags}</td>
        <td class="num">${computed.games}</td>
        <td class="num"><input type="number" min="0" max="80" step="1" value="${computed.minutes.toFixed(0)}"
              data-player-id="${p.player_id}" style="width:64px;" /></td>
        <td class="num">${formatNum(computed.avgPpm, 3)}</td>
        <td class="num">${formatNum(computed.avgPoints, 1)}</td>
        <td class="num">${formatNum(computed.totalPoints, 0)}</td>
        <td class="num">${formatNum(computed.avgPpmOpp, 3)}</td>
        <td class="num">${formatNum(computed.avgPointsOpp, 1)}</td>
        <td class="num">${formatNum(computed.totalPointsOpp, 0)}</td>
      </tr>`;
    })
    .join("");

  body.querySelectorAll("input[data-player-id]").forEach((input) => {
    input.addEventListener("change", () => {
      const pid = Number(input.dataset.playerId);
      const val = Number(input.value);
      if (Number.isFinite(val) && val >= 0) {
        minutesOverride.set(pid, val);
      } else {
        minutesOverride.delete(pid);
      }
      render();
    });
  });

  document.querySelectorAll("#proj-table thead th").forEach((th) => {
    th.classList.remove("sorted-asc", "sorted-desc");
    if (th.dataset.key === sortKey) th.classList.add(sortDir === "asc" ? "sorted-asc" : "sorted-desc");
  });
}

theadRow.addEventListener("click", (e) => {
  const th = e.target.closest("th");
  if (!th || !th.dataset.key) return;
  const key = th.dataset.key;
  if (sortKey === key) {
    sortDir = sortDir === "asc" ? "desc" : "asc";
  } else {
    sortKey = key;
    sortDir = "desc";
  }
  render();
});

[fromRoundSelect, toRoundSelect, positionFilter].forEach((el) => el.addEventListener("change", render));
searchInput.addEventListener("input", render);
