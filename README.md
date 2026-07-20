# NRL SuperCoach Stats

A static website for browsing and analysing NRL SuperCoach player stats, built
from the data pipeline in `data/fetch_data.py` (adapted from the original
analysis notebook), plus a granular positional defense scrape from
tryline.com.au and a regression-based points projection engine.

## How it works

- `data/fetch_data.py` pulls per-round player stats from the SuperCoach API,
  computes `attacking_stats` / `base_power` composite scores, rolling 3-game
  averages, and price trough/peak swings, and writes:
  - `site/data/rounds.json` — full per-player-per-round data (trend charts, defense/projection join)
  - `site/data/players.json` — one row per player: latest snapshot + season averages
  - `site/data/price_swings.json` — every confirmed price rise/fall cycle per player
- `data/fetch_tryline.py` scrapes tryline.com.au match pages for granular
  on-field positions (left/right wing, centre, 2nd row — SuperCoach only
  tracks the combined CTW/2RF slots) and writes `site/data/tryline_positions.json`.
  Tryline's Next.js pages embed this as structured JSON inside the page HTML,
  so it's a plain HTTP GET + JSON extraction, no headless browser needed.
- `data/build_defense.py` joins the two on (team, round, player name) to
  compute average SuperCoach points conceded per minute, by opponent and
  granular position (`site/data/defense_by_position.json`), and also emits
  each SuperCoach player's granular position per round for reuse elsewhere
  (`site/data/player_round_positions.json`).
- `data/fetch_fixtures.py` parses tryline's sitemap for the full-season draw
  (every round's matchups, played or not — the fixture is encoded directly in
  each match URL's slug, so no per-match fetch needed) and writes
  `site/data/fixtures.json`.
- `data/build_projections.py` fits a linear regression — points-per-minute
  (PPM) from a player's own season-to-date PPM, their SuperCoach `avg5` (form),
  and the upcoming opponent's PPM conceded to that player's granular position —
  then projects PPM/points for every remaining round per player, writing
  `site/data/projections.json`.
- `data/teams.py` holds the shared SuperCoach ↔ tryline.com.au team identity
  mapping used by the tryline and fixtures scripts.
- `site/` is a plain HTML/CSS/JS static site that reads those JSON files.
  No backend, no build step.

### Known limitations

- **Bench/interchange positions**: Tryline only records a specific granular
  position (e.g. left vs right centre) for starters, and for bench players
  who fill one specific vacated starting spot. General interchange rotation
  isn't tagged with a side, so that playing time is excluded from the
  defense-by-position breakdown and from a player's "primary position" for
  projections, rather than guessed at. In testing this excluded well under 1%
  of scraped player-rounds.
- **Projection model**: a 3-feature ridge regression (own season PPM, avg5,
  opponent PPM conceded vs granular position) — R² ≈ 0.22 on 2026 data so
  far. Plain OLS put ~3.6x more weight on the opponent-conceded term than on
  a player's own scoring rate (0.876 vs 0.241), which overweighted a signal
  estimated from a single season of fairly small per-team/position samples.
  A hand-tuned ridge penalty (`RIDGE_OPP_PENALTY = 120` in
  `build_projections.py`) shrinks the opponent-conceded coefficient so a
  player's own PPM dominates again (0.426 vs 0.334), at a cost of ~0.036 R².
  Single-game fantasy scoring is inherently noisy regardless, so treat
  projections as a rough ranking signal, not a precise forecast. `avg5` and
  the opponent-conceded rate are held constant across the whole projected
  round range at their current values (no recursive simulation of future
  form).

## Regenerating data

```bash
cd data
python -m venv .venv          # first time only
.venv/Scripts/pip install requests pandas numpy   # first time only (Windows)
.venv/Scripts/python fetch_data.py          # -> rounds/players/price_swings.json
.venv/Scripts/python fetch_tryline.py       # -> tryline_positions.json
.venv/Scripts/python build_defense.py       # -> defense_by_position.json, player_round_positions.json
.venv/Scripts/python fetch_fixtures.py      # -> fixtures.json
.venv/Scripts/python build_projections.py   # -> projections.json
```

Run them in this order — `build_defense.py` needs `fetch_tryline.py`'s
output, and `build_projections.py` needs everything before it. Pass a round
number explicitly to `fetch_data.py`/`fetch_tryline.py` to fetch a fixed
range instead of auto-detecting the current round.

## Running the site locally

Browsers block `fetch()` of local JSON files over `file://`, so serve the
`site/` folder over HTTP. `data/devserver.py` is a small no-cache wrapper
around `http.server` — handy while iterating, since a plain
`python -m http.server` can serve stale cached JS/CSS after edits:

```bash
cd data
../.venv/Scripts/python devserver.py 8765
```

Then open `http://localhost:8765`.

## Deploying

`site/` is fully self-contained static content — push it to GitHub Pages,
Netlify, or any static host. Re-run the scripts above in order and
commit/redeploy the updated `site/data/*.json` whenever you want fresh stats.

## Pages

- **Player Browser** (`index.html`) — searchable, sortable, position-filterable
  table of every player's key stats.
- **Compare** (`compare.html`) — pick any number of players to see a
  round-by-round trend chart, a side-by-side summary table, a full
  per-game-average breakdown of every raw stat (tries, tackles, hit-ups,
  offloads, etc.), and an expandable full game log per player (minutes, all
  stats, and the specific granular position played that round).
- **Cash Cows** (`cashcows.html`) — every confirmed price rise (trough→peak)
  and fall (peak→trough) this season, with $ amount and rounds taken.
  Sortable, filterable by position, with a per-position average summary to
  see which positions generate cash most reliably.
- **Defense vs Position** (`defense.html`) — heatmap of average SuperCoach
  points conceded per minute by each team, broken down by granular on-field
  position (LW/RW/LC/RC/L2R/R2R plus the unsplit FB/HLF/FE/HK/LK/PR). Click a
  position column to rank teams against it — useful for finding favourable
  matchups.
- **Projections** (`projections.html`) — regression-projected PPM and total
  points for every remaining round, over a selectable round range. Filterable
  by position, sortable by projected avg PPM or total points, with a
  per-player editable minutes override (defaults to season avg minutes) that
  recalculates total points live.
- **Scenario Explorer** (`scenarios.html`) — a single player's stats sliced
  three ways: a minimum-minutes-played filter (to exclude injury-shortened
  noise games), a split by which granular position they played, or a split by
  whether a specified teammate was on the field (optionally at a specific
  position). Shows a summary table and the full raw-stat breakdown per bucket.
