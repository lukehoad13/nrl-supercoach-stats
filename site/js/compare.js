const CHART_COLORS = ["#3ba55d", "#4f8ef7", "#f7b84f", "#e05b8f", "#8a6ff7", "#4fd3c4"];

const COMPARE_ROWS = [
  { key: "team", label: "Team" },
  { key: "pos", label: "Position(s)" },
  { key: "price", label: "Price", fmt: formatMoney },
  { key: "avg", label: "Season Avg" },
  { key: "avg3", label: "Avg (last 3)" },
  { key: "avg5", label: "Avg (last 5)" },
  { key: "avg_base_power", label: "Avg Base Power" },
  { key: "avg_base_power_last3", label: "Avg Base Power (last 3)" },
  { key: "avg_attacking_stats", label: "Avg Attacking Stats" },
  { key: "avg_attacking_stats_last3", label: "Avg Attacking Stats (last 3)" },
  { key: "avg_minutes_played", label: "Avg Minutes" },
  { key: "total_points", label: "Total Points (season)" },
  { key: "total_games", label: "Total Games" },
];

let allPlayers = [];
let allRounds = [];
let positionRowMap = new Map();
let selectedIds = [];
let openLogIds = new Set();
let chart = null;

const searchInput = document.getElementById("player-search");
const autocompleteList = document.getElementById("autocomplete-list");
const chipsEl = document.getElementById("chips");
const statusLine = document.getElementById("status-line");
const chartMetricSelect = document.getElementById("chart-metric");

init();

async function init() {
  try {
    const [playersData, roundsData, posMap] = await Promise.all([
      loadPlayers(), loadRounds(), loadPlayerRoundPositions(),
    ]);
    allPlayers = playersData.players;
    allRounds = roundsData;
    positionRowMap = posMap;
    statusLine.textContent = `${allPlayers.length} players available — up to round ${playersData.current_round}`;
    renderChips();
    renderTable();
    renderBreakdown();
    renderChart();
    renderGameLogs();
  } catch (err) {
    statusLine.textContent = `Error loading data: ${err.message}`;
  }
}

searchInput.addEventListener("input", () => {
  const q = searchInput.value.trim().toLowerCase();
  if (!q) {
    autocompleteList.hidden = true;
    return;
  }
  const matches = allPlayers
    .filter((p) => !selectedIds.includes(p.player_id))
    .filter((p) => fullName(p).toLowerCase().includes(q) || (p.team || "").toLowerCase().includes(q))
    .slice(0, 12);
  autocompleteList.innerHTML = matches
    .map((p) => `<div data-id="${p.player_id}">${fullName(p)} <span style="color:var(--muted)">(${p.team ?? "-"} · ${positions(p).join("/")})</span></div>`)
    .join("");
  autocompleteList.hidden = matches.length === 0;
});

autocompleteList.addEventListener("click", (e) => {
  const row = e.target.closest("div[data-id]");
  if (!row) return;
  addPlayer(Number(row.dataset.id));
  searchInput.value = "";
  autocompleteList.hidden = true;
});

document.addEventListener("click", (e) => {
  if (!e.target.closest(".autocomplete")) autocompleteList.hidden = true;
});

function addPlayer(id) {
  if (selectedIds.includes(id) || selectedIds.length >= CHART_COLORS.length) return;
  selectedIds.push(id);
  renderChips();
  renderTable();
  renderBreakdown();
  renderChart();
  renderGameLogs();
}

function removePlayer(id) {
  selectedIds = selectedIds.filter((x) => x !== id);
  openLogIds.delete(id);
  renderChips();
  renderTable();
  renderBreakdown();
  renderChart();
  renderGameLogs();
}

function renderChips() {
  chipsEl.innerHTML = selectedIds
    .map((id, i) => {
      const p = allPlayers.find((pl) => pl.player_id === id);
      if (!p) return "";
      const logOn = openLogIds.has(id);
      return `<span class="chip"><span style="width:8px;height:8px;border-radius:50%;background:${CHART_COLORS[i]};display:inline-block;"></span>${fullName(p)}<button class="log-toggle" data-id="${id}" style="color:${logOn ? "var(--accent)" : "var(--muted)"}; font-size:11px; padding:0 4px;">LOG</button><button data-id="${id}">×</button></span>`;
    })
    .join("");
  chipsEl.querySelectorAll("button:not(.log-toggle)").forEach((btn) => {
    btn.addEventListener("click", () => removePlayer(Number(btn.dataset.id)));
  });
  chipsEl.querySelectorAll("button.log-toggle").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = Number(btn.dataset.id);
      if (openLogIds.has(id)) openLogIds.delete(id);
      else openLogIds.add(id);
      renderChips();
      renderGameLogs();
    });
  });
}

function computeRawAverages(playerId) {
  const games = allRounds.filter((r) => r.player_id === playerId && (r.minutes_played || 0) > 0);
  const avgs = {};
  RAW_STAT_ROWS.forEach(({ key }) => {
    avgs[key] = games.length ? games.reduce((sum, g) => sum + (g[key] || 0), 0) / games.length : null;
  });
  return avgs;
}

