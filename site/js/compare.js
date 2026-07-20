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
let selectedIds = [];
let chart = null;

const searchInput = document.getElementById("player-search");
const autocompleteList = document.getElementById("autocomplete-list");
const chipsEl = document.getElementById("chips");
const statusLine = document.getElementById("status-line");
const chartMetricSelect = document.getElementById("chart-metric");

init();

async function init() {
  try {
    const [playersData, roundsData] = await Promise.all([loadPlayers(), loadRounds()]);
    allPlayers = playersData.players;
    allRounds = roundsData;
    statusLine.textContent = `${allPlayers.length} players available — up to round ${playersData.current_round}`;
    renderChips();
    renderTable();
    renderChart();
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
  renderChart();
}

function removePlayer(id) {
  selectedIds = selectedIds.filter((x) => x !== id);
  renderChips();
  renderTable();
  renderChart();
}

function renderChips() {
  chipsEl.innerHTML = selectedIds
    .map((id, i) => {
      const p = allPlayers.find((pl) => pl.player_id === id);
      if (!p) return "";
      return `<span class="chip"><span style="width:8px;height:8px;border-radius:50%;background:${CHART_COLORS[i]};display:inline-block;"></span>${fullName(p)}<button data-id="${id}">×</button></span>`;
    })
    .join("");
  chipsEl.querySelectorAll("button").forEach((btn) => {
    btn.addEventListener("click", () => removePlayer(Number(btn.dataset.id)));
  });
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
