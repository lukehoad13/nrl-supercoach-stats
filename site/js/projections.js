const GRANULAR_POSITIONS = ["LW", "LC", "L2R", "FE", "HLF", "R2R", "RC", "RW", "FB", "PR", "HK", "LK"];

let allPlayers = [];
let model = null;
let defenseLookup = new Map(); // `${team}|${position}` -> points_per_min
let minutesOverride = new Map(); // player_id -> minutes
let positionOverride = new Map(); // player_id -> granular position code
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
    const [projRes, defenseRes] = await Promise.all([
      fetch("data/projections.json"),
      fetch("data/defense_by_position.json"),
    ]);
    if (!projRes.ok) throw new Error(`Failed to load projections (${projRes.status})`);
    if (!defenseRes.ok) throw new Error(`Failed to load defense data (${defenseRes.status})`);
    const data = await projRes.json();
    const defenseData = await defenseRes.json();

    allPlayers = data.players;
    model = data.model;
    defenseData.table.forEach((row) => defenseLookup.set(`${row.team}|${row.position}`, row.points_per_min));

    data.rounds_available.forEach((r) => {
      fromRoundSelect.appendChild(new Option(`R${r}`, r));
      toRoundSelect.appendChild(new Option(`R${r}`, r));
    });
    fromRoundSelect.value = data.rounds_available[0];
    toRoundSelect.value = data.rounds_available[data.rounds_available.length - 1];

    populatePositionFilter();

    statusLine.textContent = `${allPlayers.length} players with projections — rounds ${data.rounds_available[0]} to ${data.rounds_available[data.rounds_available.length - 1]}`;
    modelLine.textContent = `Model: PPM = ${model.intercept.toFixed(3)} + ${model.own_ppm.toFixed(3)}×own_PPM + ${model.avg5.toFixed(4)}×avg5 + ${model.opp_conceded.toFixed(3)}×opponent_PPM_conceded (R²=${model.r_squared.toFixed(3)}, trained on ${model.n_train} player-rounds)`;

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

function concededPpm(opponent, position) {
  if (!opponent || !position) return null;
  return defenseLookup.has(`${opponent}|${position}`) ? defenseLookup.get(`${opponent}|${position}`) : null;
}

function predictedPpm(player, conceded) {
  if (conceded == null) return null;
  const raw = model.intercept + model.own_ppm * player.own_ppm + model.avg5 * player.avg5_current + model.opp_conceded * conceded;
  return Math.max(0, raw);
}

function computeRow(player) {
  const fixtures = fixturesInRange(player);
  const minutes = minutesOverride.get(player.player_id) ?? player.avg_minutes_default;
  const position = positionOverride.get(player.player_id) ?? player.granular_position;

  // Recompute both the model-driven and opponent-only figures against the
  // (possibly overridden) position, rather than trusting the pre-baked
  // per-round values, so a position override applies consistently everywhere.
  const enriched = fixtures.map((f) => {
    if (f.bye) return { ...f, conceded: null, ppm: null };
    const conceded = concededPpm(f.opponent, position);
    return { ...f, conceded, ppm: predictedPpm(player, conceded) };
  });

  const playable = enriched.filter((f) => !f.bye && f.ppm != null);
  const avgPpm = playable.length ? playable.reduce((sum, f) => sum + f.ppm, 0) / playable.length : null;
  const totalPoints = playable.reduce((sum, f) => sum + f.ppm * minutes, 0);
  const avgPoints = playable.length ? totalPoints / playable.length : null;

  const playableOpp = enriched.filter((f) => !f.bye && f.conceded != null);
  const avgPpmOpp = playableOpp.length ? playableOpp.reduce((sum, f) => sum + f.conceded, 0) / playableOpp.length : null;
  const totalPointsOpp = playableOpp.reduce((sum, f) => sum + f.conceded * minutes, 0);
  const avgPointsOpp = playableOpp.length ? totalPointsOpp / playableOpp.length : null;

  return {
    fixtures: enriched, minutes, position, avgPpm, avgPoints, totalPoints, games: playable.length,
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
      else if (sortKey === "price") { av = a.p.price ?? -1; bv = b.p.price ?? -1; }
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
          : `<span class="pos-tag" title="R${f.round} PPM conceded vs ${computed.position}: ${formatNum(f.conceded, 3)}">R${f.round} ${f.opponent}</span>`)
        .join("");
      const isOverridden = positionOverride.has(p.player_id) && positionOverride.get(p.player_id) !== p.granular_position;
      const posOptions = GRANULAR_POSITIONS
        .map((code) => `<option value="${code}" ${code === computed.position ? "selected" : ""}>${code}</option>`)
        .join("");
      return `
      <tr>
        <td class="player-link">${fullName(p)}</td>
        <td>${p.team ?? "-"}</td>
        <td class="num">${formatMoney(p.price)}</td>
        <td>${positions(p).map((pos) => `<span class="pos-tag">${pos}</span>`).join("")}</td>
        <td class="num">
          <select data-player-id="${p.player_id}" style="${isOverridden ? "border-color:var(--accent); color:var(--accent);" : ""}">
            ${posOptions}
          </select>
        </td>
        <td>${oppTags}</td>
        <td class="num">${computed.games}</td>
        <td class="num"><input type="number" min="0" max="80" step="1" value="${computed.minutes.toFixed(0)}"
              data-minutes-player-id="${p.player_id}" style="width:64px;" /></td>
        <td class="num">${formatNum(computed.avgPpm, 3)}</td>
        <td class="num">${formatNum(computed.avgPoints, 1)}</td>
        <td class="num">${formatNum(computed.totalPoints, 0)}</td>
        <td class="num">${formatNum(computed.avgPpmOpp, 3)}</td>
        <td class="num">${formatNum(computed.avgPointsOpp, 1)}</td>
        <td class="num">${formatNum(computed.totalPointsOpp, 0)}</td>
      </tr>`;
    })
    .join("");

  body.querySelectorAll("input[data-minutes-player-id]").forEach((input) => {
    input.addEventListener("change", () => {
      const pid = Number(input.dataset.minutesPlayerId);
      const val = Number(input.value);
      if (Number.isFinite(val) && val >= 0) {
        minutesOverride.set(pid, val);
      } else {
        minutesOverride.delete(pid);
      }
      render();
    });
  });

  body.querySelectorAll("select[data-player-id]").forEach((select) => {
    select.addEventListener("change", () => {
      const pid = Number(select.dataset.playerId);
      const player = allPlayers.find((pl) => pl.player_id === pid);
      if (select.value === player.granular_position) {
        positionOverride.delete(pid);
      } else {
        positionOverride.set(pid, select.value);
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
