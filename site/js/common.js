const POSITION_ORDER = ["HOK", "FRF", "2RF", "HFB", "5/8", "CTW", "FLB"];

const RAW_STAT_ROWS = [
  { key: "tries", label: "Tries" },
  { key: "try_assists", label: "Try Assists" },
  { key: "try_contributions", label: "Try Contributions" },
  { key: "line_breaks", label: "Line Breaks" },
  { key: "line_break_assists", label: "Line Break Assists" },
  { key: "tackle_busts", label: "Tackle Busts" },
  { key: "hitups_over_8m", label: "Hit Ups (8m+)" },
  { key: "hitups_under_8m", label: "Hit Ups (<8m)" },
  { key: "effective_offloads", label: "Effective Offloads" },
  { key: "ineffective_offloads", label: "Ineffective Offloads" },
  { key: "tackles", label: "Tackles" },
  { key: "missed_tackles", label: "Missed Tackles" },
  { key: "intercepts_taken", label: "Intercepts" },
  { key: "errors", label: "Errors" },
  { key: "penalties", label: "Penalties" },
  { key: "goals", label: "Goals" },
  { key: "missed_goals", label: "Missed Goals" },
  { key: "field_goals", label: "Field Goals" },
  { key: "missed_field_goals", label: "Missed Field Goals" },
  { key: "forced_drop_outs", label: "Forced Drop Outs" },
  { key: "holdups_in_goal", label: "Holdups In Goal" },
  { key: "40_20", label: "40/20" },
  { key: "sendoffs", label: "Sendoffs" },
];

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

async function loadPlayerRoundPositions() {
  const res = await fetch("data/player_round_positions.json");
  if (!res.ok) throw new Error(`Failed to load granular position data (${res.status})`);
  const data = await res.json();
  const map = new Map();
  data.rows.forEach((r) => map.set(`${r.player_id}-${r.round}`, r.position));
  return map;
}

function uniquePositions(players) {
  const set = new Set();
  players.forEach((p) => positions(p).forEach((pos) => set.add(pos)));
  return POSITION_ORDER.filter((p) => set.has(p)).concat(
    [...set].filter((p) => !POSITION_ORDER.includes(p)).sort()
  );
}
