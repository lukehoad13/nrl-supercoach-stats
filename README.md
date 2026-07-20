# NRL SuperCoach Stats

A static website for browsing and comparing NRL SuperCoach player stats, built
from the data pipeline in `data/fetch_data.py` (adapted from the original
analysis notebook).

## How it works

- `data/fetch_data.py` pulls per-round player stats from the SuperCoach API,
  computes `attacking_stats` / `base_power` composite scores and rolling
  3-game averages (same logic as the original notebook), and writes:
  - `site/data/rounds.json` — full per-player-per-round data (used for trend charts)
  - `site/data/players.json` — one row per player: latest snapshot + season averages (used for the browser table)
- `site/` is a plain HTML/CSS/JS static site that reads those two JSON files.
  No backend, no build step.

## Regenerating data

```bash
cd data
python -m venv .venv          # first time only
.venv/Scripts/pip install requests pandas   # first time only (Windows)
.venv/Scripts/python fetch_data.py          # auto-detects the current round
```

Pass a round number explicitly to fetch a fixed range instead of
auto-detecting: `python fetch_data.py 15`.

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
Netlify, or any static host. Re-run `fetch_data.py` and commit/redeploy the
updated `site/data/*.json` whenever you want fresh stats.

## Pages

- **Player Browser** (`index.html`) — searchable, sortable, position-filterable
  table of every player's key stats.
- **Compare** (`compare.html`) — pick any number of players to see a
  round-by-round trend chart and a side-by-side stat table.
