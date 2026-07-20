const POSITION_ORDER = ["HOK", "FRF", "2RF", "HFB", "5/8", "CTW", "FLB"];

function fullName(p) {
  return `${p.first_name} ${p.last_name}`;
}

function positions(p) {
  return [p.position_one, p.position_two].filter(Boolean);
}

function formatMoney(v) {
  if (v == null) return "-";
  return "$" + Math.round(v).toLocaleString();
}

function formatNum(v, decimals = 1) {
  if (v == null || Number.isNaN(v)) return "-";
  return Number(v).toFixed(decimals);
}

async function loadPlayers() {
  const res = await fetch("data/players.json");
  if (!res.ok) throw new Error(`Failed to load player data (${res.status})`);
  return res.json();
}

async function loadRounds() {
  const res = await fetch("data/rounds.json");
  if (!res.ok) throw new Error(`Failed to load round data (${res.status})`);
  return res.json();
}

function uniquePositions(players) {
  const set = new Set();
  players.forEach((p) => positions(p).forEach((pos) => set.add(pos)));
  return POSITION_ORDER.filter((p) => set.has(p)).concat(
    [...set].filter((p) => !POSITION_ORDER.includes(p)).sort()
  );
}
