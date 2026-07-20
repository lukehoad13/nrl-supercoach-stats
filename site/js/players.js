let allPlayers = [];
let sortKey = "avg";
let sortDir = "desc";

const searchInput = document.getElementById("search");
const positionFilter = document.getElementById("position-filter");
const metricSelect = document.getElementById("metric-select");
const statusLine = document.getElementById("status-line");
const tbody = document.getElementById("players-body");
const theadRow = document.querySelector("#players-table thead tr");

init();

async function init() {
  try {
    const data = await loadPlayers();
    allPlayers = data.players;
    statusLine.textContent = `${allPlayers.length} players — up to round ${data.current_round}`;
    populatePositionFilter();
    render();
  } catch (err) {
    statusLine.textContent = `Error loading data: ${err.message}`;
  }
}

function populatePositionFilter() {
  uniquePositions(allPlayers).forEach((pos) => {
    const opt = document.createElement("option");
    opt.value = pos;
    opt.textContent = pos;
    positionFilter.appendChild(opt);
  });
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

function getSortValue(p, key) {
  if (key === "name") return fullName(p).toLowerCase();
  if (key === "team") return (p.team || "");
  if (key === "pos") return positions(p).join(",");
  return p[key];
}

function sortRows(rows) {
  const dir = sortDir === "asc" ? 1 : -1;
  return rows.slice().sort((a, b) => {
    const av = getSortValue(a, sortKey);
    const bv = getSortValue(b, sortKey);
    if (av == null && bv == null) return 0;
    if (av == null) return 1;
    if (bv == null) return -1;
    if (typeof av === "string") return av.localeCompare(bv) * dir;
    return (av - bv) * dir;
  });
}

function render() {
  const rows = sortRows(getFiltered());
  tbody.innerHTML = rows
    .map(
      (p) => `
    <tr>
      <td class="player-link">${fullName(p)}</td>
      <td>${p.team ?? "-"}</td>
      <td>${positions(p).map((pos) => `<span class="pos-tag">${pos}</span>`).join("")}</td>
      <td class="num">${formatMoney(p.price)}</td>
      <td class="num">${p.price_change > 0 ? "+" : ""}${p.price_change ?? 0}</td>
      <td class="num">${formatNum(p.avg)}</td>
      <td class="num">${formatNum(p.avg3)}</td>
      <td class="num">${formatNum(p.avg5)}</td>
      <td class="num">${formatNum(p.avg_base_power)}</td>
      <td class="num">${formatNum(p.avg_base_power_last3)}</td>
      <td class="num">${formatNum(p.avg_attacking_stats)}</td>
      <td class="num">${formatNum(p.avg_attacking_stats_last3)}</td>
      <td class="num">${formatNum(p.avg_minutes_played)}</td>
    </tr>`
    )
    .join("");

  document.querySelectorAll("#players-table thead th").forEach((th) => {
    th.classList.remove("sorted-asc", "sorted-desc");
    if (th.dataset.key === sortKey) th.classList.add(sortDir === "asc" ? "sorted-asc" : "sorted-desc");
  });
}

theadRow.addEventListener("click", (e) => {
  const th = e.target.closest("th");
  if (!th) return;
  const key = th.dataset.key;
  if (sortKey === key) {
    sortDir = sortDir === "asc" ? "desc" : "asc";
  } else {
    sortKey = key;
    sortDir = "desc";
  }
  render();
});

searchInput.addEventListener("input", render);
positionFilter.addEventListener("change", render);
metricSelect.addEventListener("change", () => {
  sortKey = metricSelect.value;
  sortDir = "desc";
  render();
});
