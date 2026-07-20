let allSwings = [];
let sortKey = "amount";
let sortDir = "desc";

const typeSelect = document.getElementById("type-select");
const positionFilter = document.getElementById("position-filter");
const searchInput = document.getElementById("search");
const statusLine = document.getElementById("status-line");
const swingsBody = document.getElementById("swings-body");
const summaryBody = document.getElementById("summary-body");
const summaryTitle = document.getElementById("summary-title");
const swingsTheadRow = document.querySelector("#swings-table thead tr");

init();

async function init() {
  try {
    const res = await fetch("data/price_swings.json");
    if (!res.ok) throw new Error(`Failed to load price swing data (${res.status})`);
    const data = await res.json();
    allSwings = data.swings.map((s) => ({ ...s, rate: s.rounds > 0 ? s.amount / s.rounds : s.amount }));
    statusLine.textContent = `${allSwings.length} price cycles across the season — up to round ${data.current_round}`;
    populatePositionFilter();
    render();
  } catch (err) {
    statusLine.textContent = `Error loading data: ${err.message}`;
  }
}

function populatePositionFilter() {
  uniquePositions(allSwings).forEach((pos) => {
    const opt = document.createElement("option");
    opt.value = pos;
    opt.textContent = pos;
    positionFilter.appendChild(opt);
  });
}

function getTyped() {
  return allSwings.filter((s) => s.type === typeSelect.value);
}

function getFiltered() {
  const q = searchInput.value.trim().toLowerCase();
  const pos = positionFilter.value;
  return getTyped().filter((s) => {
    if (pos && !positions(s).includes(pos)) return false;
    if (!q) return true;
    return fullName(s).toLowerCase().includes(q) || (s.team || "").toLowerCase().includes(q);
  });
}

function getSortValue(s, key) {
  if (key === "name") return fullName(s).toLowerCase();
  if (key === "team") return s.team || "";
  if (key === "pos") return positions(s).join(",");
  return s[key];
}

function sortRows(rows) {
  const dir = sortDir === "asc" ? 1 : -1;
  return rows.slice().sort((a, b) => {
    const av = getSortValue(a, sortKey);
    const bv = getSortValue(b, sortKey);
    if (typeof av === "string") return av.localeCompare(bv) * dir;
    return (av - bv) * dir;
  });
}

function renderSummary() {
  const typed = getTyped();
  summaryTitle.textContent =
    typeSelect.value === "rise" ? "Average rise by position" : "Average fall by position";

  const buckets = new Map();
  typed.forEach((s) => {
    positions(s).forEach((pos) => {
      if (!buckets.has(pos)) buckets.set(pos, []);
      buckets.get(pos).push(s);
    });
  });

  const rows = POSITION_ORDER.filter((p) => buckets.has(p)).map((pos) => {
    const items = buckets.get(pos);
    const avg = (arr) => arr.reduce((a, b) => a + b, 0) / arr.length;
    return {
      pos,
      count: items.length,
      avg_amount: avg(items.map((i) => i.amount)),
      avg_rounds: avg(items.map((i) => i.rounds)),
      avg_rate: avg(items.map((i) => i.rate)),
    };
  });

  rows.sort((a, b) => b.avg_amount - a.avg_amount);

  summaryBody.innerHTML = rows
    .map(
      (r) => `
    <tr>
      <td><span class="pos-tag">${r.pos}</span></td>
      <td class="num">${r.count}</td>
      <td class="num">${formatMoney(r.avg_amount)}</td>
      <td class="num">${formatNum(r.avg_rounds)}</td>
      <td class="num">${formatMoney(r.avg_rate)}</td>
    </tr>`
    )
    .join("");
}

function render() {
  renderSummary();

  const rows = sortRows(getFiltered());
  swingsBody.innerHTML = rows
    .map(
      (s) => `
    <tr>
      <td class="player-link">${fullName(s)}</td>
      <td>${s.team ?? "-"}</td>
      <td>${positions(s).map((pos) => `<span class="pos-tag">${pos}</span>`).join("")}</td>
      <td class="num">${formatMoney(s.amount)}</td>
      <td class="num">${s.rounds}</td>
      <td class="num">${formatMoney(s.rate)}</td>
      <td class="num">R${s.start_round}</td>
      <td class="num">R${s.end_round}</td>
      <td class="num">${formatMoney(s.start_price)}</td>
      <td class="num">${formatMoney(s.end_price)}</td>
    </tr>`
    )
    .join("");

  document.querySelectorAll("#swings-table thead th").forEach((th) => {
    th.classList.remove("sorted-asc", "sorted-desc");
    if (th.dataset.key === sortKey) th.classList.add(sortDir === "asc" ? "sorted-asc" : "sorted-desc");
  });
}

swingsTheadRow.addEventListener("click", (e) => {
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

typeSelect.addEventListener("change", render);
positionFilter.addEventListener("change", render);
searchInput.addEventListener("input", render);
