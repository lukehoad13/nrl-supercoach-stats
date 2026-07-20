const DISPLAY_ORDER = ["LW", "LC", "L2R", "FE", "HLF", "R2R", "RC", "RW", "FB", "PR", "HK", "LK"];

let table = [];
let sortKey = "team";
let sortDir = "asc";

const statusLine = document.getElementById("status-line");
const headRow = document.getElementById("defense-head");
const body = document.getElementById("defense-body");

init();

async function init() {
  try {
    const res = await fetch("data/defense_by_position.json");
    if (!res.ok) throw new Error(`Failed to load defense data (${res.status})`);
    const data = await res.json();
    table = data.table;
    statusLine.textContent = `${new Set(table.map((r) => r.team)).size} teams — up to round ${data.current_round}`;
    renderHead();
    render();
  } catch (err) {
    statusLine.textContent = `Error loading data: ${err.message}`;
  }
}

function cellFor(team, pos) {
  return table.find((r) => r.team === team && r.position === pos);
}

function colorFor(value, pos) {
  const values = table.filter((r) => r.position === pos).map((r) => r.points_per_min);
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (max === min) return "transparent";
  const t = (value - min) / (max - min);
  // green (low concede) -> red (high concede)
  const r = Math.round(60 + t * (200 - 60));
  const g = Math.round(160 - t * (160 - 60));
  const b = 70;
  return `rgba(${r}, ${g}, ${b}, 0.55)`;
}

function renderHead() {
  headRow.innerHTML =
    `<th data-key="team">Team</th>` +
    DISPLAY_ORDER.map((pos) => `<th data-key="${pos}" class="num">${pos}</th>`).join("");

  headRow.addEventListener("click", (e) => {
    const th = e.target.closest("th");
    if (!th) return;
    const key = th.dataset.key;
    if (sortKey === key) {
      sortDir = sortDir === "asc" ? "desc" : "asc";
    } else {
      sortKey = key;
      sortDir = key === "team" ? "asc" : "desc";
    }
    render();
  });
}

function render() {
  const teams = [...new Set(table.map((r) => r.team))];

  teams.sort((a, b) => {
    const dir = sortDir === "asc" ? 1 : -1;
    if (sortKey === "team") return a.localeCompare(b) * dir;
    const av = cellFor(a, sortKey)?.points_per_min ?? -Infinity;
    const bv = cellFor(b, sortKey)?.points_per_min ?? -Infinity;
    return (av - bv) * dir;
  });

  body.innerHTML = teams
    .map((team) => {
      const cells = DISPLAY_ORDER.map((pos) => {
        const cell = cellFor(team, pos);
        if (!cell) return `<td class="num">-</td>`;
        const bg = colorFor(cell.points_per_min, pos);
        const title = `${cell.sample_size} player-rounds, ${formatNum(cell.total_minutes, 0)} total minutes`;
        return `<td class="num" style="background:${bg}" title="${title}">${formatNum(cell.points_per_min, 2)}</td>`;
      }).join("");
      return `<tr><td class="player-link">${team}</td>${cells}</tr>`;
    })
    .join("");

  document.querySelectorAll("#defense-table thead th").forEach((th) => {
    th.classList.remove("sorted-asc", "sorted-desc");
    if (th.dataset.key === sortKey) th.classList.add(sortDir === "asc" ? "sorted-asc" : "sorted-desc");
  });
}
