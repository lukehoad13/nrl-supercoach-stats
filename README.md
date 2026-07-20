# NRL SuperCoach Stats

A static website for browsing and analysing NRL SuperCoach player stats, built
from the data pipeline in `data/fetch_data.py` (adapted from the original
analysis notebook), plus a granular positional defense scrape from
tryline.com.au.

## How it works

- `data/fetch_data.py` pulls per-round player stats from the SuperCoach API,
  computes `attacking_stats` / `base_power` composite scores, rolling 3-game
  averages, and price trough/peak swings, and writes:
  - `site/data/rounds.json` — full per-player-per-round data (trend charts, defense join)
  - `site/data/players.json` — one row per player: latest snapshot + season averages
  - `site/data/price_swings.json` — every confirmed price rise/fall cycle per player
- `data/fetch_tryline.py` scrapes tryline.com.au match pages for granular
  on-field positions (left/right wing, centre, 2nd row — SuperCoach only
  tracks the combined CTW/2RF slots) and writes `site/data/tryline_positions.json`.
  Tryline's Next.js pages embed this as structured JSON inside the page HTML,
  so it's a plain HTTP GET + JSON extraction, no headless browser needed.
- `data/build_defense.py` joins the two on (team, round, player name) to
  compute average SuperCoach points conceded per minute, by opponent and
  granular position, writing `site/data/defense_by_position.json`.
- `site/` is a plain HTML/CSS/JS static site that reads those JSON files.
  No backend, no build step.

### Known limitation: bench/interchange positions

Tryline only records a specific granular position (e.g. left vs right centre)
for starters, and for bench players who fill one specific vacated starting
spot. General interchange rotation (forwards rotating through the bench)
isn't tagged with a side, so that playing time is excluded from the
defense-by-position breakdown rather than guessed at. In testing this
excluded well under 1% of scraped player-rounds.

## Regenerating data

```bash
cd data
python -m venv .venv          # first time only
.venv/Scripts/pip install requests pandas   # first time only (Windows)
.venv/Scripts/python fetch_data.py          # auto-detects the current round -> rounds/players/price_swings.json
.venv/Scripts/python fetch_tryline.py       # scrapes tryline.com.au -> tryline_positions.json
.venv/Scripts/python build_defense.py       # joins the two -> defense_by_position.json
```

Pass a round number explicitly to fetch a fixed range instead of
auto-detecting: `python fetch_data.py 15`. `fetch_tryline.py` defaults to
whatever round `fetch_data.py` last fetched (reads it from `players.json`),
or takes an explicit round number the same way.

## Running the site locally

Browsers block `fetch()` of local JSON files over `file://`, so serve the
`site/` folder over HTTP:

```bash
cd site
python -m http.server 8765
```

Then open `http://localhost:8765`.

## Deploying

`site/` is fully self-contained static content — push it to GitHub Pages,
Netlify, or any static host. Re-run the three scripts above and
commit/redeploy the updated `site/data/*.json` whenever you want fresh stats.

## Pages

- **Player Browser** (`index.html`) — searchable, sortable, position-filterable
  table of every player's key stats.
- **Compare** (`compare.html`) — pick any number of players to see a
  round-by-round trend chart and a side-by-side stat table.
- **Cash Cows** (`cashcows.html`) — every confirmed price rise (trough→peak)
  and fall (peak→trough) this season, with $ amount and rounds taken.
  Sortable, filterable by position, with a per-position average summary to
  see which positions generate cash most reliably.
- **Defense vs Position** (`defense.html`) — heatmap of average SuperCoach
  points conceded per minute by each team, broken down by granular on-field
  position (LW/RW/LC/RC/L2R/R2R plus the unsplit FB/HLF/FE/HK/LK/PR). Click a
  position column to rank teams against it — useful for finding favourable
  matchups.
