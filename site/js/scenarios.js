let allPlayers = [];
let allRounds = [];
let positionRowMap = new Map();

let selectedPlayerId = null;
let teammateId = null;

const playerSearch = document.getElementById("player-search");
const playerAutocomplete = document.getElementById("player-autocomplete");
const selectedPlayerLine = document.getElementById("selected-player-line");
const minMinutesInput = document.getElementById("min-minutes");
const splitModeSelect = document.getElementById("split-mode");
const teammateControls = document.getElementById("teammate-controls");
const teammateSearch = document.getElementById("teammate-search");
const teammateAutocomplete = document.getElementById("teammate-autocomplete");
const teammatePositionSelect = document.getElementById("teammate-position");
const teammateSelectedLine = document.getElementById("teammate-selected-line");
const statusLine = document.getElementById("status-line");

init();

async function init() {
  try {
    const [playersData, roundsData, posMap] = await Promise.all([
      loadPlayers(), loadRounds(), loadPlayerRoundPositions(),
    ]);
    allPlayers = playersData.players;
    allRounds = roundsData;
    positionRowMap = posMap;
    statusLine.textContent = `${allPlayers.length} players available.`;
  } catch (err) {
    statusLine.textContent = `Error loading data: ${err.message}`;
  }
}

function playerPositionsPlayed(pid) {
  const set = new Set();
  positionRowMap.forEach((pos, key) => {
    if (key.startsWith(`${pid}-`)) set.add(pos);
  });
  return [...set].sort();
}

// --- Player search ---
playerSearch.addEventListener("input", () => {
  const q = playerSearch.value.trim().toLowerCase();
  if (!q) { playerAutocomplete.hidden = true; return; }
  const matches = allPlayers
    .filter((p) => fullName(p).toLowerCase().includes(q) || (p.team || "").toLowerCase().includes(q))
    .slice(0, 12);
  playerAutocomplete.innerHTML = matches
    .map((p) => `<div data-id="${p.player_id}">${fullName(p)} <span style="color:var(--muted)">(${p.team ?? "-"} · ${positions(p).join("/")})</span></div>`)
    .join("");
  playerAutocomplete.hidden = matches.length === 0;
});

playerAutocomplete.addEventListener("click", (e) => {
  const row = e.target.closest("div[data-id]");
  if (!row) return;
  selectedPlayerId = Number(row.dataset.id);
  teammateId = null;
  teammateSearch.value = "";
  teammateSelectedLine.textContent = "";
  playerSearch.value = "";
  playerAutocomplete.hidden = true;
  updateSelectedPlayerLine();
  populateTeammatePosition();
  render();
});

function updateSelectedPlayerLine() {
  const p = allPlayers.find((pl) => pl.player_id === selectedPlayerId);
  if (!p) { selectedPlayerLine.textContent = "No player selected."; return; }
  const played = playerPositionsPlayed(selectedPlayerId);
  selectedPlayerLine.textContent =
    `${fullName(p)} (${p.team ?? "-"}, ${positions(p).join("/")})` +
    (played.length ? ` — resolved granular positions this season: ${played.join(", ")}` : " — no resolved granular position data this season");
}

// --- Teammate search (only used in teammate split mode) ---
teammateSearch.addEventListener("input", () => {
  const q = teammateSearch.value.trim().toLowerCase();
  if (!q || !selectedPlayerId) { teammateAutocomplete.hidden = true; return; }
  const me = allPlayers.find((p) => p.player_id === selectedPlayerId);
  const matches = allPlayers
    .filter((p) => p.player_id !== selectedPlayerId && p.team === me?.team)
    .filter((p) => fullName(p).toLowerCase().includes(q))
    .slice(0, 12);
  teammateAutocomplete.innerHTML = matches
    .map((p) => `<div data-id="${p.player_id}">${fullName(p)} <span style="color:var(--muted)">(${positions(p).join("/")})</span></div>`)
    .join("");
  teammateAutocomplete.hidden = matches.length === 0;
});

teammateAutocomplete.addEventListener("click", (e) => {
  const row = e.target.closest("div[data-id]");
  if (!row) return;
  teammateId = Number(row.dataset.id);
  const p = allPlayers.find((pl) => pl.player_id === teammateId);
  teammateSelectedLine.textContent = `Teammate: ${fullName(p)}`;
  teammateSearch.value = "";
  teammateAutocomplete.hidden = true;
  populateTeammatePosition();
  render();
});

function populateTeammatePosition() {
  teammatePositionSelect.innerHTML = `<option value="">Any position</option>`;
  if (!teammateId) return;
  playerPositionsPlayed(teammateId).forEach((pos) => {
    teammatePositionSelect.appendChild(new Option(pos, pos));
  });
}

document.addEventListener("click", (e) => {
  if (!e.target.closest("#player-search") && !e.target.closest("#player-autocomplete")) playerAutocomplete.hidden = true;
  if (!e.target.closest("#teammate-search") && !e.target.closest("#teammate-autocomplete")) teammateAutocomplete.hidden = true;
});

splitModeSelect.addEventListener("change", () => {
  teammateControls.hidden = splitModeSelect.value !== "teammate";
  render();
});
minMinutesInput.addEventListener("input", render);
teammatePositionSelect.addEventListener("change", render);