function renderBreakdown() {
  const head = document.getElementById("breakdown-head");
  const body = document.getElementById("breakdown-body");

  if (selectedIds.length === 0) {
    head.innerHTML = "";
    body.innerHTML = "";
    return;
  }

  const selectedPlayers = selectedIds.map((id) => allPlayers.find((p) => p.player_id === id));
  head.innerHTML = `<th>Stat</th>` + selectedPlayers.map((p) => `<th>${fullName(p)}</th>`).join("");

  const perPlayerAvgs = selectedIds.map((id) => computeRawAverages(id));
  body.innerHTML = RAW_STAT_ROWS.map((row) => {
    const cells = perPlayerAvgs.map((avgs) => `<td class="num">${formatNum(avgs[row.key], 2)}</td>`).join("");
    return `<tr><td>${row.label}</td>${cells}</tr>`;
  }).join("");
}

function renderGameLogs() {
  const container = document.getElementById("game-logs");
  const columns = [
    { key: "round", label: "Rd" },
    { key: "opp_team", label: "Opp" },
    { key: "granular_position", label: "Pos" },
    { key: "minutes_played", label: "Mins" },
    { key: "points", label: "Points" },
    { key: "price", label: "Price", fmt: formatMoney },
    ...RAW_STAT_ROWS,
  ];

  container.innerHTML = selectedIds
    .filter((id) => openLogIds.has(id))
    .map((id) => {
      const p = allPlayers.find((pl) => pl.player_id === id);
      const games = allRounds
        .filter((r) => r.player_id === id)
        .slice()
        .sort((a, b) => a.round - b.round)
        .map((r) => ({ ...r, granular_position: positionRowMap.get(`${id}-${r.round}`) ?? "-" }));

      const head = columns.map((c) => `<th class="num">${c.label}</th>`).join("");
      const rows = games
        .map((g) => {
          const cells = columns
            .map((c) => {
              let val = g[c.key];
              if (c.fmt) val = c.fmt(val);
              else if (c.key !== "opp_team" && c.key !== "granular_position" && typeof val === "number") val = formatNum(val, 0);
              return `<td class="num">${val ?? "-"}</td>`;
            })
            .join("");
          return `<tr>${cells}</tr>`;
        })
        .join("");

      return `
        <div style="font-weight:700; margin:20px 0 10px;">${fullName(p)} — full game log</div>
        <div class="table-wrap">
          <table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>
        </div>`;
    })
    .join("");
}

function renderTable() {
  const head = document.getElementById("compare-head");
  const body = document.getElementById("compare-body");

  if (selectedIds.length === 0) {
    head.innerHTML = "";
    body.innerHTML = `<tr><td class="empty-state">Search for players above to compare them.</td></tr>`;
    return;
  }

  const selectedPlayers = selectedIds.map((id) => allPlayers.find((p) => p.player_id === id));

  head.innerHTML =
    `<th>Stat</th>` + selectedPlayers.map((p) => `<th>${fullName(p)}</th>`).join("");

  body.innerHTML = COMPARE_ROWS.map((row) => {
    const cells = selectedPlayers
      .map((p) => {
        let val;
        if (row.key === "pos") val = positions(p).join(" / ");
        else val = p[row.key];
        if (row.fmt) val = row.fmt(val);
        else if (typeof val === "number") val = formatNum(val);
        return `<td class="num">${val ?? "-"}</td>`;
      })
      .join("");
    return `<tr><td>${row.label}</td>${cells}</tr>`;
  }).join("");
}

function renderChart() {
  const ctx = document.getElementById("trend-chart");
  const metric = chartMetricSelect.value;

  if (chart) {
    chart.destroy();
    chart = null;
  }
  if (selectedIds.length === 0) return;

  const rounds = [...new Set(allRounds.map((r) => r.round))].sort((a, b) => a - b);

  const datasets = selectedIds.map((id, i) => {
    const p = allPlayers.find((pl) => pl.player_id === id);
    const byRound = new Map(
      allRounds.filter((r) => r.player_id === id).map((r) => [r.round, r[metric]])
    );
    return {
      label: p ? fullName(p) : `#${id}`,
      data: rounds.map((r) => byRound.has(r) ? byRound.get(r) : null),
      borderColor: CHART_COLORS[i],
      backgroundColor: CHART_COLORS[i],
      spanGaps: true,
      tension: 0.25,
    };
  });

  chart = new Chart(ctx, {
    type: "line",
    data: { labels: rounds.map((r) => `R${r}`), datasets },
    options: {
      responsive: true,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { labels: { color: "#e8edf2" } },
      },
      scales: {
        x: { ticks: { color: "#8a97a3" }, grid: { color: "#2a343d" } },
        y: { ticks: { color: "#8a97a3" }, grid: { color: "#2a343d" } },
      },
    },
  });
}

chartMetricSelect.addEventListener("change", renderChart);