// --- Bucket computation ---
function gamesForPlayer(pid) {
  return allRounds.filter((r) => r.player_id === pid);
}

function filteredGames(pid) {
  const minMinutes = Number(minMinutesInput.value) || 0;
  return gamesForPlayer(pid).filter((g) => {
    const minutes = g.minutes_played || 0;
    const points = g.points || 0;
    // Always drop true non-plays (byes, unused bench weeks) regardless of
    // the minutes threshold below -- a 0-minute/0-point row isn't "a game
    // played under 1 minute", it's not a game at all.
    if (minutes === 0 && points === 0) return false;
    return minutes >= minMinutes;
  });
}

function computeBucketStats(games) {
  const n = games.length;
  const sum = (key) => games.reduce((s, g) => s + (g[key] || 0), 0);
  const mean = (key) => (n ? sum(key) / n : null);
  const totalMinutes = sum("minutes_played");

  const raw = {};
  RAW_STAT_ROWS.forEach(({ key }) => { raw[key] = mean(key); });

  return {
    count: n,
    avg_minutes: mean("minutes_played"),
    avg_points: mean("points"),
    avg_ppm: totalMinutes > 0 ? sum("points") / totalMinutes : null,
    avg_base_power: mean("base_power"),
    avg_attacking_stats: mean("attacking_stats"),
    raw,
  };
}

function buildBuckets() {
  if (!selectedPlayerId) return [];
  const games = filteredGames(selectedPlayerId);
  const mode = splitModeSelect.value;

  if (mode === "position") {
    const byPos = new Map();
    games.forEach((g) => {
      const pos = positionRowMap.get(`${selectedPlayerId}-${g.round}`);
      if (!pos) return;
      if (!byPos.has(pos)) byPos.set(pos, []);
      byPos.get(pos).push(g);
    });
    return [...byPos.entries()]
      .sort((a, b) => b[1].length - a[1].length)
      .map(([pos, gms]) => ({ label: pos, games: gms }));
  }

  if (mode === "teammate") {
    if (!teammateId) return [];
    const teammatePos = teammatePositionSelect.value;
    const withGames = [];
    const withoutGames = [];
    games.forEach((g) => {
      const tRow = allRounds.find((r) => r.player_id === teammateId && r.round === g.round);
      const played = tRow && (tRow.minutes_played || 0) > 0;
      const posOk = !teammatePos || positionRowMap.get(`${teammateId}-${g.round}`) === teammatePos;
      if (played && posOk) withGames.push(g);
      else withoutGames.push(g);
    });
    const teammate = allPlayers.find((p) => p.player_id === teammateId);
    const posLabel = teammatePos ? ` at ${teammatePos}` : "";
    return [
      { label: `With ${teammate ? fullName(teammate) : "teammate"}${posLabel}`, games: withGames },
      { label: `Without ${teammate ? fullName(teammate) : "teammate"}${posLabel}`, games: withoutGames },
    ];
  }

  return [{ label: "All games (filtered)", games }];
}

function render() {
  const buckets = buildBuckets();
  const summaryHead = document.getElementById("summary-head");
  const summaryBody = document.getElementById("summary-body");
  const breakdownHead = document.getElementById("breakdown-head");
  const breakdownBody = document.getElementById("breakdown-body");

  if (!selectedPlayerId || buckets.length === 0) {
    summaryHead.innerHTML = "";
    breakdownHead.innerHTML = "";
    const msg = !selectedPlayerId
      ? "Pick a player above to begin."
      : "Pick a teammate above to compare with/without splits.";
    summaryBody.innerHTML = `<tr><td class="empty-state">${msg}</td></tr>`;
    breakdownBody.innerHTML = "";
    return;
  }

  const computed = buckets.map((b) => ({ label: b.label, stats: computeBucketStats(b.games) }));

  summaryHead.innerHTML = `<th>Stat</th>` + computed.map((c) => `<th>${c.label}</th>`).join("");
  const summaryRows = [
    { label: "Games", val: (s) => s.count },
    { label: "Avg Minutes", val: (s) => formatNum(s.avg_minutes) },
    { label: "Avg Points", val: (s) => formatNum(s.avg_points) },
    { label: "Avg PPM", val: (s) => formatNum(s.avg_ppm, 3) },
    { label: "Avg Base Power", val: (s) => formatNum(s.avg_base_power) },
    { label: "Avg Attacking Stats", val: (s) => formatNum(s.avg_attacking_stats) },
  ];
  summaryBody.innerHTML = summaryRows
    .map((row) => `<tr><td>${row.label}</td>${computed.map((c) => `<td class="num">${row.val(c.stats)}</td>`).join("")}</tr>`)
    .join("");

  breakdownHead.innerHTML = `<th>Stat</th>` + computed.map((c) => `<th>${c.label}</th>`).join("");
  breakdownBody.innerHTML = RAW_STAT_ROWS
    .map((row) => `<tr><td>${row.label}</td>${computed.map((c) => `<td class="num">${formatNum(c.stats.raw[row.key], 2)}</td>`).join("")}</tr>`)
    .join("");
}
